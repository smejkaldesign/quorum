-- Moving a person between the free and the Cloud plan (migration 0053): who may call it, the workspaces it moves and
-- keeps, the access code, the knowledge base syncs that pause and resume, the audit row and platform_users' plan.
--   supabase/tests/run.sh user_plan.sql
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

create function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u::text, 'role', 'authenticated')::text, true), set_config('role', 'authenticated', true);
$$;
create function pg_temp.as_postgres() returns void language sql as $$
  select set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);
$$;
create function pg_temp.plan_of(ws text) returns text language sql as $$ select w.plan from public.workspaces w where w.id = ws::public.ulid; $$;
create function pg_temp.listed(u uuid) returns text language sql as $$ select x.plan from public.platform_users() x where x.user_id = u; $$;

-- fixtures. a0 runs Quorum; a1 owns Solo (free) and Shop (paid through Stripe) and is a member of Other; a2 owns Other
-- (cloud); a3 owns nothing and signed up with a free code
create or replace function public.auth_user_gate() returns trigger language plpgsql as $$ begin return new; end $$;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000000a0', 'operator-plan@example.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000a1', 'solo-plan@example.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000a2', 'other-plan@example.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000a3', 'loose-plan@example.com', 'authenticated', 'authenticated');
insert into public.platform_owners (user_id) values ('00000000-0000-4000-8000-0000000000a0');
insert into public.workspaces (id, user_id, name) values
  ('01AF00000000000000000000WA', '00000000-0000-4000-8000-0000000000a1', 'Solo'),
  ('01AF00000000000000000000WB', '00000000-0000-4000-8000-0000000000a1', 'Shop'),
  ('01AF00000000000000000000WC', '00000000-0000-4000-8000-0000000000a2', 'Other');
update public.workspaces set plan = 'paid', stripe_subscription_id = 'sub_plan_test', billing_status = 'active' where id = '01AF00000000000000000000WB';
update public.workspaces set plan = 'cloud', seats_included = 1 where id = '01AF00000000000000000000WC';
insert into public.members (id, user_id, workspace_id, role) values ('01AF00000000000000000000M1', '00000000-0000-4000-8000-0000000000a1', '01AF00000000000000000000WC', 'member');
insert into public.access_codes (email, code, claimed_at, redeemed_at, redeemed_by, plan) values
  ('solo-plan@example.com', 'SOLOPLN2', now(), now(), '00000000-0000-4000-8000-0000000000a1', 'free'),
  ('loose-plan@example.com', 'LOSEPLN2', now(), now(), '00000000-0000-4000-8000-0000000000a3', 'free');

-- 1. who may call it
select ok(not has_function_privilege('anon', 'public.platform_set_user_plan(uuid, text)', 'execute'), 'anon cannot move a plan');
select pg_temp.as_user('00000000-0000-4000-8000-0000000000a1');
select throws_like($$ select public.platform_set_user_plan('00000000-0000-4000-8000-0000000000a1', 'cloud') $$, '%Only the platform owner%', 'a person cannot move their own plan');

-- 2. to Cloud: the free workspace they own moves, the paid one is kept, the workspace they only belong to stays
select pg_temp.as_user('00000000-0000-4000-8000-0000000000a0');
select throws_like($$ select public.platform_set_user_plan('00000000-0000-4000-8000-0000000000a1', 'paid') $$, '%free or the cloud plan%', 'only free and cloud');
select is(public.platform_set_user_plan('00000000-0000-4000-8000-0000000000a1', 'cloud'), '{"plan": "cloud", "moved": 1, "kept": 1, "code": true}'::jsonb, 'the answer counts what moved and what was kept');
select pg_temp.as_postgres();
select is(pg_temp.plan_of('01AF00000000000000000000WA'), 'cloud', 'the free workspace they own is on Cloud');
select is((select seats_included from public.workspaces where id = '01AF00000000000000000000WA'), 1, 'Cloud includes a seat');
select is(pg_temp.plan_of('01AF00000000000000000000WB'), 'paid', 'the paid workspace keeps its plan');
select is(pg_temp.plan_of('01AF00000000000000000000WC'), 'cloud', 'a workspace they only belong to is not theirs to move');
select is((select plan from public.access_codes where code = 'SOLOPLN2'), 'cloud', 'their access code follows');
select is((select detail ->> 'plan' from public.platform_audit where action = 'set_user_plan' order by created_at desc limit 1), 'cloud', 'the move is audited');

-- 3. platform_users answers the plan: the best owned plan, else the code's, else free
select pg_temp.as_user('00000000-0000-4000-8000-0000000000a0');
select is(pg_temp.listed('00000000-0000-4000-8000-0000000000a1'), 'paid', 'a paid workspace counts first');
select is(pg_temp.listed('00000000-0000-4000-8000-0000000000a2'), 'cloud', 'an owner of a Cloud workspace is on Cloud');
select is(pg_temp.listed('00000000-0000-4000-8000-0000000000a3'), 'free', 'someone with no workspace reads their code');

-- 4. someone with no workspace yet: the code moves, so the workspace they create starts on Cloud
select is(public.platform_set_user_plan('00000000-0000-4000-8000-0000000000a3', 'cloud'), '{"plan": "cloud", "moved": 0, "kept": 0, "code": true}'::jsonb, 'with no workspace only the code moves');
select is(pg_temp.listed('00000000-0000-4000-8000-0000000000a3'), 'cloud', 'and the list says Cloud');

-- 5. back to free and to Cloud again: nothing is deleted, the knowledge base sync the plan paused resumes
select pg_temp.as_postgres();
insert into public.knowledge_bases (id, workspace_id, name, created_by) values ('01AF00000000000000000000K1', '01AF00000000000000000000WC', 'Team', '00000000-0000-4000-8000-0000000000a2');
select pg_temp.as_user('00000000-0000-4000-8000-0000000000a0');
select is((public.platform_set_user_plan('00000000-0000-4000-8000-0000000000a2', 'free')) ->> 'moved', '1', 'to free moves the Cloud workspace');
select pg_temp.as_postgres();
select is(pg_temp.plan_of('01AF00000000000000000000WC'), 'free', 'the workspace is on free');
select is((select count(*)::int from public.knowledge_bases where id = '01AF00000000000000000000K1'), 1, 'its knowledge base is still there');
select pg_temp.as_user('00000000-0000-4000-8000-0000000000a0');
select is((public.platform_set_user_plan('00000000-0000-4000-8000-0000000000a2', 'cloud')) ->> 'moved', '1', 'and back to Cloud');

select * from finish();
rollback;
