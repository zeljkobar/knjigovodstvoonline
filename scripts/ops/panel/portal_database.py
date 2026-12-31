"""PostgreSQL release path. No SQL, role, executable or connection from the HTTP request."""
import hashlib
import json
import re
import subprocess as sp
import tempfile
import uuid
from pathlib import Path

DB = "knjigovodstvoonline"
OWNER = DB + "_owner"
APP = DB + "_app"
IDENT = r'[a-z][a-z0-9_]{0,62}'
TYPES = r'(?:BOOLEAN|TEXT|INTEGER|BIGINT|DATE|UUID|JSONB|TIMESTAMP(?:\([0-6]\))?|VARCHAR\([1-9]\d{0,3}\)|DECIMAL\(\d{1,2},\s*\d{1,2}\))'
VALUE = r"(?:true|false|-?[0-9]{1,14}|'[a-zA-Z0-9_ .-]{0,100}')"
COLUMN = rf"{IDENT}\s+{TYPES}(?:\s+NOT NULL)?(?:\s+DEFAULT\s+{VALUE})?"
# Constraints must leave rows produced by the previous application valid.
CHECK = rf"{IDENT}\s+CHECK\s*\(\s*{IDENT}\s+(?:IN\s*\(\s*{VALUE}(?:\s*,\s*{VALUE})*\s*\)|IS NULL OR \({IDENT}='[A-Z_]+' AND NOT {IDENT}\))\s*\)"
RESERVED = {"korisnici", "agencije", "audit_log", "admin_obavjestenja", "drugi_faktori"}


class Blocked(Exception):
    pass


def require(ok):
    if not ok:
        raise Blocked("database release blocked")


def additions(text):
    # A small positive grammar. No arbitrary SQL, functions, expressions, psql
    # commands, comments inside statements or user-supplied transaction control.
    text = re.sub(r"(?m)^[ \t]*--[^\n]*", "", text).strip()
    stmts = [s.strip() for s in text.split(";")]
    require(stmts.pop() == "")
    if stmts and stmts[0].upper() == "BEGIN":
        require(stmts.pop().upper() == "COMMIT")
        stmts.pop(0)
    require(stmts)
    out = []
    for statement in stmts:
        match = re.fullmatch(rf"ALTER TABLE (?:public\.)?({IDENT})\s+(.+)", statement, re.S)
        require(match and match[1] not in RESERVED)
        parts = re.split(r",\s*(?=ADD )", match[2])
        columns = set()
        for item in parts:
            if re.fullmatch("ADD COLUMN " + COLUMN, item, re.ASCII):
                require(" NOT NULL" not in item or " DEFAULT " in item)
                columns.add(item.split()[2])
            else:
                require(re.fullmatch("ADD CONSTRAINT " + CHECK, item, re.ASCII))
                name = item.split("CHECK", 1)[1].lstrip(" (\n\t").split()[0]
                require(name in columns)
        out.append("ALTER TABLE public."+match[1]+" "+match[2]+";")
    return "\n".join(out)


# Installed with the service, independently of the signed release. Hash the
# original Git bytes (including comments and line endings) before any rewriting.
SEP = ("20261226093000_sep_ponavljanje",
       "b0d336fb969574702168023fd650e85e533c0adeff118f2dc2ecf4a2f9153763")
BRACKETS = ("20261227124000_payroll_brackets_and_surtax",
            "ad0a5f7a42204a4ae587d6fd11f8d57aa6543a2dd9a613fd8955c8f6ebf53ac8")
ACCOUNTS = ("20261227125500_payroll_missing_surtax_accounts",
            "e978c7e42e03e33648d3c73a535a5e74cd8f8832768275fed4df2b7938cf15c9")
SEARCH_INDEXES = ("20261231163000_pretraga_partneri_i_kartice",
                  "0d0cbd8283239af1e9f9d2f8eb3d57ee916e94e7b22abf542817047dd8d1a08c")


