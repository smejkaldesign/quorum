-- applied-when: select exists(select 1 from pg_constraint where conname = 'workspace_connectors_base_url_https')
-- NOT YET APPLIED to the hosted project.
-- A workspace connector's base URL must use https. The relay calls it from the cloud with the connector key in the
-- Authorization header, so a plain http:// address would send that key in clear text. The relay also refuses private
-- and internal addresses at call time (relay/lib/safeUrl.js); this check is the database half. The scheme is matched
-- without regard to letter case, the same way the app's check (app/ee/connectors.js) and the relay's URL parser read it.
--
-- The new check is added NOT VALID, so an existing http:// row (if any) does not block the migration; it applies to
-- every insert and update from now on. Postgres checks every new row version, so an existing http:// row cannot have
-- its label or roles changed until its base URL is changed to https:// as well. Admins can still delete it.
--
-- Before applying, look for such rows:
--   select id, workspace_id, label, base_url from public.workspace_connectors where base_url !~* '^https://';
-- When that returns none (now, or after the rows are fixed or removed), validate the check:
--   alter table public.workspace_connectors validate constraint workspace_connectors_base_url_https;
do $$
declare c text;
begin
  -- the original inline column check from 0006 (base_url ~ '^https?://') has a generated name, so find it by definition
  for c in
    select conname from pg_constraint
    where conrelid = 'public.workspace_connectors'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%^https?://%'
  loop
    execute format('alter table public.workspace_connectors drop constraint %I', c);
  end loop;
end $$;

alter table public.workspace_connectors
  add constraint workspace_connectors_base_url_https check (base_url is null or base_url ~* '^https://') not valid;
