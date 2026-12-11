-- Gold buy-in POC: customers submit a photo of a gold item, an LLM estimates purity and
-- gold weight, the server turns that into an advisory price using the live gold quote,
-- and an admin approves it (optionally with a manual price) or rejects it.
-- No real trade or payment happens anywhere in this project.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles (one per auth user) and the admin role
-- ---------------------------------------------------------------------------

create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  role       text not null default 'customer' check (role in ('customer', 'admin')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- security definer so RLS policies can call it without recursing into profiles' own RLS.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;

create policy "profiles: read own, admins read all"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

-- Users can read profiles but never write them (role escalation). Admins are promoted
-- with the service key (scripts/make-admin.ts) or SQL.
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Gold quotes, written by scripts/quote-feed.ts with the service key
-- ---------------------------------------------------------------------------

create table public.gold_quotes (
  id                bigint generated always as identity primary key,
  symbol            text not null default 'XAU',
  currency          text not null default 'USD',
  price_per_oz      numeric(12, 4) not null check (price_per_oz > 0), -- troy ounce
  source            text not null,                                    -- 'gold-api.com' | 'simulated'
  source_updated_at timestamptz,
  quoted_at         timestamptz not null default now()
);

create index gold_quotes_quoted_at_idx on public.gold_quotes (quoted_at desc);

alter table public.gold_quotes enable row level security;

create policy "gold_quotes: anyone can read"
  on public.gold_quotes for select to anon, authenticated
  using (true);

revoke all on table public.gold_quotes from anon, authenticated;
grant select on table public.gold_quotes to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Trade-ins (the customer's submitted items = their inventory)
-- ---------------------------------------------------------------------------

create table public.trade_ins (
  id                 uuid primary key default gen_random_uuid(),
  -- references profiles (not auth.users) so the admin view can embed the customer's email
  user_id            uuid not null default auth.uid() references public.profiles (id) on delete cascade,

  -- What the customer submits
  image_path         text not null,  -- object name in the trade-in-images bucket: <user_id>/<file>
  description        text check (char_length(description) <= 1000),
  declared_weight_g  numeric(10, 3) check (declared_weight_g > 0),
  declared_karat     smallint check (declared_karat between 1 and 24),

  status             text not null default 'evaluating'
                     check (status in ('evaluating', 'awaiting_review', 'approved', 'rejected')),

  -- LLM appraisal (written by the server with the service key)
  ai_model           text,
  ai_result          jsonb,
  ai_error           text,
  ai_evaluated_at    timestamptz,
  est_purity         numeric(5, 4) check (est_purity between 0 and 1),
  est_gold_weight_g  numeric(10, 3) check (est_gold_weight_g >= 0),

  -- Advisory price = est_gold_weight_g * est_purity * spot per gram * payout_rate
  spot_price_per_oz  numeric(12, 4),
  spot_quoted_at     timestamptz,
  payout_rate        numeric(4, 3) check (payout_rate > 0 and payout_rate <= 1),
  advisory_price     numeric(12, 2) check (advisory_price >= 0),

  -- Admin decision
  final_price        numeric(12, 2) check (final_price >= 0),
  admin_note         text check (char_length(admin_note) <= 1000),
  reviewed_by        uuid references auth.users (id),
  reviewed_at        timestamptz,

  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  constraint trade_ins_image_in_own_folder check (image_path like user_id::text || '/%')
);

create index trade_ins_user_id_created_at_idx on public.trade_ins (user_id, created_at desc);
create index trade_ins_status_created_at_idx on public.trade_ins (status, created_at);

create trigger trade_ins_set_updated_at
  before update on public.trade_ins
  for each row execute function public.set_updated_at();

alter table public.trade_ins enable row level security;

create policy "trade_ins: read own, admins read all"
  on public.trade_ins for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "trade_ins: customers create their own"
  on public.trade_ins for insert to authenticated
  with check (user_id = (select auth.uid()));

-- Customers may only set the submission columns; status, appraisal and price keep their
-- defaults (null / 'evaluating'). No update or delete for anyone but the service key and
-- the review_trade_in() function below.
revoke all on table public.trade_ins from anon, authenticated;
grant select on table public.trade_ins to authenticated;
grant insert (image_path, description, declared_weight_g, declared_karat)
  on table public.trade_ins to authenticated;

-- Admin review: approve at the advisory price, approve with a manual price, or reject.
-- An approved item can be re-priced; a rejected one is final.
create or replace function public.review_trade_in(
  p_id          uuid,
  p_decision    text,
  p_final_price numeric default null,
  p_note        text default null
)
returns public.trade_ins
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.trade_ins;
begin
  if not public.is_admin() then
    raise exception 'only admins can review trade-ins' using errcode = '42501';
  end if;

  select * into v from public.trade_ins where id = p_id for update;
  if not found then
    raise exception 'trade-in % not found', p_id using errcode = 'P0002';
  end if;

  if v.status not in ('awaiting_review', 'approved') then
    raise exception 'trade-in is %, it cannot be reviewed now', v.status using errcode = '22023';
  end if;

  if p_decision = 'approve' then
    if p_final_price is null and v.advisory_price is null then
      raise exception 'there is no advisory price, enter the price manually' using errcode = '22023';
    end if;
    if p_final_price is not null and p_final_price < 0 then
      raise exception 'price cannot be negative' using errcode = '22023';
    end if;

    update public.trade_ins
       set status      = 'approved',
           final_price = round(coalesce(p_final_price, v.advisory_price), 2),
           admin_note  = nullif(trim(p_note), ''),
           reviewed_by = auth.uid(),
           reviewed_at = now()
     where id = p_id
    returning * into v;

  elsif p_decision = 'reject' then
    if v.status = 'approved' then
      raise exception 'trade-in is already approved' using errcode = '22023';
    end if;

    update public.trade_ins
       set status      = 'rejected',
           final_price = null,
           admin_note  = nullif(trim(p_note), ''),
           reviewed_by = auth.uid(),
           reviewed_at = now()
     where id = p_id
    returning * into v;

  else
    raise exception 'decision must be approve or reject' using errcode = '22023';
  end if;

  return v;
end;
$$;

revoke all on function public.review_trade_in(uuid, text, numeric, text) from public, anon;
grant execute on function public.review_trade_in(uuid, text, numeric, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Storage: private bucket, one folder per user
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'trade-in-images',
  'trade-in-images',
  false,
  5242880, -- 5 MB, also the Claude API's per-image limit
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do nothing;

create policy "trade-in images: upload to own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'trade-in-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "trade-in images: read own, admins read all"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'trade-in-images'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select public.is_admin())
    )
  );

-- ---------------------------------------------------------------------------
-- Realtime: live quotes for everyone, trade-in changes for their owner and admins (RLS)
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table public.gold_quotes, public.trade_ins;