def payroll_guard(after):
    # Lock before checking the starting state, on both the restored copy and
    # the live transaction. These are ordinary, global reference tables.
    brackets = ('[[0,70000,0],[70000,1200000,0.09],[1200000,null,0.15]]' if after
                else '[[0,70000,0],[70000,null,0.09]]')
    # The four new municipalities may already have been configured manually.
    missing = ("count(p.id)=0 OR bool_or(nullif(btrim(p.prirez_ziro_racun),'') IS NULL)"
               if after else "count(p.id)=0 AND m.kod NOT IN ('655','647','337','345')")
    lock = "" if after else ("LOCK TABLE public.plate_porez_razredi, public.plate_prirez_stope "
                             "IN SHARE ROW EXCLUSIVE MODE;")
    return f"""
        {lock}
        DO $guard$ BEGIN
          IF (SELECT count(*) FROM pg_class c
              WHERE c.oid IN ('public.plate_porez_razredi'::regclass,'public.plate_prirez_stope'::regclass)
              AND relkind='r' AND relowner='{OWNER}'::regrole AND NOT relrowsecurity AND NOT relhasrules
              AND NOT EXISTS (SELECT FROM pg_inherits WHERE inhparent=c.oid OR inhrelid=c.oid)
              AND NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid=c.oid AND NOT tgisinternal)) <> 2
          THEN RAISE EXCEPTION 'unexpected payroll tables'; END IF;
          IF (SELECT jsonb_agg(jsonb_build_array(bruto_od,bruto_do,stopa) ORDER BY bruto_od)
              FROM public.plate_porez_razredi WHERE sifra='REGULAR_SALARY' AND aktivan
                AND valid_from <= DATE '2027-01-01' AND (valid_to IS NULL OR valid_to >= DATE '2027-01-01'))
                IS DISTINCT FROM '{brackets}'::jsonb
          OR EXISTS (SELECT FROM public.plate_porez_razredi WHERE sifra='REGULAR_SALARY' AND aktivan
              AND valid_from=DATE '2027-01-01' AND valid_to IS NOT NULL)
          THEN RAISE EXCEPTION 'unexpected salary brackets'; END IF;
          IF EXISTS (
            SELECT FROM (VALUES ('310','CETINJE'),('418','ŠAVNIK'),('426','PLUŽINE'),
              ('515','ŽABLJAK'),('612','PLAV'),('620','ROŽAJE'),('639','ANDRIJEVICA'),
              ('710','MOJKOVAC'),('728','KOLAŠIN'),('914','TIVAT'),('922','KOTOR'),
              ('655','GUSINJE'),('647','PETNJICA'),('337','TUZI'),('345','ZETA')) AS m(kod,naziv)
            LEFT JOIN public.plate_prirez_stope p ON (p.djp_sifra=m.kod OR upper(p.opstina)=m.naziv)
              AND p.aktivan AND (p.valid_to IS NULL OR p.valid_to >= DATE '2026-01-01')
              AND p.valid_from <= DATE '2027-01-01'
            GROUP BY m.kod,m.naziv
            HAVING count(p.id)>1 OR bool_or(p.id IS NOT NULL AND
              (p.djp_sifra IS DISTINCT FROM m.kod OR upper(p.opstina) IS DISTINCT FROM m.naziv))
              OR ({missing})
          ) THEN RAISE EXCEPTION 'unexpected surtax records'; END IF;
        END $guard$;"""


def statements(expected, changes):
    require(len(changes) < len(expected))
    require(all(re.fullmatch(r"[0-9]{14}_[a-z0-9_]{1,140}", n) and
                re.fullmatch("[a-f0-9]{64}", h) for n, h in expected))
    if not changes:
        return []
    pending = [(name, hashlib.sha256(raw).hexdigest()) for name, raw in changes]
    require(pending == expected[-len(changes):])
    if any(n in (BRACKETS[0], ACCOUNTS[0]) for n, _ in pending):
        # No partial rollout, reordering or extra changes in this release.
        require(expected[-3:] == [SEP, BRACKETS, ACCOUNTS])
        require(pending in ([BRACKETS, ACCOUNTS], [SEP, BRACKETS, ACCOUNTS]))
    result = []
    for (name, checksum), (_, raw) in zip(pending, changes):
        text = raw.decode("utf-8")
        if name == SEARCH_INDEXES[0]:
            # Only the reviewed, schema-qualified indexes. The signed history,
            # owner role, rehearsal, transaction and timeouts still apply.
            require((name, checksum) == SEARCH_INDEXES)
        elif (name, checksum) in (BRACKETS, ACCOUNTS):
            # Only these two byte-identical files reach this branch. Keep
            # search_path restricted and let apply() own the sole transaction.
            text = re.sub(r"\bplate_(porez_razredi|prirez_stope)\b", r"public.\g<0>", text)
            if name == BRACKETS[0]:
                text = payroll_guard(False) + "\n" + text.split("BEGIN;", 1)[1].rsplit("COMMIT;", 1)[0]
            else:
                text += payroll_guard(True)
        else:
            text = additions(text)
        result.append((name, checksum, text))
    return result


def plan(history, sql):
    expected = [(name, hashlib.sha256(raw).hexdigest()) for name, raw in sorted(sql.items())]
    require(history and len(history) <= len(expected) and history == expected[:len(history)])
    changes = [(name, sql[name]) for name, _ in expected[len(history):]]
    statements(expected, changes)
    return expected, changes


