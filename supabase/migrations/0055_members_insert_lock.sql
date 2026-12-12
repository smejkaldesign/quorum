-- applied-when: select exists(select 1 from pg_trigger where tgname = 'members_identity_fixed')
-- NOT YET APPLIED to the hosted project.
-- Membership is created only through the flows that check consent: create_workspace (its add_workspace_owner trigger),
-- accept_invite and join_by_domain. All three are security definer functions, so they keep working after signed-in
-- callers lose direct INSERT on members. Before this, an owner could insert a members row for any user id through
-- PostgREST and skip the invite and its daily limit. Neither the app nor the relay inserts into members directly.
--
-- A membership row also keeps its person and workspace for life. Owners can still change a role or remove a member
-- (members_update, members_delete), and the definer flows still revive a removed row, but no update may move a row
-- to another user or another workspace.
drop policy if exists members_insert on public.members;
revoke insert on public.members from anon, authenticated;

create or replace function public.members_identity_fixed() returns trigger language plpgsql set search_path = public as $$
begin
  if new.user_id is distinct from old.user_id or new.workspace_id is distinct from old.workspace_id then
    raise exception 'A membership cannot move to another person or workspace' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.members_identity_fixed() from public, anon, authenticated;

drop trigger if exists members_identity_fixed on public.members;
create trigger members_identity_fixed before update of user_id, workspace_id on public.members
  for each row execute function public.members_identity_fixed();
