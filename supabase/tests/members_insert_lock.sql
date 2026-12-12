-- Membership only through the consent flows (migration 0055): an owner cannot insert a members row directly, the
-- invite and domain-join definer functions still add members, an owner can still change a role, and no update can
-- move a membership to another person or workspace.
--   supabase/tests/run.sh members_insert_lock.sql
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

create function pg_temp.as_user(u uuid, email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u::text, 'role', 'authenticated', 'email', email)::text, true), set_config('role', 'authenticated', true);
$$;
create function pg_temp.as_postgres() returns void language sql as $$
  select set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);
$$;

-- fixtures. e1 owns Lock; e2 is invited; e3 joins by domain; e4 is a stranger the owner tries to add
create or replace function public.auth_user_gate() returns trigger language plpgsql as $$ begin return new; end $$;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000000e1', 'owner@locktest.example', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000e2', 'invited-lock@example.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000e3', 'joiner@locktest.example', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000e4', 'stranger-lock@example.com', 'authenticated', 'authenticated');
insert into public.workspaces (id, user_id, name) values ('01LK00000000000000000000WA', '00000000-0000-4000-8000-0000000000e1', 'Lock');
update public.workspaces set domain = 'locktest.example', domain_join = true where id = '01LK00000000000000000000WA';
insert into public.invites (id, user_id, workspace_id, email, role) values
  ('01LK00000000000000000000I1', '00000000-0000-4000-8000-0000000000e1', '01LK00000000000000000000WA', 'invited-lock@example.com', 'member');

select pg_temp.as_user('00000000-0000-4000-8000-0000000000e1', 'owner@locktest.example');
select throws_ok($$insert into public.members (id, user_id, workspace_id, role) values ('01LK00000000000000000000M4', '00000000-0000-4000-8000-0000000000e4', '01LK00000000000000000000WA', 'admin')$$,
  '42501', null, 'an owner cannot insert a member directly');

select pg_temp.as_user('00000000-0000-4000-8000-0000000000e2', 'invited-lock@example.com');
select is(public.accept_invite('01LK00000000000000000000I1')::text, '01LK00000000000000000000WA', 'accepting an invite still adds the member');

select pg_temp.as_user('00000000-0000-4000-8000-0000000000e3', 'joiner@locktest.example');
select is(public.join_by_domain('01LK00000000000000000000WA')::text, '01LK00000000000000000000WA', 'joining by domain still adds the member');

select pg_temp.as_postgres();
select is((select count(*)::int from public.members where workspace_id = '01LK00000000000000000000WA' and deleted_at is null), 3, 'owner, invitee and domain joiner are members; the stranger is not');

select pg_temp.as_user('00000000-0000-4000-8000-0000000000e1', 'owner@locktest.example');
select lives_ok($$update public.members set role = 'admin' where workspace_id = '01LK00000000000000000000WA' and user_id = '00000000-0000-4000-8000-0000000000e2'$$,
  'an owner can still change a role');
select throws_ok($$update public.members set user_id = '00000000-0000-4000-8000-0000000000e4' where workspace_id = '01LK00000000000000000000WA' and user_id = '00000000-0000-4000-8000-0000000000e3'$$,
  '42501', 'A membership cannot move to another person or workspace', 'an owner cannot move a membership to another person');

select pg_temp.as_postgres();
insert into public.workspaces (id, user_id, name) values ('01LK00000000000000000000WB', '00000000-0000-4000-8000-0000000000e4', 'Other lock');
select throws_ok($$update public.members set workspace_id = '01LK00000000000000000000WB' where workspace_id = '01LK00000000000000000000WA' and user_id = '00000000-0000-4000-8000-0000000000e2'$$,
  '42501', 'A membership cannot move to another person or workspace', 'no caller can move a membership to another workspace');
select is((select role from public.members where workspace_id = '01LK00000000000000000000WA' and user_id = '00000000-0000-4000-8000-0000000000e2'), 'admin', 'the role change stuck');

select * from finish();
rollback;