class Database:
    def __init__(self):
        self.bin = Path("/usr/lib/postgresql/16/bin")
        self.options = dict(user="postgres", group="postgres", extra_groups=[], cwd="/",
                            env={"LANG":"C.UTF-8", "HOME":"/var/lib/postgresql", "PGHOST":"/var/run/postgresql",
                                 "PGPORT":"5432", "PGCONNECT_TIMEOUT":"8", "PGAPPNAME":"summa-approved-release"})

    def run(self, exe, *args, stdin=sp.DEVNULL, stdout=sp.PIPE, timeout=120):
        result = sp.run([str(self.bin/exe), *args], stdin=stdin, stdout=stdout, stderr=sp.PIPE,
                        timeout=timeout, **self.options)
        require(result.returncode == 0)
        return result.stdout

    def query(self, db, sql):
        require(len(sql.encode()) < 120000)
        return self.run("psql", "-XqAtw", "-v", "ON_ERROR_STOP=1", "-d", db, "-c", sql).decode().strip()

    def history(self, db):
        raw = self.query(db, """SELECT json_agg(json_build_array(migration_name,checksum,
           finished_at IS NOT NULL AND rolled_back_at IS NULL) ORDER BY migration_name COLLATE "C")
           FROM public._prisma_migrations""")
        rows = json.loads(raw)
        require(rows and all(ok for _, _, ok in rows))
        return [(name, checksum) for name, checksum, _ in rows]

    def roles(self, db):
        ok = self.query(db, f"""SELECT
          (SELECT count(*)=2 AND bool_and(NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
            AND rolcanlogin=(rolname='{APP}')) FROM pg_roles WHERE rolname IN ('{APP}','{OWNER}'))
          AND NOT EXISTS(SELECT FROM pg_auth_members WHERE member IN ('{APP}'::regrole,'{OWNER}'::regrole))
          AND NOT has_database_privilege('{APP}',current_database(),'CREATE')
          AND NOT has_schema_privilege('{APP}','public','CREATE')
          AND NOT has_table_privilege('{APP}','public._prisma_migrations','INSERT,UPDATE,DELETE,TRUNCATE')
          AND NOT has_table_privilege('{APP}','public.korisnici','DELETE,TRUNCATE')
          AND NOT has_table_privilege('{APP}','public.audit_log','UPDATE,TRUNCATE')
          AND NOT EXISTS (SELECT FROM pg_class WHERE relnamespace='public'::regnamespace
             AND relkind IN ('r','p') AND relowner<>'{OWNER}'::regrole)
          AND has_table_privilege('{APP}','public.sep_automatika_obrade','SELECT')
          AND has_table_privilege('{APP}','public.sep_automatika_obrade','UPDATE')""")
        require(ok == "t")

    def apply(self, db, expected, changes):
        require(changes)
        steps = statements(expected, changes)
        self.roles(db)
        before = expected[:-len(changes)]
        require(self.history(db) == before)
        # One server-side transaction, including the history. No client meta-commands.
        summary = ",".join(n+":"+h for n,h in before)
        parts = [f"""BEGIN;
          SET LOCAL ROLE {OWNER};
          SET LOCAL search_path=pg_catalog;
          SET LOCAL lock_timeout='5s';
          SET LOCAL statement_timeout='60s';
          SELECT pg_advisory_xact_lock(72707369);
          LOCK TABLE public._prisma_migrations IN EXCLUSIVE MODE;
          DO $$ BEGIN IF (SELECT string_agg(migration_name||':'||checksum,',' ORDER BY migration_name COLLATE "C")
              FROM public._prisma_migrations) IS DISTINCT FROM '{summary}'
              OR EXISTS (SELECT FROM public._prisma_migrations WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL)
              THEN RAISE EXCEPTION 'history changed'; END IF; END $$;"""]
        for name, checksum, sql in steps:
            parts.extend([sql, f"""INSERT INTO public._prisma_migrations
                (id,checksum,migration_name,started_at,finished_at,applied_steps_count)
                VALUES ('{uuid.uuid4()}','{checksum}','{name}',transaction_timestamp(),clock_timestamp(),1);"""])
        self.query(db, "\n".join(parts + ["COMMIT;"]))
        require(self.history(db) == expected)
        self.roles(db)

    def rehearse(self, expected, changes):
        # A separate private dump, taken after the off-site backup succeeds.
        # A random, non-public database is never a URL used by the application.
        scratch = "summa_trial_" + uuid.uuid4().hex
        self.roles(DB)
        with tempfile.TemporaryFile() as dump:
            self.run("pg_dump", "-w", "-Fc", "--no-tablespaces", "--lock-wait-timeout=5s",
                     "-d", DB, stdout=dump, timeout=600)
            require(dump.tell() > 1024)
            dump.seek(0)
            self.query("postgres", f"CREATE DATABASE {scratch} OWNER {OWNER} TEMPLATE template0 ALLOW_CONNECTIONS false")
            try:
                self.query("postgres", f"REVOKE ALL ON DATABASE {scratch} FROM PUBLIC, {APP}; ALTER DATABASE {scratch} ALLOW_CONNECTIONS true")
                require(self.query("postgres", f"SELECT has_database_privilege('{APP}','{scratch}','CONNECT')") == "f")
                self.run("pg_restore","-w","--exit-on-error","--single-transaction","--no-owner","--no-tablespaces",
                         "--role="+OWNER, "-d", scratch, stdin=dump, timeout=600)
                self.apply(scratch, expected, changes)
            finally:
                self.query("postgres", f"DROP DATABASE {scratch} WITH (FORCE)")
