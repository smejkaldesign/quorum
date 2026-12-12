-- Connector base URLs are https only (migration 0054): http is refused on insert and update, https and null pass,
-- and the old http-or-https check is gone.
--   supabase/tests/run.sh connector_https_only.sql
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

create or replace function public.auth_user_gate() returns trigger language plpgsql as $$ begin return new; end $$;
insert into auth.users (id, email, aud, role) values ('00000000-0000-4000-8000-0000000000c1', 'connector-https@example.com', 'authenticated', 'authenticated');
insert into public.workspaces (id, user_id, name) values ('01AF00000000000000000000HC', '00000000-0000-4000-8000-0000000000c1', 'Https');

select lives_ok($$insert into public.workspace_connectors (id, workspace_id, provider, label, base_url, secret_id, roles)
  values ('01AF00000000000000000000H1', '01AF00000000000000000000HC', 'openai_compatible', 'Secure', 'https://llm.example.com/v1', gen_random_uuid(), array['notes'])$$,
  'an https base URL is accepted');
select lives_ok($$insert into public.workspace_connectors (id, workspace_id, provider, label, base_url, secret_id, roles)
  values ('01AF00000000000000000000H2', '01AF00000000000000000000HC', 'anthropic', 'No url', null, gen_random_uuid(), array['notes'])$$,
  'a connector without a base URL is accepted');
select lives_ok($$insert into public.workspace_connectors (id, workspace_id, provider, label, base_url, secret_id, roles)
  values ('01AF00000000000000000000H4', '01AF00000000000000000000HC', 'openai_compatible', 'Upper', 'HTTPS://llm.example.com/v1', gen_random_uuid(), array['notes'])$$,
  'the scheme is matched without regard to letter case, as the app does');
select throws_ok($$insert into public.workspace_connectors (id, workspace_id, provider, label, base_url, secret_id, roles)
  values ('01AF00000000000000000000H3', '01AF00000000000000000000HC', 'openai_compatible', 'Plain', 'http://llm.example.com/v1', gen_random_uuid(), array['notes'])$$,
  '23514', null, 'an http base URL is refused on insert');
select throws_ok($$update public.workspace_connectors set base_url = 'http://llm.example.com/v1' where id = '01AF00000000000000000000H1'$$,
  '23514', null, 'an http base URL is refused on update');
select is((select count(*)::int from pg_constraint where conrelid = 'public.workspace_connectors'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%^https?://%'),
  0, 'the old http-or-https check is dropped');

select * from finish();
rollback;
