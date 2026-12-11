-- Several photos per trade-in, customer amendments (more photos, a note, a corrected weight or
-- karat) that send the item back for appraisal, and the customer's answer to an offer.
--
-- Status flow:
--   evaluating -> awaiting_review -> approved -> accepted | declined   (customer)
--                                 -> rejected                          (admin)
--   awaiting_review | approved | rejected -> evaluating                (customer amends)
-- accepted and declined are final.
--
-- From here on customers write only through create_trade_in(), amend_trade_in() and
-- respond_to_offer(), which check ownership and status. They no longer insert into trade_ins.

-- ---------------------------------------------------------------------------
-- New statuses and the customer's response time
-- ---------------------------------------------------------------------------

alter table public.trade_ins drop constraint trade_ins_status_check;
alter table public.trade_ins add constraint trade_ins_status_check
  check (status in ('evaluating', 'awaiting_review', 'approved', 'rejected', 'accepted', 'declined'));

alter table public.trade_ins add column customer_responded_at timestamptz;

-- ---------------------------------------------------------------------------
-- Amendments: what the customer changed, and the decision it withdrew
-- ---------------------------------------------------------------------------

create table public.trade_in_amendments (
  id                  uuid primary key default gen_random_uuid(),
  trade_in_id         uuid not null references public.trade_ins (id) on delete cascade,
  note                text check (char_length(note) <= 1000),
  weight_before       numeric(10, 3),
  weight_after        numeric(10, 3),
  karat_before        smallint,
  karat_after         smallint,
  -- The item's state when the customer amended it. An approved offer is withdrawn.
  previous_status     text not null,
  previous_price      numeric(12, 2),  -- the offer if approved, else the advisory estimate
  previous_admin_note text,
  created_at          timestamptz not null default now()
);

create index trade_in_amendments_trade_in_id_idx on public.trade_in_amendments (trade_in_id, created_at);

-- ---------------------------------------------------------------------------
-- Photos (replace trade_ins.image_path)
-- ---------------------------------------------------------------------------

create table public.trade_in_photos (
  id           uuid primary key default gen_random_uuid(),
  trade_in_id  uuid not null references public.trade_ins (id) on delete cascade,
  amendment_id uuid references public.trade_in_amendments (id) on delete set null, -- null = sent with the item
  path         text not null unique,  -- object name in the trade-in-images bucket: <user_id>/<file>
  created_at   timestamptz not null default now()
);

create index trade_in_photos_trade_in_id_idx on public.trade_in_photos (trade_in_id, created_at);

insert into public.trade_in_photos (trade_in_id, path, created_at)
select id, image_path, created_at from public.trade_ins;

-- Also drops the trade_ins_image_in_own_folder check; the functions below check the folder.
alter table public.trade_ins drop column image_path;

-- ---------------------------------------------------------------------------
-- Access: read through the parent trade-in, write only through the functions below
-- ---------------------------------------------------------------------------

alter table public.trade_in_photos enable row level security;
alter table public.trade_in_amendments enable row level security;

create policy "trade_in_photos: read own, admins read all"
  on public.trade_in_photos for select to authenticated
  using (
    exists (
      select 1 from public.trade_ins t
      where t.id = trade_in_id
        and (t.user_id = (select auth.uid()) or (select public.is_admin()))
    )
  );

create policy "trade_in_amendments: read own, admins read all"
  on public.trade_in_amendments for select to authenticated
  using (
    exists (
      select 1 from public.trade_ins t
      where t.id = trade_in_id
        and (t.user_id = (select auth.uid()) or (select public.is_admin()))
    )
  );

revoke all on table public.trade_in_photos, public.trade_in_amendments from anon, authenticated;
grant select on table public.trade_in_photos, public.trade_in_amendments to authenticated;

drop policy "trade_ins: customers create their own" on public.trade_ins;
-- Also revokes the column-level insert grants.
revoke insert on table public.trade_ins from authenticated;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Check photos the customer uploaded before attaching them: each must be a distinct object in
-- the customer's own folder of the trade-in bucket. Raises on the first bad one.
create or replace function public.check_trade_in_photos(p_paths text[])
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  p text;
begin
  if (select count(distinct x) from unnest(p_paths) x) <> cardinality(p_paths) then
    raise exception 'the same photo was sent twice' using errcode = '22023';
  end if;

  foreach p in array p_paths loop
    if p is null or p not like auth.uid()::text || '/%' or p like '%..%' then
      raise exception 'invalid photo path' using errcode = '42501';
    end if;
    if not exists (select 1 from storage.objects where bucket_id = 'trade-in-images' and name = p) then
      raise exception 'photo % has not been uploaded', p using errcode = '22023';
    end if;
  end loop;
end;
$$;

revoke all on function public.check_trade_in_photos(text[]) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Customer: create a trade-in with 1 to 6 photos
-- ---------------------------------------------------------------------------

create or replace function public.create_trade_in(
  p_photo_paths       text[],
  p_description       text default null,
  p_declared_weight_g numeric default null,
  p_declared_karat    smallint default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_photo_paths), 0) not between 1 and 6 then
    raise exception 'send 1 to 6 photos' using errcode = '22023';
  end if;
  perform public.check_trade_in_photos(p_photo_paths);

  -- The table's check constraints validate the description, weight and karat.
  insert into public.trade_ins (user_id, description, declared_weight_g, declared_karat)
  values (auth.uid(), nullif(trim(p_description), ''), p_declared_weight_g, p_declared_karat)
  returning id into v_id;

  insert into public.trade_in_photos (trade_in_id, path)
  select v_id, p from unnest(p_photo_paths) with ordinality as t (p, n) order by n;

  return v_id;
