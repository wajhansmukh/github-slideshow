-- WRAP2FLOOR schema. Run once in the Supabase SQL editor (or `supabase db push`).
create extension if not exists pgcrypto;
create schema if not exists private;

-- ---------- roles ----------
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  role text not null check (role in ('admin','staff')),
  created_at timestamptz not null default now()
);
comment on table public.profiles is 'admin = everything. staff = view and manage leads only. A signed-in user with no row here has no access.';

create or replace function private.has_role(roles text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = any(roles));
$$;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;
revoke all on function private.has_role(text[]) from public;
grant execute on function private.has_role(text[]) to anon, authenticated, service_role;

-- ---------- leads ----------
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique default 'W2F-' || upper(substr(encode(gen_random_bytes(5),'hex'),1,7)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source text not null check (source in ('form','chat')),
  name text not null check (char_length(name) between 2 and 100),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  email text check (char_length(email) <= 200),
  service text not null check (char_length(service) <= 60),
  location text not null default '' check (char_length(location) <= 160),
  property_type text check (char_length(property_type) <= 60),
  details text not null default '' check (char_length(details) <= 6000),
  budget text check (char_length(budget) <= 80),
  contact_method text not null default 'whatsapp' check (contact_method in ('whatsapp','phone','email')),
  preferred_date date,
  preferred_slot text check (preferred_slot in ('morning','afternoon','evening')),
  appointment_status text not null default 'none' check (appointment_status in ('none','requested','confirmed','declined')),
  photos text[] not null default '{}',
  consent_at timestamptz not null,
  status text not null default 'new' check (status in ('new','contacted','quoted','booked','won','lost')),
  admin_notes text not null default '',
  ai_category text, ai_summary text, ai_intent text check (ai_intent in ('high','medium','low')), ai_reason text, ai_next_step text,
  analysis_source text check (analysis_source in ('ai','rules')),
  analyzed_at timestamptz
);
create index leads_created_idx on public.leads (created_at desc);
create index leads_dedupe_idx on public.leads (phone, service, created_at desc);

create table public.lead_events (
  id bigint generated always as identity primary key,
  lead_id uuid not null references public.leads(id) on delete cascade,
  at timestamptz not null default now(),
  actor text not null default 'system',
  kind text not null,
  detail text not null default ''
);
create index lead_events_lead_idx on public.lead_events (lead_id, at);

create table public.notifications (
  lead_id uuid not null references public.leads(id) on delete cascade,
  channel text not null check (channel in ('whatsapp','email','webhook')),
  status text not null check (status in ('accepted','delivered','failed','not_configured')),
  attempts int not null default 1,
  provider_id text,
  error text,
  updated_at timestamptz not null default now(),
  primary key (lead_id, channel)
);
create index notifications_provider_idx on public.notifications (provider_id);

-- Atomic create + de-duplication: the same phone asking about the same service within 24 h updates the
-- existing enquiry instead of adding a second one. The advisory lock closes the double-click race.
create or replace function public.create_lead(p jsonb) returns table (id uuid, ref text, duplicate boolean)
language plpgsql security definer set search_path = '' as $$
declare existing public.leads; fresh public.leads; extra text := coalesce(p->>'details',''); pics text[];
begin
  perform pg_advisory_xact_lock(hashtextextended((p->>'phone') || '|' || (p->>'service'), 0));
  select coalesce(array_agg(x), '{}') into pics from jsonb_array_elements_text(coalesce(p->'photos','[]'::jsonb)) x;
  select * into existing from public.leads l
    where l.phone = p->>'phone' and l.service = p->>'service' and l.created_at > now() - interval '24 hours'
    order by l.created_at desc limit 1;
  if found then
    update public.leads l set
      updated_at = now(),
      details = case when extra = '' or position(extra in l.details) > 0 then l.details else left(l.details || E'\n---\n' || extra, 6000) end,
      photos = (select coalesce(array_agg(distinct y), '{}') from unnest(l.photos || pics) y),
      email = coalesce(nullif(p->>'email',''), l.email),
      location = coalesce(nullif(p->>'location',''), l.location),
      budget = coalesce(nullif(p->>'budget',''), l.budget),
      preferred_date = coalesce((p->>'preferred_date')::date, l.preferred_date),
      preferred_slot = coalesce(nullif(p->>'preferred_slot',''), l.preferred_slot),
      appointment_status = case when p->>'preferred_date' is not null and l.appointment_status = 'none' then 'requested' else l.appointment_status end
    where l.id = existing.id;
    insert into public.lead_events(lead_id, kind, detail) values (existing.id, 'repeat', 'Customer submitted again via ' || (p->>'source') || '; merged into this enquiry.');
    return query select existing.id, existing.ref, true; return;
  end if;
  insert into public.leads(source,name,phone,email,service,location,property_type,details,budget,contact_method,preferred_date,preferred_slot,appointment_status,photos,consent_at)
  values (p->>'source', p->>'name', p->>'phone', nullif(p->>'email',''), p->>'service', coalesce(p->>'location',''), nullif(p->>'property_type',''), extra, nullif(p->>'budget',''),
          coalesce(nullif(p->>'contact_method',''),'whatsapp'), (p->>'preferred_date')::date, nullif(p->>'preferred_slot',''),
          case when p->>'preferred_date' is null then 'none' else 'requested' end, pics, now())
  returning * into fresh;
  insert into public.lead_events(lead_id, kind, detail) values (fresh.id, 'created', 'Enquiry received via ' || fresh.source || '.');
  return query select fresh.id, fresh.ref, false;
