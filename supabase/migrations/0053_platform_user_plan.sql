-- applied-when: select exists(select 1 from pg_proc where proname = 'platform_set_user_plan')
-- The platform owner moves a person between the free and the Cloud plan from the admin app's Users page.
--
-- A plan belongs to a workspace, so moving a person moves every workspace they own that is on the free or the Cloud
-- plan, and the access code they signed up with, so their installs and a workspace they create later follow. A
-- workspace on a paid (Stripe) or internal plan keeps it: billing owns a paid plan, and the answer counts it as kept.
--
-- Nothing is deleted. Moving to free pauses the workspace's knowledge base syncs (kb_sync_plan_changed, 0041), keeps
-- hosted knowledge bases read-only (kb_plan_active) and stops managed transcription; the app hides the Cloud pages.
-- Moving back to Cloud resumes what the plan paused. platform_users answers each person's plan for the list.
create or replace function public.platform_set_user_plan(user_id uuid, plan text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p text; moved int := 0; kept int := 0; code_id public.ulid; who text;
begin
  if not public.is_platform_owner() then raise exception 'Only the platform owner can do that'; end if;
  p := lower(trim(coalesce(platform_set_user_plan.plan, '')));
  if p not in ('free', 'cloud') then raise exception 'A person moves to the free or the cloud plan'; end if;
  select u.email::text into who from auth.users u where u.id = platform_set_user_plan.user_id;
  if who is null then raise exception 'That account no longer exists'; end if;
  select count(*) into kept from public.workspaces w join public.members m on m.workspace_id = w.id
    where m.user_id = platform_set_user_plan.user_id and m.role = 'owner' and m.deleted_at is null and w.deleted_at is null and w.plan not in ('free', 'cloud');
  perform set_config('quorum.billing_write', 'on', true);
  with up as (
    update public.workspaces w
      set plan = p, seats_included = case when p = 'cloud' then greatest(w.seats_included, 1) else w.seats_included end
      from public.members m
      where m.workspace_id = w.id and m.user_id = platform_set_user_plan.user_id and m.role = 'owner' and m.deleted_at is null
        and w.deleted_at is null and w.plan in ('free', 'cloud') and w.plan is distinct from p
      returning w.id)
  select count(*) into moved from up;
  perform set_config('quorum.billing_write', 'off', true);
  select a.id into code_id from public.access_codes a
    where a.redeemed_by = platform_set_user_plan.user_id and a.revoked_at is null order by a.redeemed_at desc limit 1;
  if code_id is not null then update public.access_codes a set plan = p where a.id = code_id; end if;
  insert into public.platform_audit (actor, action, target_workspace, detail)
    values (auth.uid(), 'set_user_plan', null, jsonb_build_object('email', who, 'plan', p, 'moved', moved, 'kept', kept, 'code', code_id is not null));
  return jsonb_build_object('plan', p, 'moved', moved, 'kept', kept, 'code', code_id is not null);
end $$;
revoke all on function public.platform_set_user_plan(uuid, text) from public, anon;
grant execute on function public.platform_set_user_plan(uuid, text) to authenticated;

-- platform_users with each person's plan: the best plan among the workspaces they own (paid, internal, cloud, free),
-- else the plan of their access code, else free
drop function if exists public.platform_users();
create function public.platform_users()
returns table (user_id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz, workspaces bigint, owner boolean, plan text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_owner() then raise exception 'Only the platform owner can do that'; end if;
  return query
    select u.id, u.email::text, u.created_at, u.last_sign_in_at,
      (select count(*) from public.members m where m.user_id = u.id and m.deleted_at is null),
      exists (select 1 from public.platform_owners o where o.user_id = u.id),
      coalesce(
        (select w.plan from public.workspaces w join public.members m on m.workspace_id = w.id
          where m.user_id = u.id and m.role = 'owner' and m.deleted_at is null and w.deleted_at is null
          order by array_position(array['paid', 'internal', 'cloud', 'free'], w.plan) limit 1),
        (select a.plan from public.access_codes a where a.redeemed_by = u.id and a.revoked_at is null order by a.redeemed_at desc limit 1),
        'free')
    from auth.users u
    order by u.created_at desc;
end $$;
revoke all on function public.platform_users() from public, anon;
grant execute on function public.platform_users() to authenticated;
