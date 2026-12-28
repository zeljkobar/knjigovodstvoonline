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
from portal_database import additions, Database, DB, OWNER, APP, Blocked, plan

SEP = '20261226093000_sep_ponavljanje'
SQL = (ROOT/'prisma/migrations'/SEP/'migration.sql').read_bytes()
START = '20261223210000_izolacija_firmi'
OLD = b'SELECT 1;'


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
            self.assertEqual(verify(data,rev,baseline,signers)[SEP],SQL)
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

    def test_incompatible(self):
        for sql in ['DROP TABLE x;', 'ALTER TABLE x DROP COLUMN a;', 'ALTER TABLE x ADD COLUMN a TEXT NOT NULL;',
                    'ALTER TABLE x ADD COLUMN y TEXT; COMMIT; DELETE FROM z;', 'ALTER TABLE korisnici ADD COLUMN z TEXT;',
                    'ALTER TABLE x ADD COLUMN a TEXT DEFAULT now();','ALTER TABLE x ADD COLUMN a TEXT; \\i test',
                    'ALTER TABLE x ADD COLUMN a TEXT, ADD CONSTRAINT key CHECK (b IN (1));']:
            with self.subTest(sql=sql), self.assertRaises(Blocked):
                additions(sql)
        with self.assertRaises(Blocked):
            plan([(START,'a'*64)],{START:OLD,SEP:SQL})


@unittest.skipUnless(os.getenv('SUMMA_TEST_PG')=='1','Dedicated initdb cluster required')
class TestDatabase(unittest.TestCase):
    def test_trial(self):
        with tempfile.TemporaryDirectory(dir='/tmp') as tmp:
            root = Path(tmp).resolve()
            db = Database()
            db.bin = Path(shutil.which('initdb')).parent
            db.options = dict(cwd=root,env={'PATH':os.environ['PATH'],'PGHOST':str(root),'PGPORT':'55492','PGUSER':'postgres','LANG':'C'})
            db.run('initdb','-U','postgres','-D','data','--no-locale','-E','UTF8','-A','trust')
            db.run('pg_ctl','-D','data','-l','log','-o',f"-h '' -k {root} -p 55492",'-w','start')
            try:
                db.query('postgres',f'CREATE ROLE {OWNER} NOLOGIN; CREATE ROLE {APP} LOGIN NOINHERIT;')
                db.query('postgres',f'CREATE DATABASE {DB} OWNER {OWNER}')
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
            finally:
                db.run('pg_ctl','-D','data','-m','immediate','-w','stop')


class Pipeline(unittest.TestCase):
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
