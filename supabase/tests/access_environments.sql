-- Access per environment (migration 0051): the backfill, the platform owner in both, codes that open one environment
-- or both, activation by a signed-in account, revocation, and who may call what. A pgTAP file, so `supabase test db`
-- runs it; plain psql runs it too, inside one transaction that is rolled back:
--   docker exec -i supabase_db_quorum psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f - < supabase/tests/access_environments.sql
begin;
create extension if not exists pgtap with schema extensions;
select plan(50);

create function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u::text, 'role', 'authenticated')::text, true), set_config('role', 'authenticated', true);
$$;
create function pg_temp.as_postgres() returns void language sql as $$
  select set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);
$$;
-- a security definer function runs as postgres with the caller's claims; issuing is called that way (0043 keeps it internal)
create function pg_temp.as_definer_for(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u::text, 'role', 'authenticated')::text, true), set_config('role', 'postgres', true);
$$;
create function pg_temp.live(u uuid) returns text[] language sql as $$
  select coalesce(array_agg(x.environment order by x.environment), array[]::text[]) from public.account_environments x where x.user_id = u and x.revoked_at is null;
$$;
create function pg_temp.access(env text) returns jsonb language sql as $$ select public.account_access(env); $$;

-- 1. the backfill: every account that existed before this test holds production, every platform owner holds both
select is((select count(*)::int from auth.users u where not exists (select 1 from public.account_environments x where x.user_id = u.id and x.environment = 'production' and x.revoked_at is null)), 0, 'every existing account holds production');
select is((select count(*)::int from public.platform_owners o where not exists (select 1 from public.account_environments x where x.user_id = o.user_id and x.environment = 'development' and x.revoked_at is null)), 0, 'every platform owner holds development');

-- 2. who may call what
select ok(not has_function_privilege('anon', 'public.account_access(text)', 'execute'), 'anon cannot read access');
select ok(not has_function_privilege('anon', 'public.access_code_activate(text)', 'execute'), 'anon cannot activate a code');
select ok(not has_function_privilege('anon', 'public.platform_grant_environment(uuid, text)', 'execute'), 'anon cannot grant an environment');
select ok(not has_function_privilege('anon', 'public.platform_revoke_environment(uuid, text)', 'execute'), 'anon cannot revoke an environment');
select ok(not has_function_privilege('anon', 'public.platform_set_code_environment(public.ulid, text)', 'execute'), 'anon cannot change a code');
select ok(not has_function_privilege('anon', 'public.platform_account_environments()', 'execute'), 'anon cannot list environments');
select ok(has_function_privilege('authenticated', 'public.account_access(text)', 'execute'), 'a signed-in account reads its access');
select ok(has_function_privilege('authenticated', 'public.access_code_activate(text)', 'execute'), 'a signed-in account activates a code');
select ok(not has_function_privilege('authenticated', 'public.account_grant_environments(uuid, text, public.ulid, uuid)', 'execute'), 'the grant helper stays internal');
select ok(not has_function_privilege('authenticated', 'public.account_environment_list(uuid)', 'execute'), 'nobody reads another account''s environments through the list helper');
select ok(not has_function_privilege('authenticated', 'public.platform_issue_access_code(text, text, integer, text, text)', 'execute'), 'issuing stays internal as in 0043');
select ok(not has_table_privilege('authenticated', 'public.account_environments', 'select'), 'no one reads the table directly');

-- fixtures. f0 runs Quorum; the codes: p1 production, d1 development, b1 both, x1 for activation tests
-- the operator signs up with a code like anyone, then becomes the owner
insert into public.access_codes (email, code, claimed_at, environment) values
  ('operator-env@example.com', 'OPRENVA2', now(), 'production'),
  ('prod-env@example.com', 'PRDENVA2', now(), 'production'),
  ('dev-env@example.com', 'DEVENVA2', now(), 'development'),
  ('both-env@example.com', 'BTHENVA2', now(), 'both');
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000000f0', 'operator-env@example.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000f1', 'prod-env@example.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000f2', 'dev-env@example.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000f3', 'both-env@example.com', 'authenticated', 'authenticated');
insert into public.platform_owners (user_id) values ('00000000-0000-4000-8000-0000000000f0');

