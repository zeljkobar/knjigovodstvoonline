"""Isolated PostgreSQL cluster and ephemeral signing keys. Never use application URLs."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess as sp
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'scripts/ops/panel'))
from portal_approval import SCHEMA, NAMESPACE, verify, message, blob, base64, tag, fetch_approval, git
from portal_database import additions, Database, DB, OWNER, APP, Blocked, plan, statements

SEP = '20261226093000_sep_ponavljanje'
SQL = (ROOT/'prisma/migrations'/SEP/'migration.sql').read_bytes()
INDEXES = '20261231163000_pretraga_partneri_i_kartice'
INDEX_SQL = (ROOT/'prisma/migrations'/INDEXES/'migration.sql').read_bytes()
START = '20261223210000_izolacija_firmi'
OLD = b'SELECT 1;'
TAX = '20261227124000_payroll_brackets_and_surtax'
SURTAX = '20261227125500_payroll_missing_surtax_accounts'
PAYROLL = {name: (ROOT/'prisma/migrations'/name/'migration.sql').read_bytes() for name in (TAX, SURTAX)}


class Approval(unittest.TestCase):
    def test_authorization(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp)
            key, signers = p/'test', p/'allowed'
            sp.run(['ssh-keygen','-q','-t','ed25519','-N','','-f',str(key)],check=True)
            signers.write_text('owner '+(p/'test.pub').read_text())
            git(p,'init','-q')
            git(p,'config','user.email','example@example.invalid')
            git(p,'config','user.name','Test')
            git(p,'config','commit.gpgSign','false')
            files = {SCHEMA:b'model', 'prisma/migrations/'+START+'/migration.sql':OLD}
            baseline = {k:blob(v) for k,v in files.items()}
            files['prisma/migrations/'+SEP+'/migration.sql'] = SQL
            for name, raw in PAYROLL.items():
                files['prisma/migrations/'+name+'/migration.sql'] = raw
            tree = {k:blob(v) for k,v in files.items()}
            for k,v in files.items():
                (p/k).parent.mkdir(parents=True,exist_ok=True)
                (p/k).write_bytes(v)
            git(p,'add','.')
            git(p,'commit','-qm','test')
            rev = git(p,'rev-parse','HEAD').decode().strip()
            data = dict(revision=rev,files=tree,sql={k:base64.b64encode(v).decode() for k,v in files.items() if k.endswith('.sql')})
            with self.assertRaises(KeyError):
                verify(data,rev,baseline,signers)
            sig = sp.run(['ssh-keygen','-Y','sign','-n',NAMESPACE,'-f',str(key)],input=message(data),check=True,capture_output=True).stdout
            data['signature'] = sig.decode()
            authorized = verify(data,rev,baseline,signers)
            self.assertEqual(authorized[SEP], SQL)
            _, steps = plan([(START, hashlib.sha256(OLD).hexdigest())], authorized)
            self.assertEqual([name for name, _ in steps], [SEP, TAX, SURTAX])
            git(p,'tag','--no-sign','-a',tag(rev),rev,'--cleanup=verbatim','-F','-',data=sig)
            clone = p/'remote'
            git(p,'init','--bare',str(clone))
            git(clone,'fetch','--no-tags',str(p),rev)
            from unittest.mock import patch
            with patch('portal_approval.verify',side_effect=lambda a,b,c:verify(a,b,c,signers)):
                self.assertEqual(fetch_approval(clone,rev,str(p),tree,baseline),data)
            with self.assertRaises(ValueError):
                verify(data,'a'*40,baseline,signers)
            with self.assertRaises(ValueError):
                verify(data,rev,{**baseline,'prisma/migrations/'+START+'/migration.sql':'0'*40},signers)
            with self.assertRaises(sp.CalledProcessError):
                verify({**data,'files':{**tree,SCHEMA:'b'*40}},rev,baseline,signers)
            data['sql']['prisma/migrations/'+SEP+'/migration.sql'] = 'AAAA'
            with self.assertRaises(ValueError):
                verify(data,rev,baseline,signers)

    def test_payroll_policy(self):
        old = [(SEP, hashlib.sha256(SQL).hexdigest())]
        files = {SEP: SQL, **PAYROLL}
        expected, steps = plan(old, files)
        self.assertEqual([n for n, _ in steps], [TAX, SURTAX])
        self.assertEqual(plan(expected, files)[1], [])
        for name in PAYROLL:
            with self.subTest(name=name):
                with self.assertRaises(Blocked):
                    additions(files[name].decode())
                with self.assertRaises(Blocked):
                    plan(old, {**files, name: files[name]+b'\n'})
                with self.assertRaises(Blocked):
                    plan(old, {**files, name: b'ALTER TABLE a ADD COLUMN b TEXT;'})
                with self.assertRaises(Blocked):
                    plan(old, {k:v for k,v in files.items() if k!=name})
                with self.assertRaises(Blocked):
                    plan(old, {**files, '20261227130000_copy': files[name]})
        with self.assertRaises(Blocked):
            plan(old, {**files, '20261227130000_extra': b'ALTER TABLE a ADD COLUMN b TEXT;'})
        with self.assertRaises(Blocked):
            plan(expected[:-1], files)
        with self.assertRaises(Blocked):
            statements(expected, list(reversed(steps)))
        with self.assertRaises(Blocked):
            statements(expected, [steps[0], (SURTAX, PAYROLL[SURTAX]+b'\nSELECT 1;')])

    def test_index_policy(self):
        history = [(START, hashlib.sha256(OLD).hexdigest())]
        plan(history, {START: OLD, INDEXES: INDEX_SQL})
        with self.assertRaises(Blocked):
            plan(history, {START: OLD, INDEXES: INDEX_SQL.replace(b'(konto_id)', b'(opis)')})
        with self.assertRaises(Blocked):
            plan(history, {START: OLD, INDEXES + '_other': INDEX_SQL})

    def test_incompatible(self):
        for sql in ['DROP TABLE x;', 'ALTER TABLE x DROP COLUMN a;', 'ALTER TABLE x ADD COLUMN a TEXT NOT NULL;',
                    'ALTER TABLE x ADD COLUMN y TEXT; COMMIT; DELETE FROM z;', 'ALTER TABLE korisnici ADD COLUMN z TEXT;',
                    'ALTER TABLE x ADD COLUMN a TEXT DEFAULT now();','ALTER TABLE x ADD COLUMN a TEXT; \\i test',
                    'ALTER TABLE x ADD COLUMN a TEXT, ADD CONSTRAINT key CHECK (b IN (1));']:
            with self.subTest(sql=sql), self.assertRaises(Blocked):
                additions(sql)
        with self.assertRaises(Blocked):
            plan([(START,'a'*64)],{START:OLD,SEP:SQL})


class Chart2027Policy(unittest.TestCase):
    """Exercise the reviewed release against its actual pre-release history."""
    @classmethod
    def setUpClass(cls):
        cls.files = {p.parent.name: p.read_bytes()
                     for p in sorted((ROOT/'prisma/migrations').glob('*/migration.sql'))
                     if p.parent.name <= '20270102070000_kuf_gotovina_blg'}
        cls.expected = [(name, hashlib.sha256(raw).hexdigest()) for name, raw in cls.files.items()]
        cls.history = cls.expected[:171]
        cls.package = list(cls.files.items())[171:]

    def test_complete_package_and_retry(self):
        self.assertEqual(self.history[-1][0], '20261231212000_kif_journal_line_link')
        self.assertEqual(self.package[0][0], '20270101020000_nasljedjivanje_kontnog_plana')
        self.assertEqual(self.package[-1][0], '20270102070000_kuf_gotovina_blg')
        self.assertEqual(len(self.package), 22)
        expected, changes = plan(self.history, self.files)
        self.assertEqual(expected, self.expected)
        self.assertEqual(changes, self.package)
        steps = statements(expected, changes)
        self.assertEqual([(name, checksum) for name, checksum, _ in steps], expected[171:])
        for name, _, text in steps:
            with self.subTest(name=name):
                self.assertTrue(text.strip())
                # The release service owns the single transaction for SQL and history.
                self.assertNotRegex(text, r'(?im)^\s*(?:BEGIN|COMMIT|ROLLBACK|START TRANSACTION)\s*;')
        self.assertEqual(plan(expected, self.files), (expected, []))

    def test_each_file_is_required_and_pinned(self):
        for i, (name, raw) in enumerate(self.package):
            with self.subTest(name=name):
                # Check even when plan() computes a fresh checksum from the edited bytes.
                for edited in (raw + b'\n', b'ALTER TABLE nalozi ADD COLUMN extra TEXT;'):
                    with self.assertRaises(Blocked):
                        plan(self.history, {**self.files, name: edited})
                with self.assertRaises(Blocked):
                    plan(self.history, {k:v for k,v in self.files.items() if k != name})
                # A change after the rehearsal must be rejected again at apply time.
                modified = self.package.copy()
                modified[i] = (name, raw + b'\nSELECT 1;')
                with self.assertRaises(Blocked):
                    statements(self.expected, modified)

    def test_no_partial_history_or_extra_steps(self):
        with self.assertRaises(Blocked):
            plan(self.history[:-1], self.files)
        with self.assertRaises(Blocked):
            plan(self.history[:-1], {k:v for k,v in self.files.items() if k != self.history[-1][0]})
        with self.assertRaises(Blocked):
            plan(self.history[1:], {k:v for k,v in self.files.items() if k != self.history[0][0]})
        with self.assertRaises(Blocked):
            plan([(self.history[0][0], '0'*64)] + self.history[1:], self.files)
        for i in range(1, len(self.package)):
            with self.subTest(applied=i), self.assertRaises(Blocked):
                plan(self.expected[:171+i], self.files)
        for extra in ('20270101010000_before', '20270101130000_between', '20270102080000_after'):
            with self.subTest(extra=extra), self.assertRaises(Blocked):
                plan(self.history, {**self.files, extra: b'ALTER TABLE nalozi ADD COLUMN extra TEXT;'})

    def test_exact_names_and_order(self):
        files = self.files.copy()
        name = self.package[-1][0]
        files[name + '_copy'] = files.pop(name)
        with self.assertRaises(Blocked):
            plan(self.history, files)
        reordered = list(reversed(self.package))
        with self.assertRaises(Blocked):
            statements(self.expected, reordered)
        # Even matching pairs of filenames and hashes cannot be applied out of sequence.
        with self.assertRaises(Blocked):
            statements(self.history + list(reversed(self.expected[171:])), reordered)


@unittest.skipUnless(os.getenv('SUMMA_TEST_PG')=='1','Dedicated initdb cluster required')
class TestDatabase(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(dir='/tmp')
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name).resolve()
        self.db = db = Database()
        db.bin = Path(shutil.which('initdb')).parent
        db.options = dict(cwd=root,env={'PATH':os.environ['PATH'],'PGHOST':str(root),'PGPORT':'55492','PGUSER':'postgres','LANG':'C'})
        db.run('initdb','-U','postgres','-D','data','--no-locale','-E','UTF8','-A','trust')
        db.run('pg_ctl','-D','data','-l','log','-o',f"-h '' -k {root} -p 55492",'-w','start')
        self.addCleanup(db.run,'pg_ctl','-D','data','-m','immediate','-w','stop')
        db.query('postgres',f'CREATE ROLE {OWNER} NOLOGIN; CREATE ROLE {APP} LOGIN NOINHERIT;')
        db.query('postgres',f'CREATE DATABASE {DB} OWNER {OWNER}')

    def test_trial(self):
        db = self.db
        db.query(DB,f"""SET ROLE {OWNER};
        CREATE EXTENSION pg_trgm;
        CREATE TABLE _prisma_migrations(id text PRIMARY KEY, migration_name text, checksum text,
          started_at timestamptz, finished_at timestamptz, rolled_back_at timestamptz, applied_steps_count int);
        INSERT INTO _prisma_migrations VALUES ('1','{START}','{hashlib.sha256(OLD).hexdigest()}',now(),now(),null,1);
        CREATE TABLE korisnici(id int); CREATE TABLE audit_log(id int);
        CREATE TABLE sep_automatika_podesavanja(id int);
        CREATE TABLE sep_automatika_obrade(id int,status text);
        GRANT SELECT,UPDATE ON sep_automatika_obrade TO {APP};
        INSERT INTO sep_automatika_obrade VALUES(1,'DONE');""")
        first = db.history(DB)
        change = {START:OLD,SEP:SQL}
        expected, steps = plan(first,change)
        bad = plan(first,{**change,'20261227000000_bad':b'ALTER TABLE missing_table ADD COLUMN newcol TEXT;'})
        with self.assertRaises(Blocked):
            db.rehearse(*bad)
        self.assertEqual(first,db.history(DB))
        self.assertEqual(db.query('postgres',"SELECT count(*) FROM pg_database WHERE datname LIKE 'summa_trial_%'"),'0')
        db.rehearse(expected,steps)
        self.assertEqual(first,db.history(DB))
        with self.assertRaises(Blocked):
            db.apply(DB,*bad)
        self.assertEqual(first,db.history(DB))
        db.apply(DB,expected,steps)
        self.assertEqual(db.query(DB,'SELECT id,status,rucno FROM sep_automatika_obrade'),'1|DONE|f')
        self.assertEqual(plan(db.history(DB),change)[1],[])
        with self.assertRaises(Blocked):
            db.apply(DB,expected,steps)

        db.query(DB, f"""SET ROLE {OWNER};
            CREATE TABLE komitenti(pib text);
            CREATE TABLE stavke_naloga(konto_id uuid, komitent_id uuid);""")
        history = db.history(DB)
        indexes = plan(history, {**change, INDEXES: INDEX_SQL})
        db.rehearse(*indexes)
        self.assertEqual(history, db.history(DB))
        db.apply(DB, *indexes)
        self.assertEqual(db.query(DB, """SELECT count(*) FROM pg_indexes WHERE schemaname='public'
            AND tablename IN ('komitenti','stavke_naloga')"""), '3')

    def test_payroll(self):
        self.check_payroll(SEP)

    def test_payroll_including_pending_sep(self):
        self.check_payroll(START)

    def seed_release(self, baseline, last):
        # Build the real pre-release schema and reference data in the disposable
        # cluster. No application connection string or production dump is used.
        db = self.db
        files = {f.parent.name:f.read_bytes() for f in sorted((ROOT/'prisma/migrations').glob('*/migration.sql'))
                 if f.parent.name <= last}
        db.query(DB, f"""SET ROLE {OWNER};
            CREATE TABLE _prisma_migrations(id text PRIMARY KEY, migration_name text, checksum text,
              started_at timestamptz, finished_at timestamptz, rolled_back_at timestamptz, applied_steps_count int)""")
        with tempfile.TemporaryFile() as seed:
            seed.write(f'SET client_min_messages=warning; SET ROLE {OWNER};\n'.encode())
            for name, raw in files.items():
                if name <= baseline:
                    seed.write(raw+b'\n')
                    seed.write(f"""INSERT INTO _prisma_migrations(id,migration_name,checksum,finished_at)
                        VALUES ('{name}','{name}','{hashlib.sha256(raw).hexdigest()}',now());\n""".encode())
            seed.seek(0)
            sp.run([str(db.bin/'psql'),'-Xqw','-v','ON_ERROR_STOP=1','-d',DB],
                   stdin=seed,stdout=sp.DEVNULL,check=True,**db.options)
        db.query(DB, f'SET ROLE {OWNER}; GRANT SELECT,UPDATE ON sep_automatika_obrade TO {APP}')
        return files

    def test_chart2027(self):
        db = self.db
        last = '20270102070000_kuf_gotovina_blg'
        files = self.seed_release('20261231212000_kif_journal_line_link', last)
        before = db.history(DB)
        self.assertEqual(len(before), 171)
        expected, steps = plan(before, files)
        self.assertEqual(len(steps), 22)
        db.query(DB, f"""SET ROLE {OWNER};
            UPDATE konta SET naziv='Local cash account' WHERE sifra='2430'""")
        original = db.query(DB, "SELECT id,naziv FROM konta WHERE sifra='2430'")
        self.assertTrue(original.endswith('|Local cash account'))

        def unchanged():
            self.assertEqual(db.history(DB), before)
            self.assertEqual(db.query(DB, "SELECT id,naziv FROM konta WHERE sifra='2430'"), original)
            self.assertEqual(db.query(DB, """SELECT to_regclass('public.kontni_planovi') IS NULL
                AND to_regclass('public.putne_isplate') IS NULL AND NOT EXISTS
                (SELECT FROM pg_attribute WHERE attrelid='public.konta'::regclass AND attname='plan_id')"""), 't')

        db.rehearse(expected, steps)
        unchanged()
        self.assertEqual(db.query('postgres',"SELECT count(*) FROM pg_database WHERE datname LIKE 'summa_trial_%'"),'0')

        # The very last history insert fails after executing all migration SQL.
        db.query(DB, f"""ALTER TABLE _prisma_migrations ADD CONSTRAINT simulate_failure
            CHECK (migration_name <> '{last}')""")
        with self.assertRaises(Blocked):
            db.apply(DB, expected, steps)
        unchanged()
        db.query(DB, 'ALTER TABLE _prisma_migrations DROP CONSTRAINT simulate_failure')
        db.apply(DB, expected, steps)
        self.assertEqual(db.history(DB), expected)
        self.assertEqual(plan(expected, files)[1], [])
        self.assertEqual(db.query(DB, "SELECT id,naziv FROM konta WHERE plan_id=1 AND sifra='2430'"), original)
        self.assertEqual(db.query(DB, "SELECT id,naziv FROM kontni_planovi ORDER BY id"), '1|CG 2026\n2|CG 2027')
        self.assertEqual(db.query(DB, f"""SET ROLE {APP};
            SELECT kljuc,vrijednost FROM seme_knjizenja WHERE plan_id=2
              AND agencija_id IS NULL AND firma_id IS NULL"""), 'KUF.GOTOVINA.kind|CASH_REGISTER')
        for table in ('kontni_planovi', 'preslikavanja_konta', 'uporedne_raspodjele', 'seme_knjizenja',
                      'kif_manjkovi', 'kif_otpisi', 'os_isknjizenja', 'putne_isplate'):
            with self.subTest(table=table):
                self.assertEqual(db.query(DB, f"""SELECT
                    has_table_privilege('{APP}', 'public.{table}', 'SELECT')
                    AND has_table_privilege('{APP}', 'public.{table}', 'INSERT')
                    AND has_table_privilege('{APP}', 'public.{table}', 'UPDATE')
                    AND has_table_privilege('{APP}', 'public.{table}', 'DELETE')
                    AND NOT has_table_privilege('{APP}', 'public.{table}', 'TRUNCATE,TRIGGER,REFERENCES')"""), 't')
        self.assertEqual(db.query(DB, f"""SELECT has_sequence_privilege('{APP}', seq, 'USAGE')
            AND NOT has_sequence_privilege('{APP}', seq, 'UPDATE')
            FROM (SELECT pg_get_serial_sequence('public.kontni_planovi','id') AS seq) s"""), 't')

    def check_payroll(self, baseline):
        db = self.db
        files = self.seed_release(baseline, SURTAX)
        db.query(DB, f"""SET ROLE {OWNER};
            UPDATE plate_prirez_stope SET prirez_ziro_racun='custom' WHERE djp_sifra='418'""")
        first = db.history(DB)
        expected, steps = plan(first, files)

        def records(database):
            return db.query(database, """SELECT to_jsonb(p)-'id'-'created_at'-'updated_at'
                FROM plate_porez_razredi p ORDER BY sifra,valid_from,bruto_od;
                SELECT to_jsonb(p)-'id'-'created_at'-'updated_at'
                FROM plate_prirez_stope p ORDER BY opstina,valid_from""")

        before = records(DB)
        db.query('postgres',f'CREATE DATABASE reference_copy TEMPLATE {DB}')
        for name, raw in files.items():
            if name > baseline:
                db.query('reference_copy', raw.decode())
        reference = records('reference_copy')
        self.assertNotEqual(reference, before)

        db.query(DB, "UPDATE plate_porez_razredi SET stopa=0.08 WHERE bruto_od=70000 AND valid_from='2027-01-01'")
        with self.assertRaises(Blocked):
            db.rehearse(expected, steps)
        db.query(DB, "UPDATE plate_porez_razredi SET stopa=0.09 WHERE bruto_od=70000 AND valid_from='2027-01-01'")
        db.rehearse(expected, steps)
        self.assertEqual(db.history(DB), first)
        self.assertEqual(records(DB), before)
        self.assertEqual(db.query('postgres',"SELECT count(*) FROM pg_database WHERE datname LIKE 'summa_trial_%'"),'0')

        # Simulate drift after rehearsal and a failure of the second migration.
        db.query(DB, "UPDATE plate_prirez_stope SET opstina='OTHER' WHERE djp_sifra='310'")
        with self.assertRaises(Blocked):
            db.apply(DB, expected, steps)
        db.query(DB, """UPDATE plate_prirez_stope SET opstina='CETINJE' WHERE djp_sifra='310';
            ALTER TABLE plate_prirez_stope ADD CONSTRAINT simulate_failure
            CHECK (djp_sifra<>'310' OR prirez_ziro_racun IS NULL)""")
        with self.assertRaises(Blocked):
            db.apply(DB, expected, steps)
        self.assertEqual(db.history(DB), first)
        self.assertEqual(records(DB), before)
        db.query(DB, 'ALTER TABLE plate_prirez_stope DROP CONSTRAINT simulate_failure')
        # An inactive bracket could suppress the INSERT without a SQL error.
        # Postconditions must reject that partial result and undo the transaction.
        db.query(DB, """INSERT INTO plate_porez_razredi
            (sifra,naziv,bruto_od,stopa,valid_from,aktivan,updated_at)
            VALUES ('REGULAR_SALARY','inactive',1200000,0.15,'2027-01-01',false,now())""")
        with self.assertRaises(Blocked):
            db.apply(DB, expected, steps)
        self.assertEqual(db.history(DB), first)
        db.query(DB, "DELETE FROM plate_porez_razredi WHERE naziv='inactive'")
        self.assertEqual(records(DB), before)
        db.apply(DB, expected, steps)
        self.assertEqual(records(DB), reference)
        self.assertEqual(db.query(DB, "SELECT count(rucno) FROM sep_automatika_obrade"), '0')
        self.assertEqual(db.query(DB,"SELECT prirez_ziro_racun FROM plate_prirez_stope WHERE djp_sifra='418'"),'custom')
        self.assertEqual(db.history(DB), expected)
        self.assertEqual(plan(expected, files)[1], [])


class Pipeline(unittest.TestCase):
    def test_probe_never_publishes(self):
        from unittest.mock import patch, Mock
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            base = folder/'panel'
            shutil.copytree(ROOT/'scripts/ops/panel', base)
            (base/'policy.json').write_text('{}')
            with patch.dict(sys.modules), patch.object(sys,'path',sys.path.copy()):
                for name in ('release','control','rules'):
                    sys.modules.pop(name,None)
                sys.path.insert(0,str(base))
                import release as r
            r.state=r.stage=folder
            r.row=lambda n:folder/(n+'.json')
            status=dict(site=r.K,currentCommit='a'*40,running=False,ready=True,signature='live')
            r.save(r.row(r.K),status)
            r.active=lambda n:False
            r.latest=lambda n:'b'*40
            r.health=r.build=r.prepare=r.check_backup=Mock()
            r.fingerprint=lambda n:'live'
            r.ctl=lambda *a:b'123'
            r.shutil=Mock()
            r.shutil.disk_usage.return_value.free=20*1024**3
            db=Mock()
            r.Database=lambda:db
            db.history.return_value=['old']
            r.portal_plan=Mock(return_value=(db,['old','new'],['sql']))
            r.publish=r.stop=r.turn_on=Mock(side_effect=AssertionError())
            with patch.object(r.os,'umask'):
                r.check_portal('b'*40)
                db.rehearse.assert_called_once_with(['old','new'],['sql'])
                r.portal_plan.assert_called_once_with(status,'b'*40,probe=True)
                with self.assertRaises(RuntimeError):r.check_portal('c'*40)
                db.history.side_effect=[['old'],['changed']]
                with self.assertRaises(RuntimeError):r.check_portal('b'*40)
            db.apply.assert_not_called()
            self.assertEqual(r.read(r.row(r.K)),status)

    def test_chart_switch(self):
        from unittest.mock import patch, Mock
        from contextlib import nullcontext
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            base = folder/'panel'
            shutil.copytree(ROOT/'scripts/ops/panel',base)
            (base/'policy.json').write_text('{}')
            with patch.dict(sys.modules), patch.object(sys,'path',sys.path.copy()):
                for name in ('release','control','rules'):
                    sys.modules.pop(name,None)
                sys.path.insert(0,str(base))
                import release as r
            for failure in ('sql','health','unknown',None):
                with self.subTest(failure=failure):
                    batch = folder/str(failure)
                    (batch/'new').mkdir(parents=True)
                    (batch/'old').mkdir()
                    (batch/'new'/'next').write_text('new')
                    live=batch/'live'
                    live.write_text('old')
                    events=[]
                    r.paths[r.K]={'next':live}
                    r.state=batch
                    r.row=lambda n:batch/'status'
                    r.latest=lambda n:'b'*40
                    r.active=lambda *a:False
                    r.sep_lock=lambda:nullcontext(Mock(poll=lambda:None))
                    r.stop=lambda n:events.append('stop')
                    r.turn_on=lambda n:events.append('start-'+live.read_text())
                    r.check_drift=lambda s:None
                    r.fingerprint=lambda n:'sig'
                    def retry(n):
                        if failure=='health':raise RuntimeError('failed')
                    r.retry=retry
                    db=Mock()
                    def apply(*args):
                        events.append('apply')
                        if failure in ('sql','unknown'):raise Blocked('error')
                    db.apply.side_effect=apply
                    db.history.return_value=['old'] if failure=='sql' else ['old','new']
                    if failure=='unknown':db.history.side_effect=Blocked('unavailable')
                    status={'site':r.K}
                    def switch():
                        r.publish(status,batch,'b'*40,database=(db,['old','new'],
                            [('20270101020000_nasljedjivanje_kontnog_plana',b'')]))
                    if failure:
                        with self.assertRaises((Blocked, RuntimeError)):switch()
                    else:switch()
                    self.assertEqual(events[:2],['stop','apply'])
                    self.assertEqual('start-old' in events, failure=='sql')
                    self.assertEqual((batch/'pending').exists(), failure in ('health','unknown'))
                    if failure in ('health','unknown'):
                        self.assertEqual(events[-1],'stop')
                        self.assertEqual(status['phase'],'recovery')
                    if not failure:self.assertEqual(events[-1],'start-new')

    def test_order_and_fail_closed(self):
        from contextlib import nullcontext
        from unittest.mock import patch, Mock
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            base = folder/'panel'
            shutil.copytree(ROOT/'scripts/ops/panel',base)
            (base/'policy.json').write_text('{}')
            with patch.dict(sys.modules), patch.object(sys,'path',sys.path.copy()):
                for name in ('release','control','rules'):
                    sys.modules.pop(name,None)
                sys.path.insert(0,str(base))
                import release as r
            for failure in ['backup','trial','changed','migration',None]:
                with self.subTest(failure=failure):
                    events=[]
                    def event(key):
                        events.append(key)
                        if key==failure:
                            raise Blocked('simulated')
                    def backup(s):
                        event('backup')
                        s['backup']=dict(database=DB,local='verified',cloud='verified',uploadedAt='ok')
                    def latest(n):
                        return 'c'*40 if failure=='changed' and 'trial' in events else 'b'*40
                    r.state=r.stage=folder
                    r.shutil=Mock()
                    r.shutil.disk_usage.return_value.free=20*1024**3
                    r.health=r.check_drift=r.progress=lambda *a:None
                    r.latest=latest
                    r.build=lambda *a:event('build')
                    r.prepare=lambda *a:event('stage')
                    r.backup=backup
                    db=Mock()
                    db.rehearse.side_effect=lambda *a:event('trial')
                    db.apply.side_effect=lambda *a:event('migration')
                    db.history.return_value=['new']
                    r.portal_plan=lambda *a:(db,['new'],['change'])
                    r.sep_lock=lambda:nullcontext(Mock(poll=lambda:None))
                    r.publish_locked=lambda *a:event('switch')
                    status=dict(site=DB,currentCommit='a'*40,requestId=str(failure))
                    if failure:
                        with self.assertRaises((Blocked,RuntimeError)):
                            r.perform(status)
                        self.assertNotIn('switch',events)
                        if failure!='migration':
                            self.assertNotIn('migration',events)
                    else:
                        r.perform(status)
                        self.assertEqual(events,['build','stage','backup','trial','migration','switch'])

if __name__ == '__main__':
    unittest.main()
