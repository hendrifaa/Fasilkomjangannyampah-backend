-- 20261217090000_create_supabase_roles.sql
-- Supabase-managed databases already contain anon / authenticated / service_role.
-- The guard below makes the migration self-sufficient for a plain PostgreSQL
-- instance (local test harness) without ever touching existing roles.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'create role anon nologin noinherit nosuperuser nocreatedb nocreaterole';
  end if;

  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'create role authenticated nologin noinherit nosuperuser nocreatedb nocreaterole';
  end if;

  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'create role service_role nologin noinherit nosuperuser nocreatedb nocreaterole';
  end if;
end
$$;
