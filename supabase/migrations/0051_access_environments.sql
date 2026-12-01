-- applied-when: select to_regclass('public.account_environments') is not null
-- Quorum hosted edition, step 51: access per environment. The Cloud edition now signs in first and then asks whether
-- the account may use the copy it runs in: the installed app is production, a copy started from a checkout is
-- development (app/edition.js). An access code carries the environment it opens (production, development or both),
-- and an account holds one row per environment it may use. The platform owner (migration 0008) is admitted in both
-- without a row. Revoking a code never takes access away from an account that already redeemed it; only
-- platform_revoke_environment does that.
--
-- What changes:
--   access_codes.environment, and one open code per email and environment (was one per email, migration 0009)
--   account_environments, written and read only by the security definer functions below
--   auth_user_gate redeems every claimed code and grants what each covers; an invite alone grants production
--   access_code_activate lets a signed-in account redeem a code issued to its email, without signing out
--   account_access answers whether the caller may use an environment
--   beta_installs records signed-in installs by account, Mac and environment; code_id is optional for those rows
--   access_codes.development_machine_id holds a free code on one Mac in development, as redeemed_machine_id does in production
--   the platform RPCs take and return the environment
-- Every existing account gets production and every platform owner gets both, so nobody signed in today is turned away.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Codes carry an environment
-- ---------------------------------------------------------------------------------------------------------------
alter table public.access_codes
  add column environment text not null default 'production' check (environment in ('production', 'development', 'both'));
drop index if exists public.access_codes_open_email;
create unique index access_codes_open_email on public.access_codes (email, environment) where redeemed_at is null and revoked_at is null;

-- the environments a code value covers, in a fixed order
create or replace function public.access_environments_of(environment text) returns text[]
language sql immutable set search_path = '' as $$
  select case access_environments_of.environment when 'both' then array['development', 'production'] when 'development' then array['development'] else array['production'] end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Access per account and environment
-- ---------------------------------------------------------------------------------------------------------------
create table public.account_environments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  environment text not null check (environment in ('production', 'development')),
  code_id public.ulid references public.access_codes (id) on delete set null,
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz
);
-- one live row per account and environment; revoked rows stay as the record
create unique index account_environments_live on public.account_environments (user_id, environment) where revoked_at is null;
create index account_environments_user_id_fk_idx on public.account_environments (user_id);
create index account_environments_code_id_fk_idx on public.account_environments (code_id);
create index account_environments_granted_by_fk_idx on public.account_environments (granted_by);
alter table public.account_environments enable row level security;
-- no policies on purpose: only the security definer functions in this file read or write the table
revoke all on public.account_environments from public, anon, authenticated;

-- adds a live row for each environment `environment` covers that the account does not hold yet; answers how many
create or replace function public.account_grant_environments(uid uuid, environment text, code_id public.ulid default null, grantor uuid default null) returns integer
language plpgsql security definer set search_path = public as $$
declare e text; n integer := 0;
begin
  foreach e in array public.access_environments_of(account_grant_environments.environment) loop
    if not exists (select 1 from public.account_environments x where x.user_id = account_grant_environments.uid and x.environment = e and x.revoked_at is null) then
      insert into public.account_environments (user_id, environment, code_id, granted_by)
        values (account_grant_environments.uid, e, account_grant_environments.code_id, account_grant_environments.grantor);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- the live environments of an account, the platform owner holding both
