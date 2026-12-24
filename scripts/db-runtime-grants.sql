-- Local provisioning after migrations. Role creation and credentials are separate.
-- Execute as the table owner with psql -X -v ON_ERROR_STOP=1.
BEGIN;
DO $$
DECLARE
  runtime CONSTANT name := 'knjigovodstvo_app';
  t record;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = runtime AND rolcanlogin
      AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit)
  ) OR EXISTS (SELECT FROM pg_auth_members WHERE member = runtime::regrole)
    OR EXISTS (SELECT FROM pg_class WHERE relowner = runtime::regrole)
    OR has_database_privilege(runtime, current_database(), 'CREATE')
    OR has_schema_privilege(runtime, 'public', 'CREATE') THEN
    RAISE EXCEPTION 'Neispravna prava aplikacijske uloge.';
  END IF;
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), runtime);
  GRANT USAGE ON SCHEMA public TO knjigovodstvo_app;
  REVOKE ALL ON ALL TABLES IN SCHEMA public FROM knjigovodstvo_app;
  REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM knjigovodstvo_app;
  FOR t IN SELECT c.relname FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r','p')
      AND c.relname <> '_prisma_migrations' AND c.relowner = current_user::regrole
      AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.classid='pg_class'::regclass
        AND d.objid=c.oid AND d.deptype='e')
  LOOP
    EXECUTE format('GRANT SELECT, INSERT ON public.%I TO %I', t.relname, runtime);
    IF t.relname NOT IN ('audit_log', 'admin_obavjestenja') THEN
      EXECUTE format('GRANT UPDATE ON public.%I TO %I', t.relname, runtime);
    END IF;
    IF t.relname NOT IN ('korisnici', 'agencije', 'admin_obavjestenja') THEN
      EXECUTE format('GRANT DELETE ON public.%I TO %I', t.relname, runtime);
    END IF;
  END LOOP;
  GRANT UPDATE (status, pokusaji, naredni_pokusaj, poslato_at) ON public.admin_obavjestenja TO knjigovodstvo_app;
  GRANT UPDATE (agencija_id) ON public.audit_log TO knjigovodstvo_app;
  IF has_table_privilege(runtime, 'public._prisma_migrations', 'SELECT, INSERT, UPDATE, DELETE')
     OR has_table_privilege(runtime, 'public.korisnici', 'DELETE, TRUNCATE, TRIGGER')
     OR has_table_privilege(runtime, 'public.audit_log', 'UPDATE, TRUNCATE, TRIGGER') THEN
    RAISE EXCEPTION 'Preširoka prava aplikacijske uloge.';
  END IF;
END $$;
COMMIT;
