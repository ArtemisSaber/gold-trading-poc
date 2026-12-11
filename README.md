# Gold Buy-in POC

A proof of concept for a gold **buy-in** (trade-in) service, built with **SvelteKit 3 (Svelte 5)**, **Supabase** (Postgres, Auth, Storage, Realtime) and any **OpenAI-compatible LLM endpoint**.

> No real trade, offer or payment happens anywhere in this project. Prices are advisory.

## What it does

1. **Email + password accounts** (Supabase Auth).
2. **Live gold quotes.** A small feed (`npm run feed`) polls XAU/USD from [gold-api.com](https://gold-api.com) (free, no key) every 5 s and inserts it into `gold_quotes`. Browsers get each tick over **Supabase Realtime**. The home page shows spot and per-karat melt and buy-in rates.
3. **Trade-in submission.** A customer adds 1 to 6 photos of the item by choosing files, dragging them onto the page, or pasting them (Ctrl+V / ⌘V), optionally with a description, weight and karat. The browser uploads the photos straight to a private Storage bucket, into the customer's own folder.
4. **AI appraisal.** The server sends all the photos, labelled in order, to a vision model through an OpenAI-style `POST /chat/completions` request with a JSON schema. The model returns the item type, hallmarks, karat, purity, gold weight, confidence, reasoning and risk flags. The server then computes the **advisory price**:

   ```
   advisory = gold weight (g) × purity × spot price per gram × payout rate (default 0.85)
   ```

   The model does the visual estimation; the arithmetic runs in code against the live quote, so an admin can check every factor. The spot price and payout rate used are stored on the item.
5. **Admin review.** Admins see the review queue with the photo, the model's full output, the formula, and the price recomputed at the **live** spot price. They can approve at the advisory price, approve with a **manual price** (and a note to the customer), reject, or re-run the AI. They can also change the price of an offer until the customer answers it. Items a customer has updated show each update: the note, the photos added (marked in the gallery), weight or karat changes, and the offer or estimate it withdrew.
6. **Customer inventory.** "My items" lists every trade-in with its status, the preliminary estimate and the offer. It updates live over Realtime.
7. **Accept or decline.** The customer accepts or declines an offer. Both are final, and the admin can no longer change the price. The page sends the price the customer saw; if an admin changed it in the meantime, nothing happens and the customer sees the new offer.
8. **Add photos or details.** While an item is in review, has an offer, or got no offer, the customer can add photos (up to 6 in total), a note, and a corrected weight or karat. This withdraws any estimate or offer and sends the item back to the AI with all its photos, then to admin review.

   ```
   evaluating → awaiting_review → approved (offer) → accepted | declined   customer, final
                                → rejected (no offer)                     admin
   awaiting_review | approved | rejected → evaluating                     customer adds photos or details
   ```

If the LLM is not configured or fails (bad key, no quote, unreadable photo, refusal, invalid JSON), the item still goes to review, with the reason recorded in `ai_error`, and the admin prices it by hand.

## Run it locally

Needs **Node ≥ 22.17** (`nvm use` picks up `.nvmrc`) and Docker or Podman for the local Supabase stack.

```sh
nvm use
npm install
npm run db:start                # local Supabase; applies supabase/migrations
npx supabase status -o env      # copy PUBLISHABLE_KEY and SECRET_KEY
cp .env.example .env            # fill in the two keys and the LLM settings

npm run feed                    # terminal 1: gold quotes (QUOTE_SOURCE=simulated for a random walk)
npm run dev                     # terminal 2: http://localhost:5173
```

Then:

1. Register two accounts in the app (local email confirmation is off).
2. Make one of them an admin: `npm run make-admin -- you@example.com`.
3. Submit a photo as the customer, and review it as the admin at `/admin`.

Supabase Studio runs at http://127.0.0.1:54323 and the local mail catcher (Mailpit) at http://127.0.0.1:54324.

With **Podman** instead of Docker: `systemctl --user start podman.socket`, then `DOCKER_HOST=unix:///run/user/$UID/podman/podman.sock npx supabase start -x vector,logflare,edge-runtime`.

### LLM settings

| Variable | Meaning |
|---|---|
| `LLM_BASE_URL` | Any OpenAI-compatible API. Default `https://api.openai.com/v1`; for example `https://openrouter.ai/api/v1` or `http://localhost:11434/v1` (Ollama). |
| `LLM_API_KEY` | Key for that endpoint (local servers ignore it). |
| `LLM_MODEL` | A **vision-capable** model on that endpoint. If empty, items skip the AI and go straight to manual review. |
| `LLM_JSON_MODE` | `json_schema` (structured outputs, default) or `json_object` for endpoints without schema support. In `json_object` mode the schema goes into the prompt and the reply is validated with Zod. |
| `BUYIN_PAYOUT_RATE` | Share of melt value offered (default `0.85`). |

## Project layout

```
supabase/migrations/…_buy_in_service.sql   tables, RLS, storage bucket + policies, review_trade_in(), realtime
supabase/migrations/…_photos_amendments…   several photos, customer updates, accept/decline
scripts/quote-feed.ts                      gold quote poller (service key)
scripts/make-admin.ts                      promote/demote an admin (service key)
src/env.ts                                 typed env vars (SvelteKit 3 defineEnvVars)
src/hooks.server.ts                        Supabase SSR client, session, route guards
src/lib/server/appraisal.ts                LLM call, parsing, advisory price
src/lib/appraisal-schema.ts                Zod schema the model must return
src/lib/pricing.ts                         the price formula, karat table
src/lib/live-quote.svelte.ts               Realtime quote subscription (runes)
src/lib/realtime.ts                        reload a page when trade-ins change
src/lib/components/PhotoPicker.svelte      several photos by file dialog, drag and drop or paste
src/routes/trade-in/                       customer: submit + my items
src/routes/admin/                          admin review queue
src/routes/auth/                           sign in / register / email confirm / sign out
```

## Security model

Everything is enforced in Postgres, not just the UI:

- **profiles**: users can read their own profile but never write it, so they can't promote themselves. Admins are made with the service key.
- **trade_ins, trade_in_photos, trade_in_amendments**: customers can read their own rows and write nothing directly. They create, update and answer items only through `create_trade_in()`, `amend_trade_in()` and `respond_to_offer()`. These check ownership and status, limit an item to 6 photos, and accept only photos that were uploaded to the customer's own folder and aren't attached elsewhere. Appraisal results are written by the server with the service key. Review decisions go through `review_trade_in()`, which checks `is_admin()` and refuses items the customer has already answered.
- **Photos**: a private bucket with a 5 MB limit and image MIME types only. Users can upload only into `<their user id>/…`. Owners and admins can read.
- **Realtime** follows RLS: everyone gets quotes; customers get only their own trade-in changes; admins get all of them. The browser passes the user's token to Realtime before subscribing (`src/lib/realtime.ts`); without it the subscription would be anonymous and receive nothing.
- **Prompt injection**: text in the photo or the notes is treated as data, and the model's output is advisory only. A human approves every price.

These rules were tested against the local stack. Customers could not edit prices, insert appraisal fields, call the review function, promote themselves, write quotes, or read or upload another user's photos. An oversized upload was refused, and trade-in Realtime events reached the admin but not other customers. The rules for photos, updates and offer answers were tested too: no direct writes, no photos from another customer's folder or that were never uploaded, no more than 6, no updates or answers on another customer's item, none while the AI is running or after an offer was answered, and no accepting a price that has since changed.

## Using hosted Supabase

1. `npx supabase link --project-ref <ref>` and `npx supabase db push`.
2. Put the project URL, publishable key and secret key in `.env`.
3. In Auth → URL configuration, add `https://your-site/auth/confirm` to the redirect URLs. Email confirmation is on by default in hosted projects. `/auth/confirm` handles both the default PKCE link (`?code=`; the user must open it in the browser they signed up in) and a `token_hash` link. For links that work in any browser, set the "Confirm signup" template to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`.

## POC shortcuts (what to change for production)

- **The appraisal runs inside the submit request** (it can take a while with a slow model). In production, queue it as a background job or Edge Function; the UI already refreshes over Realtime.
- **Quotes are polled from a free public API**, kept 24 h, priced in USD only. A real desk needs a contracted feed, bid/ask, and its own spreads and currency.
- **The model estimates weight from a photo**, which is unreliable. The admin and an in-person weigh and test must remain the source of truth.
- There is no payment, shipping, offer expiry (a real desk would hold an offer only briefly, because gold moves), or audit log beyond `reviewed_by` / `reviewed_at`, the customer's updates and `customer_responded_at`.
- `adapter-auto` is used; pick a concrete adapter for deployment. With `adapter-node`, raise `BODY_SIZE_LIMIT` if you rely on the no-JavaScript upload path.