end $$;
revoke all on function public.create_lead(jsonb) from public, anon, authenticated;
grant execute on function public.create_lead(jsonb) to service_role;

-- keep a trail of dashboard edits
create or replace function private.log_lead_change() returns trigger language plpgsql security definer set search_path = '' as $$
declare who text;
begin
  select email into who from public.profiles where user_id = auth.uid();
  if who is null then return new; end if;
  new.updated_at := now();
  if new.status is distinct from old.status then insert into public.lead_events(lead_id,actor,kind,detail) values (new.id, who, 'status', old.status || ' → ' || new.status); end if;
  if new.appointment_status is distinct from old.appointment_status then insert into public.lead_events(lead_id,actor,kind,detail) values (new.id, who, 'appointment', old.appointment_status || ' → ' || new.appointment_status); end if;
  return new;
end $$;
create trigger leads_audit before update on public.leads for each row execute function private.log_lead_change();

-- ---------- rate limiting (fixed window) ----------
create table public.rate_limits (key text not null, window_start timestamptz not null, hits int not null default 1, primary key (key, window_start));
create or replace function public.hit_rate_limit(p_key text, p_limit int, p_window int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window) * p_window); n int;
begin
  insert into public.rate_limits as r (key, window_start) values (p_key, w)
    on conflict (key, window_start) do update set hits = r.hits + 1 returning hits into n;
  return n <= p_limit;
end $$;
revoke all on function public.hit_rate_limit(text,int,int) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text,int,int) to service_role;

-- ---------- editable website content ----------
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 140),
  service text not null,
  area text not null default '',
  description text not null default '',
  completed_on date,
  before_url text, after_url text, video_url text,
  client_consent boolean not null default false,
  published boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  constraint publish_needs_consent_and_media check (not published or (client_consent and (after_url is not null or video_url is not null)))
);
create table public.offers (
  id uuid primary key default gen_random_uuid(),
  title text not null, body text not null default '', cta text not null default 'Request a free quotation',
  service text not null default 'other',
  promo_text text, promo_approved boolean not null default false,
  starts_on date, ends_on date, active boolean not null default true, sort int not null default 0,
  constraint promo_needs_approval check (not active or promo_text is null or promo_text = '' or promo_approved)
);
comment on column public.offers.promo_text is 'Any price or percentage. Cannot go live until promo_approved is ticked by an admin.';
create table public.stats (
  id uuid primary key default gen_random_uuid(),
  value text not null, label text not null, confirmed boolean not null default false, sort int not null default 0
);
comment on column public.stats.confirmed is 'Only confirmed figures are readable by the public website.';
create table public.service_content (slug text primary key, headline text, description text, updated_at timestamptz not null default now());
create table public.settings (key text primary key, value text not null default '');