-- 3. sign-up grants what the code covers
select is(pg_temp.live('00000000-0000-4000-8000-0000000000f1'), array['production'], 'a production code signs up for production');
select is(pg_temp.live('00000000-0000-4000-8000-0000000000f2'), array['development'], 'a development code signs up for development only');
select is(pg_temp.live('00000000-0000-4000-8000-0000000000f3'), array['development', 'production'], 'a both code signs up for both');
select throws_like($$ insert into auth.users (id, email, aud, role) values ('00000000-0000-4000-8000-0000000000f9', 'nobody-env@example.com', 'authenticated', 'authenticated') $$, '%access code is needed%', 'a new email with neither code nor invite is still refused');

-- an invite from a live workspace admits a sign-up without a code, for production
insert into public.workspaces (id, user_id, name, plan) values ('01AE00000000000000000000WA', '00000000-0000-4000-8000-0000000000f1', 'Env works', 'cloud');
insert into public.invites (id, user_id, workspace_id, email) values (public.gen_ulid(), '00000000-0000-4000-8000-0000000000f1', '01AE00000000000000000000WA', 'invited-env@example.com');
insert into auth.users (id, email, aud, role) values ('00000000-0000-4000-8000-0000000000f4', 'invited-env@example.com', 'authenticated', 'authenticated');
select is(pg_temp.live('00000000-0000-4000-8000-0000000000f4'), array['production'], 'an invite-only sign-up gets production');

-- 4. account_access per environment
select pg_temp.as_user('00000000-0000-4000-8000-0000000000f2');
select is((pg_temp.access('development') ->> 'active')::boolean, true, 'the dev-only account is active in development');
select is((pg_temp.access('production') ->> 'active')::boolean, false, 'and inactive in production');
select is(pg_temp.access('production') -> 'environments', '["development"]'::jsonb, 'and is told which environment it holds');
select throws_like($$ select public.account_access('staging') $$, '%production or development%', 'an unknown environment is refused');
select pg_temp.as_user('00000000-0000-4000-8000-0000000000f0');
select is(pg_temp.access('production') ->> 'owner', 'true', 'the platform owner is marked');
select is((pg_temp.access('development') ->> 'active')::boolean and (pg_temp.access('production') ->> 'active')::boolean, true, 'the platform owner is active in both');

-- 5. activation by a signed-in account
select pg_temp.as_postgres();
insert into public.access_codes (email, code, environment) values ('dev-env@example.com', 'ACTPRDA2', 'production'), ('prod-env@example.com', 'OTHERSA2', 'development');
insert into public.access_codes (email, code, environment, expires_at) values ('dev-env@example.com', 'EXPIRDA2', 'both', now() - interval '1 day');
select pg_temp.as_user('00000000-0000-4000-8000-0000000000f2');
select throws_like($$ select public.access_code_activate('OTHERSA2') $$, '%not valid for this account%', 'a code issued to another email is refused');
select throws_like($$ select public.access_code_activate('EXPIRDA2') $$, '%not valid for this account%', 'an expired code is refused');
select is(public.access_code_activate('actp-rda2') -> 'environments', '["development", "production"]'::jsonb, 'a live code of the caller adds the missing environment');
select is((pg_temp.access('production') ->> 'active')::boolean, true, 'the account is now active in production');
select is((public.access_code_activate('ACTPRDA2') ->> 'environment'), 'production', 'entering the same code again is accepted');
select pg_temp.as_postgres();
select is((select count(*)::int from public.account_environments x where x.user_id = '00000000-0000-4000-8000-0000000000f2' and x.revoked_at is null), 2, 'and adds no second row');
select ok((select redeemed_by = '00000000-0000-4000-8000-0000000000f2' from public.access_codes where code = 'ACTPRDA2'), 'the code is redeemed by the account');

