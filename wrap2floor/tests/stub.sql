-- Minimal stand-in for the parts of Supabase the migration relies on. Tests only.
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role authenticator login noinherit password 'x'; grant anon, authenticated, service_role to authenticator;
grant usage on schema public to anon, authenticated, service_role;
create schema auth; create table auth.users(id uuid primary key default gen_random_uuid(), email text unique); grant usage on schema auth to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::json->>'sub','')::uuid $$;
create schema storage; create table storage.buckets(id text primary key, name text, public bool, file_size_limit bigint, allowed_mime_types text[]); create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text, primary key(bucket_id,name)); alter table storage.objects enable row level security;
grant usage on schema storage to authenticated, service_role; grant all on storage.objects to authenticated, service_role;
