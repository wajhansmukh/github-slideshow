# WRAP2FLOOR website

Next.js 16, TypeScript, Tailwind, Three.js (React Three Fiber), GSAP and Motion, with Supabase, the Claude API and the WhatsApp Cloud API. It runs on Cloudflare Workers through OpenNext.

> Cloudflare no longer develops the old "Next.js on Pages" adapter and points new Next.js projects to Workers. This project therefore deploys to Workers, which serves the same purpose: static files on the edge plus serverless functions.

## What works without any keys

All pages, 3D scenes, sliders, clips and WhatsApp links. The quotation form, chat and dashboard **say honestly that they are unavailable** until their keys are set. Nothing is simulated.

| Feature | Needs |
|---|---|
| Quotation form, photo upload, dashboard | Supabase |
| AI assistant, AI lead summaries | Supabase and Claude API |
| Owner alert on WhatsApp | WhatsApp Cloud API and an approved template |
| Owner alert by email | Resend |
| CRM | Any HTTPS webhook |
| Spam check beyond the built-in ones | Cloudflare Turnstile |
| Analytics (after visitor consent) | Google Analytics 4 ID |

## Run it locally

```bash
npm install
cp .env.example .env.local   # fill in what you have
npm run dev                  # http://localhost:3000
```

## 1. Supabase

1. Create a project. Run `supabase/migrations/0001_init.sql` in the SQL editor.
2. Copy the project URL, the anon key and the service role key into the environment. The service role key is server-only.
3. Authentication > Sign In: turn **off** public sign-ups. Authentication > URL Configuration: set the site URL to `https://wrap2floor.ae` and add `https://wrap2floor.ae/admin` as a redirect.
4. Authentication > Users: create your own user with a password. Then run:

```sql
insert into public.profiles(user_id,email,role)
select id,email,'admin' from auth.users where email = 'YOU@EXAMPLE.COM';
```

5. Sign in at `/admin`. Invite others under **Team**. `admin` can do everything; `staff` can only see and manage enquiries. For reliable invitation emails, set up SMTP in Supabase.

If you use a custom Supabase domain instead of `*.supabase.co`, add it to `connect-src` in `next.config.ts`.

## 2. Claude API

Set `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` (a current model ID from the [models page](https://platform.claude.com/docs/en/about-claude/models/overview)). The model must support `role: "system"` messages inside a conversation, structured outputs and the `effort` setting. Set a monthly spend limit in the Claude Console. The chat is limited to 25 messages per 10 minutes and 120 per day for each visitor connection.

## 3. WhatsApp owner alerts

WhatsApp only allows a business to start a conversation with an approved template.

1. In Meta for Developers, create a Business app and add WhatsApp. The **sending** number must be a separate number registered with the Cloud API. It cannot be the number that receives the alerts.
2. In WhatsApp Manager create a **Utility** template named `new_enquiry`, language English (`en`), with this body:

```
New website enquiry {{1}}
Customer: {{2}}
Service: {{3}}
Phone: {{4}}
Area: {{5}}
Summary: {{6}}
Open the dashboard to reply.
```

3. Create a permanent system-user token with `whatsapp_business_messaging`. Set `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANG` and `OWNER_WHATSAPP` (digits only). Set `WHATSAPP_GRAPH_VERSION` to a version your app supports.
4. For delivery receipts, set the webhook to `https://wrap2floor.ae/api/webhooks/whatsapp`, use your `WHATSAPP_VERIFY_TOKEN`, subscribe to `messages`, and set `WHATSAPP_APP_SECRET`.
5. Dashboard > **Connections** > **Send a test alert**. The website reports "accepted" when Meta takes the message and "delivered" only after Meta's receipt.

## 4. Email and CRM

- Email: verify your domain in Resend, then set `RESEND_API_KEY`, `EMAIL_FROM` and `OWNER_EMAIL`.
- CRM: the site posts `{event:"lead.created", lead}` to `LEAD_WEBHOOK_URL`. Check `x-w2f-signature` = `sha256=` + HMAC-SHA256 of `timestamp.body` with `LEAD_WEBHOOK_SECRET`, where the timestamp is `x-w2f-timestamp`. Use `x-w2f-delivery` to ignore repeats.

## 5. Deploy to Cloudflare

```bash
npx wrangler login
npx wrangler r2 bucket create wrap2floor-cache
npx wrangler secret put SUPABASE_URL        # repeat for each value you use from .env.example
NEXT_PUBLIC_SITE_URL=https://wrap2floor.ae npm run deploy
```

Then add the domain (see the comment in `wrangler.jsonc`). `CRON_SECRET` can be any long random text; it enables the five-minute retry of failed alerts. The Worker is about 1.7 MB compressed, inside the free plan's size limit. The Workers Paid plan is still recommended, because page rendering and AI chat can need more CPU time than the free plan allows.

Search Console: set `GOOGLE_SITE_VERIFICATION` at build time, verify, then submit `https://wrap2floor.ae/sitemap.xml`.

## How an enquiry travels

Form or chat → server validation, spam checks, rate limit → saved in Postgres (same phone and service within 24 hours is merged) → classified and summarised (AI, or simple rules marked as such if the AI is down) → WhatsApp, email and CRM alerts → result of each alert stored on the enquiry → failed alerts retried by cron, up to six tries.

## Content rules built into the database

- A figure is public only when an admin ticks **Confirmed**. Both starting figures are unconfirmed.
- An offer with a price or percentage cannot go live until an admin ticks the approval.
- A project cannot be published without the client's consent and an after photo or video.
- Everything generated is labelled "3D demonstration". A category's demonstration is replaced when its first real project is published.

## 3D assets

Rooms are parametric Blender scenes in `tools/blender`, lit with Cycles and baked, so phones only draw textures. To rebuild one (Python 3.13 with `bpy`, `numpy`, `pillow`):

```bash
export TMPDIR_RENDER=/some/folder
python tools/blender/textures.py public/textures
python tools/blender/export.py kitchen 1536 16 && python tools/blender/denoise.py kitchen
npx gltf-transform meshopt $TMPDIR_RENDER/kitchen.glb public/scenes/kitchen.glb --quantize-texcoord 14
python tools/blender/render.py stills 1600 1000 72 kitchen && node scripts/stills.mjs stills
npm run dev -- -p 3100 & node scripts/reels.mjs kitchen
```

## Tests

`tests/api.test.mjs` runs the real build against real Postgres and PostgREST, with stand-ins for Supabase auth and storage, the Claude API, WhatsApp, Resend and a CRM (`tests/backend.mjs`, `tests/providers.cjs`, `tests/stub.sql`). It covers validation, spam checks, uploads, de-duplication, outages and retries, webhooks, chat tools and every role boundary. It does not prove that your own keys work: use **Send a test alert** for that.

To run them you need PostgreSQL 16 and a [PostgREST](https://github.com/PostgREST/postgrest/releases) binary: load `tests/stub.sql` and then the migration into an empty database, add three users (`admin@test.dev`, `staff@test.dev`, `nobody@test.dev`) with the ids from `tests/backend.mjs`, give the first two a row in `profiles`, start PostgREST on port 3001 with the JWT secret from `tests/backend.mjs`, start `node tests/backend.mjs`, create an env file with `node tests/backend.mjs env test.env`, start the site with it on port 3200, and run `ANON=<anon key> node tests/api.test.mjs`.