-- 6. revoking a redeemed code leaves the account as it was
update public.access_codes set revoked_at = now() where code = 'PRDENVA2';
select pg_temp.as_user('00000000-0000-4000-8000-0000000000f1');
select is((pg_temp.access('production') ->> 'active')::boolean, true, 'a revoked code does not deactivate its account');

-- 7. the platform RPCs (no passkey registered, so the owner's session passes is_platform_owner)
select pg_temp.as_user('00000000-0000-4000-8000-0000000000f1');
select throws_like($$ select public.platform_grant_environment('00000000-0000-4000-8000-0000000000f1', 'development') $$, '%Only the platform owner%', 'only the owner grants');
select throws_like($$ select public.platform_revoke_environment('00000000-0000-4000-8000-0000000000f1', 'production') $$, '%Only the platform owner%', 'only the owner revokes');
select throws_like($$ select public.platform_set_code_environment('01AE0000000000000000000000', 'both') $$, '%Only the platform owner%', 'only the owner changes a code');
select throws_like($$ select * from public.platform_account_environments() $$, '%Only the platform owner%', 'only the owner lists environments');
select pg_temp.as_user('00000000-0000-4000-8000-0000000000f0');
select is(public.platform_grant_environment('00000000-0000-4000-8000-0000000000f1', 'development') -> 'environments', '["development", "production"]'::jsonb, 'the owner grants development');
select is(public.platform_revoke_environment('00000000-0000-4000-8000-0000000000f1', 'production') -> 'environments', '["development"]'::jsonb, 'the owner revokes production');
select throws_like($$ select public.platform_revoke_environment('00000000-0000-4000-8000-0000000000f0', 'production') $$, '%keeps both%', 'the owner cannot lose an environment');
select pg_temp.as_definer_for('00000000-0000-4000-8000-0000000000f0');
select is(public.platform_issue_access_code('late-env@example.com', null, 30, 'free', 'development') ->> 'environment', 'development', 'a code is issued for development');
select is((public.platform_issue_access_code('late-env@example.com') ->> 'environment'), 'production', 'the default is production, and an open development code stays open beside it');
select is((select count(*)::int from public.access_codes where email = 'late-env@example.com' and revoked_at is null), 2, 'one open code per environment');
select throws_like($$ select public.platform_set_code_environment((select id from public.access_codes where email = 'late-env@example.com' and environment = 'development' and revoked_at is null), 'both') $$, '%already has an open code%', 'widening an open code onto another open code''s environment is refused, as issuing would revoke it');
select is(public.platform_set_code_environment((select id from public.access_codes where code = 'BTHENVA2'), 'production') ->> 'added', '0', 'narrowing a redeemed code takes nothing away');
select is(pg_temp.live('00000000-0000-4000-8000-0000000000f3'), array['development', 'production'], 'the account keeps both');
select is((select count(*)::int from public.platform_audit where action in ('grant_environment', 'revoke_environment', 'set_code_environment', 'issue_access_code') and actor = '00000000-0000-4000-8000-0000000000f0'), 5, 'each change writes the audit');

-- 8. with a passkey registered, the owner's plain session is refused until it presents a passkey session (0017)
select pg_temp.as_postgres();
insert into public.platform_passkeys (user_id, credential_id, public_key) values ('00000000-0000-4000-8000-0000000000f0', 'env-test-credential', 'env-test-key');
select pg_temp.as_user('00000000-0000-4000-8000-0000000000f0');
select throws_like($$ select * from public.platform_account_environments() $$, '%Only the platform owner%', 'a passkey owner without a passkey session cannot list environments');
select throws_like($$ select public.platform_grant_environment('00000000-0000-4000-8000-0000000000f1', 'production') $$, '%Only the platform owner%', 'nor grant one');
select is((pg_temp.access('development') ->> 'active')::boolean, true, 'the app''s own access check still admits the owner, with no passkey session');

select pg_temp.as_postgres();
select * from finish();
rollback;