create or replace function public.account_environment_list(uid uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select case when public.account_is_platform_owner(account_environment_list.uid) then array['development', 'production']
    else coalesce((select array_agg(distinct x.environment order by x.environment) from public.account_environments x where x.user_id = account_environment_list.uid and x.revoked_at is null), array[]::text[]) end;
$$;

-- every account that exists today keeps production; the platform owner gets both
insert into public.account_environments (user_id, environment, code_id)
  select u.id, 'production', (select a.id from public.access_codes a where a.redeemed_by = u.id order by a.redeemed_at desc limit 1)
  from auth.users u
  where not exists (select 1 from public.account_environments x where x.user_id = u.id and x.environment = 'production' and x.revoked_at is null);
insert into public.account_environments (user_id, environment)
  select o.user_id, 'development' from public.platform_owners o
  where not exists (select 1 from public.account_environments x where x.user_id = o.user_id and x.environment = 'development' and x.revoked_at is null);

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Sign-up: the 0038 gate, now redeeming every claimed code (a person can hold an open production code and an open
-- development code at once) and granting what each covers. An invite still admits a sign-up without a code, and grants
-- production, the environment the inviting workspace runs in.
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.auth_user_gate() returns trigger
language plpgsql security definer set search_path = public as $$
declare c public.access_codes; invited boolean; redeemed boolean := false;
begin
  invited := exists (
    select 1 from public.invites i join public.workspaces w on w.id = i.workspace_id
    where i.email = lower(new.email) and i.accepted_at is null and i.deleted_at is null and i.expires_at > now()
      and w.deleted_at is null and w.plan in ('paid', 'cloud', 'internal'));
  for c in
    update public.access_codes a set redeemed_at = now(), redeemed_by = new.id
      where a.email = lower(new.email) and a.redeemed_at is null and a.revoked_at is null and a.expires_at > now() and (invited or a.claimed_at > now() - interval '1 hour')
      returning *
  loop
    redeemed := true;
    perform public.account_grant_environments(new.id, c.environment, c.id, null);
    update public.access_requests r set user_id = new.id, signed_in_at = now() where r.code_id = c.id;
  end loop;
  if not redeemed and not invited then raise exception 'An access code is needed to sign up for Quorum Cloud'; end if;
  if invited then perform public.account_grant_environments(new.id, 'production', null, null); end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. What the signed-in app calls
-- ---------------------------------------------------------------------------------------------------------------
-- whether the caller may use `environment`: { active, owner, plan, environments }. plan is the plan of the code the
-- account last redeemed (free without one)
create or replace function public.account_access(environment text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); env text := lower(trim(coalesce(account_access.environment, ''))); owner boolean; envs text[]; p text;
begin
  if uid is null then raise exception 'You need to sign in first'; end if;
  if env not in ('production', 'development') then raise exception 'The environment is production or development'; end if;
  owner := public.account_is_platform_owner(uid);
  envs := public.account_environment_list(uid);
  select a.plan into p from public.access_codes a where a.redeemed_by = uid order by a.redeemed_at desc limit 1;
  return jsonb_build_object('active', owner or env = any(envs), 'owner', owner, 'plan', coalesce(p, 'free'), 'environments', to_jsonb(envs));
end $$;

-- a signed-in account enters a code issued to its own email: a live code is redeemed and the environments it covers
-- are added. A code this account already redeemed is accepted again and adds whatever is missing, so a code that was
-- widened to both later reaches the account. Answers { environment, plan, environments }
create or replace function public.access_code_activate(code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); e text; c public.access_codes; k text := upper(regexp_replace(coalesce(access_code_activate.code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if uid is null then raise exception 'You need to sign in first'; end if;
  select lower(u.email::text) into e from auth.users u where u.id = uid;
  select * into c from public.access_codes a
    where a.code = k and a.email = e and a.revoked_at is null
      and ((a.redeemed_at is null and a.expires_at > now()) or a.redeemed_by = uid)
    order by a.issued_at desc limit 1 for update;
  if not found then raise exception 'That access code is not valid for this account'; end if;
  if c.redeemed_at is null then
    update public.access_codes a set redeemed_at = now(), redeemed_by = uid, claimed_at = coalesce(a.claimed_at, now()) where a.id = c.id;
    update public.access_requests r set user_id = uid, signed_in_at = coalesce(r.signed_in_at, now()) where r.code_id = c.id;
  end if;
  perform public.account_grant_environments(uid, c.environment, c.id, null);
  return jsonb_build_object('environment', c.environment, 'plan', c.plan, 'environments', to_jsonb(public.account_environment_list(uid)));
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- 5. Installs: a signed-in install is recorded by account, Mac and environment, with or without a code. The relay
-- writes these rows with the service role (relay/beta.js); a code install keeps its (code_id, machine_id) key.
-- ---------------------------------------------------------------------------------------------------------------
alter table public.beta_installs
  alter column code_id drop not null,
  add column user_id uuid references auth.users (id) on delete cascade,
  add column environment text not null default 'production' check (environment in ('production', 'development')),
  add constraint beta_installs_user_machine_environment unique (user_id, machine_id, environment),
  add constraint beta_installs_owner check (code_id is not null or user_id is not null);

-- the open-source edition holds a free code on one Mac per environment. Production has redeemed_machine_id (0018);
-- development gets its own column, written by the same conditional update (only while it is null), so two Macs racing
-- for one code in development cannot both win
alter table public.access_codes add column development_machine_id text;

-- ---------------------------------------------------------------------------------------------------------------
-- 6. The platform RPCs for the admin app. The issuing and approving functions take the environment last with a
-- default, so the admin build that does not send it keeps working; the older overloads go so a named call stays
-- unambiguous, as in 0018. Each change writes platform_audit.
-- ---------------------------------------------------------------------------------------------------------------
drop function if exists public.platform_issue_access_code(text, text, integer, text);
create or replace function public.platform_issue_access_code(email text, note text default null, days integer default 30, plan text default 'free', environment text default 'production') returns jsonb
language plpgsql security definer set search_path = public as $$
declare e text; p text; env text; row_out jsonb;
begin
  if not public.is_platform_owner() then raise exception 'Only the platform owner can do that'; end if;
  e := lower(trim(coalesce(platform_issue_access_code.email, '')));
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a full email address'; end if;
  if coalesce(platform_issue_access_code.days, 30) not between 1 and 365 then raise exception 'A code lasts between 1 and 365 days'; end if;
  p := coalesce(nullif(lower(trim(platform_issue_access_code.plan)), ''), 'free');
  if p not in ('free', 'cloud') then raise exception 'A code grants the free or the cloud plan'; end if;
  env := coalesce(nullif(lower(trim(platform_issue_access_code.environment)), ''), 'production');
  if env not in ('production', 'development', 'both') then raise exception 'A code opens production, development or both'; end if;
  -- a new code replaces the open codes of this email that cover any of the same environments
  update public.access_codes a set revoked_at = now()
    where a.email = e and a.redeemed_at is null and a.revoked_at is null and public.access_environments_of(a.environment) && public.access_environments_of(env);
  insert into public.access_codes (email, code, note, issued_by, expires_at, plan, environment)
    values (e, public.gen_access_code(), nullif(trim(coalesce(platform_issue_access_code.note, '')), ''), auth.uid(), now() + make_interval(days => coalesce(platform_issue_access_code.days, 30)), p, env)
    returning jsonb_build_object('id', id, 'email', access_codes.email, 'code', code, 'note', access_codes.note, 'issued_at', issued_at, 'expires_at', expires_at, 'plan', access_codes.plan, 'environment', access_codes.environment) into row_out;
  insert into public.platform_audit (actor, action, detail) values (auth.uid(), 'issue_access_code', jsonb_build_object('email', e, 'plan', p, 'environment', env));
  return row_out;
end $$;

drop function if exists public.platform_invite_request(public.ulid, integer, text, text);
create or replace function public.platform_invite_request(id public.ulid, days integer default 30, note text default null, plan text default 'free', environment text default 'production') returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.access_requests; issued jsonb;
begin
  if not public.is_platform_owner() then raise exception 'Only the platform owner can do that'; end if;
  select * into r from public.access_requests a where a.id = platform_invite_request.id;
  if not found then raise exception 'That request no longer exists'; end if;
  issued := public.platform_issue_access_code(r.email, coalesce(nullif(trim(coalesce(platform_invite_request.note, '')), ''), r.name), coalesce(platform_invite_request.days, 30), platform_invite_request.plan, platform_invite_request.environment);
  -- as in 0018: the installs earlier codes of this email recorded move onto the new code
  update public.beta_installs i set code_id = (issued->>'id')::public.ulid where i.code_id in (select a.id from public.access_codes a where a.email = r.email and a.id <> (issued->>'id')::public.ulid);
  update public.access_requests a set status = 'invited', decided_at = now(), decided_by = auth.uid(), code_id = (issued->>'id')::public.ulid, admin_note = nullif(trim(coalesce(platform_invite_request.note, '')), '')
    where a.id = platform_invite_request.id;
  insert into public.platform_audit (actor, action, detail) values (auth.uid(), 'invite_request', jsonb_build_object('email', r.email, 'request', r.id, 'plan', issued->>'plan', 'environment', issued->>'environment'));
  return issued || jsonb_build_object('request_id', r.id, 'name', r.name);
end $$;

-- the environment a code opens, changed in place. An account that already redeemed the code gains what the new value
-- covers; nothing it holds is taken away (platform_revoke_environment does that)
create or replace function public.platform_set_code_environment(code_id public.ulid, environment text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c public.access_codes; env text; added integer := 0;
begin
  if not public.is_platform_owner() then raise exception 'Only the platform owner can do that'; end if;
  env := coalesce(nullif(lower(trim(platform_set_code_environment.environment)), ''), 'production');
  if env not in ('production', 'development', 'both') then raise exception 'A code opens production, development or both'; end if;
  select * into c from public.access_codes a where a.id = platform_set_code_environment.code_id;
  if not found then raise exception 'That code no longer exists'; end if;
  if c.revoked_at is not null then raise exception 'That code was revoked; approve the request again'; end if;
  -- the same overlap rule as issuing, so two open codes of one email never cover the same environment
  if c.redeemed_at is null and exists (select 1 from public.access_codes a where a.email = c.email and a.id <> c.id and a.redeemed_at is null and a.revoked_at is null
                                         and public.access_environments_of(a.environment) && public.access_environments_of(env)) then
    raise exception 'This email already has an open code for that environment';
  end if;
  update public.access_codes a set environment = env where a.id = c.id;
  if c.redeemed_by is not null then added := public.account_grant_environments(c.redeemed_by, env, c.id, auth.uid()); end if;
  insert into public.platform_audit (actor, action, detail) values (auth.uid(), 'set_code_environment', jsonb_build_object('email', c.email, 'environment', env, 'added', added));
  return jsonb_build_object('id', c.id, 'environment', env, 'added', added);
end $$;

-- every account's environments, live and revoked, with the platform owner marked
create or replace function public.platform_account_environments()
returns table (user_id uuid, email text, environment text, code_id public.ulid, code text, granted_at timestamptz, granted_by_email text, revoked_at timestamptz, platform_owner boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_owner() then raise exception 'Only the platform owner can do that'; end if;
  return query
    select x.user_id, u.email::text, x.environment, x.code_id, a.code, x.granted_at, g.email::text, x.revoked_at, public.account_is_platform_owner(x.user_id)
    from public.account_environments x
      join auth.users u on u.id = x.user_id
      left join public.access_codes a on a.id = x.code_id
      left join auth.users g on g.id = x.granted_by
    order by lower(u.email::text), x.environment, x.granted_at desc;
end $$;

-- the owner gives an account an environment (production, development or both) without a code
create or replace function public.platform_grant_environment(user_id uuid, environment text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e text; env text; added integer;
begin
  if not public.is_platform_owner() then raise exception 'Only the platform owner can do that'; end if;
  env := lower(trim(coalesce(platform_grant_environment.environment, '')));
  if env not in ('production', 'development', 'both') then raise exception 'The environment is production, development or both'; end if;
  select lower(u.email::text) into e from auth.users u where u.id = platform_grant_environment.user_id;
  if not found then raise exception 'That account no longer exists'; end if;
  added := public.account_grant_environments(platform_grant_environment.user_id, env, null, auth.uid());
  insert into public.platform_audit (actor, action, detail) values (auth.uid(), 'grant_environment', jsonb_build_object('email', e, 'environment', env, 'added', added));
  return jsonb_build_object('user_id', platform_grant_environment.user_id, 'environment', env, 'added', added, 'environments', to_jsonb(public.account_environment_list(platform_grant_environment.user_id)));
end $$;

-- the owner takes an environment away from an account; the account keeps its other environment and its data
create or replace function public.platform_revoke_environment(user_id uuid, environment text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e text; env text;
begin
  if not public.is_platform_owner() then raise exception 'Only the platform owner can do that'; end if;
  env := lower(trim(coalesce(platform_revoke_environment.environment, '')));
  if env not in ('production', 'development') then raise exception 'The environment is production or development'; end if;
  select lower(u.email::text) into e from auth.users u where u.id = platform_revoke_environment.user_id;
  if not found then raise exception 'That account no longer exists'; end if;
  if public.account_is_platform_owner(platform_revoke_environment.user_id) then raise exception 'The account that runs Quorum keeps both environments'; end if;
  update public.account_environments x set revoked_at = now()
    where x.user_id = platform_revoke_environment.user_id and x.environment = env and x.revoked_at is null;
  if not found then raise exception 'That account does not hold that environment'; end if;
  insert into public.platform_audit (actor, action, detail) values (auth.uid(), 'revoke_environment', jsonb_build_object('email', e, 'environment', env));
  return jsonb_build_object('user_id', platform_revoke_environment.user_id, 'environment', env, 'environments', to_jsonb(public.account_environment_list(platform_revoke_environment.user_id)));
end $$;

-- the three lists gain the environment; their return types change, so each is dropped first
drop function if exists public.platform_access_codes();
create or replace function public.platform_access_codes()
returns table (id public.ulid, email text, code text, note text, issued_at timestamptz, expires_at timestamptz, claimed_at timestamptz, redeemed_at timestamptz, revoked_at timestamptz, redeemed_email text, plan text, environment text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_owner() then raise exception 'Only the platform owner can do that'; end if;
  return query select a.id, a.email, a.code, a.note, a.issued_at, a.expires_at, a.claimed_at, a.redeemed_at, a.revoked_at, u.email::text, a.plan, a.environment
    from public.access_codes a left join auth.users u on u.id = a.redeemed_by
    order by a.issued_at desc limit 500;
end $$;

-- a signed-in install has no code row of its own; its email and plan come from the account and the code it redeemed
drop function if exists public.platform_installs();
create or replace function public.platform_installs()
returns table (id uuid, code_id public.ulid, email text, plan text, machine_id text, edition text, app_version text, first_seen timestamptz, last_seen timestamptz, user_id uuid, environment text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_owner() then raise exception 'Only the platform owner can do that'; end if;
  return query
    select i.id, i.code_id, coalesce(i.email, c.email, u.email::text), coalesce(c.plan, (select a.plan from public.access_codes a where a.redeemed_by = i.user_id order by a.redeemed_at desc limit 1)),
      i.machine_id, i.edition, i.app_version, i.first_seen, i.last_seen, i.user_id, i.environment
    from public.beta_installs i
      left join public.access_codes c on c.id = i.code_id
      left join auth.users u on u.id = i.user_id
    order by i.last_seen desc;
end $$;

drop function if exists public.platform_access_requests();
create or replace function public.platform_access_requests()
returns table (id public.ulid, email text, name text, note text, source text, status text, created_at timestamptz, decided_at timestamptz, admin_note text, code_id public.ulid, code text, code_plan text, code_expires_at timestamptz, code_redeemed_at timestamptz, code_revoked_at timestamptz, has_account boolean, signed_in_at timestamptz, installed boolean, code_environment text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_owner() then raise exception 'Only the platform owner can do that'; end if;
  return query
    select r.id, r.email, r.name, r.note, r.source, r.status, r.created_at, r.decided_at, r.admin_note, r.code_id, c.code, c.plan, c.expires_at, c.redeemed_at, c.revoked_at,
      exists (select 1 from auth.users u where lower(u.email) = r.email),
      coalesce(r.signed_in_at, (select u.last_sign_in_at from auth.users u where lower(u.email) = r.email limit 1)),
      exists (select 1 from public.beta_installs i where i.code_id = r.code_id or (r.user_id is not null and i.user_id = r.user_id)),
      c.environment
    from public.access_requests r left join public.access_codes c on c.id = r.code_id
    order by (r.status = 'pending') desc, r.created_at desc;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- 7. Grants, in the pattern of 0018 and 0043: signed-out callers reach none of these; the app's two calls and the
-- admin app's calls are for authenticated; the helpers, the issuing function and the code list stay internal
-- ---------------------------------------------------------------------------------------------------------------
do $$ declare f text; begin
  foreach f in array array['account_access(text)', 'access_code_activate(text)', 'platform_invite_request(public.ulid, integer, text, text, text)',
                           'platform_set_code_environment(public.ulid, text)', 'platform_account_environments()', 'platform_grant_environment(uuid, text)',
                           'platform_revoke_environment(uuid, text)', 'platform_installs()', 'platform_access_requests()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
  foreach f in array array['access_environments_of(text)', 'account_grant_environments(uuid, text, public.ulid, uuid)', 'account_environment_list(uuid)',
                           'platform_issue_access_code(text, text, integer, text, text)', 'platform_access_codes()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
