import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";

// Read metadata only. Run with the same DATABASE_URL as the application.
const url = new URL(process.env.DATABASE_URL);
if (!["127.0.0.1", "localhost"].includes(url.hostname)) throw Error("Provjera je samo za lokalnu bazu.");
const db = new PrismaClient();
try {
  const [role] = await db.$queryRaw`
    SELECT current_user = 'knjigovodstvo_app' AS runtime,
      rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit AS elevated,
      EXISTS (SELECT FROM pg_auth_members WHERE member=r.oid) AS memberships,
      EXISTS (SELECT FROM pg_database WHERE datdba=r.oid) AS owns_database,
      EXISTS (SELECT FROM pg_class WHERE relowner=r.oid) AS owns_objects,
      has_database_privilege(current_database(), 'CREATE') AS db_create,
      has_schema_privilege('public', 'CREATE') AS schema_create,
      has_table_privilege('public._prisma_migrations', 'SELECT,INSERT,UPDATE,DELETE') AS migrations,
      has_table_privilege('public.korisnici','DELETE') AS delete_user,
      has_table_privilege('public.admin_obavjestenja','DELETE,UPDATE') AS rewrite_alerts,
      has_column_privilege('public.admin_obavjestenja','primalac_hash','UPDATE') AS redirect_alerts,
      has_table_privilege('public.audit_log','UPDATE') AS rewrite_audit,
      EXISTS (SELECT FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('r','p')
        AND has_table_privilege(oid,'TRUNCATE,TRIGGER,REFERENCES')) AS dangerous
    FROM pg_roles r WHERE rolname=current_user`;
  assert.equal(role.runtime, true);
  for (const [name, value] of Object.entries(role)) if (name !== "runtime") assert.equal(value, false, name);
  const missing = await db.$queryRaw`
    SELECT relname FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('r','p')
    AND relname <> '_prisma_migrations' AND (NOT has_table_privilege(oid, 'SELECT')
      OR NOT has_table_privilege(oid, 'INSERT'))`;
  assert.deepEqual(missing, []);
  console.log("Aplikacijska uloga ima poslovni pristup bez vlasništva, administracije i migracija.");
} finally {
  await db.$disconnect();
}