end;
$$;

revoke all on function public.create_trade_in(text[], text, numeric, smallint) from public, anon;
grant execute on function public.create_trade_in(text[], text, numeric, smallint) to authenticated;

-- ---------------------------------------------------------------------------
-- Customer: amend a trade-in. Withdraws any estimate or offer and sends the item back to
-- 'evaluating'; the server then re-runs the appraisal with all the photos.
-- A null weight or karat leaves the declared value as it is.
-- ---------------------------------------------------------------------------

create or replace function public.amend_trade_in(
  p_id                uuid,
  p_photo_paths       text[] default '{}',
  p_note              text default null,
  p_declared_weight_g numeric default null,
  p_declared_karat    smallint default null
)
returns public.trade_ins
language plpgsql
security definer
set search_path = ''
as $$
declare
  v             public.trade_ins;
  v_paths       text[] := coalesce(p_photo_paths, '{}');
  v_note        text := nullif(trim(p_note), '');
  v_weight      numeric;
  v_karat       smallint;
  v_photo_count int;
  v_amendment   uuid;
begin
  select * into v from public.trade_ins where id = p_id for update;
  if not found or v.user_id is distinct from auth.uid() then
    raise exception 'trade-in not found' using errcode = 'P0002';
  end if;

  if v.status = 'evaluating' then
    raise exception 'this item is being appraised, try again in a minute' using errcode = '22023';
  elsif v.status in ('accepted', 'declined') then
    raise exception 'this item is closed: the offer was %', v.status using errcode = '22023';
  end if;

  v_weight := coalesce(p_declared_weight_g, v.declared_weight_g);
  v_karat  := coalesce(p_declared_karat, v.declared_karat);

  if cardinality(v_paths) = 0 and v_note is null
     and v_weight is not distinct from v.declared_weight_g
     and v_karat is not distinct from v.declared_karat then
    raise exception 'add a photo, a note or a corrected weight or karat' using errcode = '22023';
  end if;

  select count(*) into v_photo_count from public.trade_in_photos where trade_in_id = p_id;
  if v_photo_count + cardinality(v_paths) > 6 then
    raise exception 'an item can have at most 6 photos (it has %)', v_photo_count using errcode = '22023';
  end if;
  perform public.check_trade_in_photos(v_paths);

  insert into public.trade_in_amendments (
    trade_in_id, note, weight_before, weight_after, karat_before, karat_after,
    previous_status, previous_price, previous_admin_note
  ) values (
    p_id, v_note, v.declared_weight_g, v_weight, v.declared_karat, v_karat,
    v.status, case when v.status = 'approved' then v.final_price else v.advisory_price end, v.admin_note
  )
  returning id into v_amendment;

  insert into public.trade_in_photos (trade_in_id, amendment_id, path)
  select p_id, v_amendment, p from unnest(v_paths) with ordinality as t (p, n) order by n;

  update public.trade_ins
     set status             = 'evaluating',
         declared_weight_g  = v_weight,
         declared_karat     = v_karat,
         ai_model           = null,
         ai_result          = null,
         ai_error           = null,
         ai_evaluated_at    = null,
         est_purity         = null,
         est_gold_weight_g  = null,
         spot_price_per_oz  = null,
         spot_quoted_at     = null,
         payout_rate        = null,
         advisory_price     = null,
         final_price        = null,
         admin_note         = null,
         reviewed_by        = null,
         reviewed_at        = null
   where id = p_id
  returning * into v;

  return v;
end;
$$;

revoke all on function public.amend_trade_in(uuid, text[], text, numeric, smallint) from public, anon;
grant execute on function public.amend_trade_in(uuid, text[], text, numeric, smallint) to authenticated;

-- ---------------------------------------------------------------------------
-- Customer: accept or decline an approved offer. p_expected_price is the price the customer
-- saw; if an admin changed the offer in the meantime, nothing happens and they see the new one.
-- ---------------------------------------------------------------------------

create or replace function public.respond_to_offer(
  p_id             uuid,
  p_decision       text,
  p_expected_price numeric
)
returns public.trade_ins
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.trade_ins;
begin
  select * into v from public.trade_ins where id = p_id for update;
  if not found or v.user_id is distinct from auth.uid() then
    raise exception 'trade-in not found' using errcode = 'P0002';
  end if;

  if v.status <> 'approved' then
    raise exception 'there is no open offer for this item' using errcode = '22023';
  end if;
  if v.final_price is distinct from p_expected_price then
    raise exception 'the offer has changed to $%, please look at it again', v.final_price using errcode = '40001';
  end if;
  if p_decision not in ('accept', 'decline') then
    raise exception 'decision must be accept or decline' using errcode = '22023';
  end if;

  update public.trade_ins
     set status                = case p_decision when 'accept' then 'accepted' else 'declined' end,
         customer_responded_at = now()
   where id = p_id
  returning * into v;

  return v;
end;
$$;

revoke all on function public.respond_to_offer(uuid, text, numeric) from public, anon;
grant execute on function public.respond_to_offer(uuid, text, numeric) to authenticated;

-- review_trade_in() already refuses anything but 'awaiting_review' and 'approved', so admins
-- cannot change an offer the customer has answered.