insert into public.stats(value,label,confirmed,sort) values ('100+','Projects and transformations',false,1),('Nearly 150','Villa renovation projects',false,2);
insert into public.offers(title,body,cta,service,sort) values
 ('Give Your Old Kitchen a Luxury New Look','Request a free kitchen assessment. We look at your cabinet surfaces and tell you honestly which ones will take a wrap.','Request a free assessment','kitchen-wrapping',1),
 ('Transform Your Doors with Premium Finishes','Tell us how many doors you have and what condition they are in, and request a free quotation.','Request a free quotation','door-wrapping',2),
 ('Upgrade Your Wardrobe Without Complete Replacement','Explore the finishes available for sliding and hinged wardrobes.','Explore finishes','wardrobe-wrapping',3),
 ('Give Your Villa a Complete Luxury Makeover','Book a renovation consultation and walk through your villa with us.','Book a consultation','villa-renovation',4);

-- ---------- row level security ----------
alter table public.profiles enable row level security;
alter table public.leads enable row level security;
alter table public.lead_events enable row level security;
alter table public.notifications enable row level security;
alter table public.rate_limits enable row level security;
alter table public.projects enable row level security;
alter table public.offers enable row level security;
alter table public.stats enable row level security;
alter table public.service_content enable row level security;
alter table public.settings enable row level security;

revoke all on all tables in schema public from anon, authenticated;
grant select on public.projects, public.offers, public.stats, public.service_content, public.settings to anon, authenticated;
grant insert, update, delete on public.projects, public.offers, public.stats, public.service_content, public.settings to authenticated;
grant select on public.leads to authenticated;
grant update (status, admin_notes, appointment_status, preferred_date, preferred_slot) on public.leads to authenticated;
grant select on public.lead_events, public.notifications, public.profiles to authenticated;
grant insert, update, delete on public.profiles to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

create policy "own profile or admin" on public.profiles for select to authenticated using (user_id = (select auth.uid()) or (select private.has_role('{admin}')));
create policy "admin manages others" on public.profiles for all to authenticated using ((select private.has_role('{admin}')) and user_id <> (select auth.uid())) with check ((select private.has_role('{admin}')) and user_id <> (select auth.uid()));

create policy "team reads leads" on public.leads for select to authenticated using ((select private.has_role('{admin,staff}')));
create policy "team updates leads" on public.leads for update to authenticated using ((select private.has_role('{admin,staff}'))) with check ((select private.has_role('{admin,staff}')));
create policy "team reads events" on public.lead_events for select to authenticated using ((select private.has_role('{admin,staff}')));
create policy "team reads notifications" on public.notifications for select to authenticated using ((select private.has_role('{admin,staff}')));

create policy "public reads published" on public.projects for select to anon, authenticated using (published or (select private.has_role('{admin}')));
create policy "public reads live offers" on public.offers for select to anon, authenticated using (
  (active and (starts_on is null or starts_on <= (now() at time zone 'Asia/Dubai')::date) and (ends_on is null or ends_on >= (now() at time zone 'Asia/Dubai')::date)) or (select private.has_role('{admin}')));
create policy "public reads confirmed" on public.stats for select to anon, authenticated using (confirmed or (select private.has_role('{admin}')));
create policy "public reads content" on public.service_content for select to anon, authenticated using (true);
create policy "public reads settings" on public.settings for select to anon, authenticated using (true);
create policy "admin writes" on public.projects for all to authenticated using ((select private.has_role('{admin}'))) with check ((select private.has_role('{admin}')));
create policy "admin writes" on public.offers for all to authenticated using ((select private.has_role('{admin}'))) with check ((select private.has_role('{admin}')));
create policy "admin writes" on public.stats for all to authenticated using ((select private.has_role('{admin}'))) with check ((select private.has_role('{admin}')));
create policy "admin writes" on public.service_content for all to authenticated using ((select private.has_role('{admin}'))) with check ((select private.has_role('{admin}')));
create policy "admin writes" on public.settings for all to authenticated using ((select private.has_role('{admin}'))) with check ((select private.has_role('{admin}')));

-- ---------- storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
 ('lead-photos','lead-photos',false,10485760,'{image/jpeg,image/png,image/webp}'),
 ('media','media',true,83886080,'{image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm}')
on conflict (id) do nothing;
create policy "team views lead photos" on storage.objects for select to authenticated using (bucket_id = 'lead-photos' and (select private.has_role('{admin,staff}')));
create policy "admin manages media" on storage.objects for all to authenticated using (bucket_id = 'media' and (select private.has_role('{admin}'))) with check (bucket_id = 'media' and (select private.has_role('{admin}')));

-- First admin: create the user in Authentication > Users, then run:
--   insert into public.profiles(user_id,email,role) select id,email,'admin' from auth.users where email = 'YOU@EXAMPLE.COM';
