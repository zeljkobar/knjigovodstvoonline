"""Exercise the production panel transaction without a daemon or a database."""
import hashlib
import json
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
from unittest.mock import patch

OLD, NEW = 'a'*40, 'b'*40
TARGETS = ('api', 'worker')


class FiscalDeploy(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        base = root / 'panel'
        shutil.copytree(Path(__file__).resolve().parents[1] / 'scripts/ops/panel', base)
        src = root / 'result/docker'
        src.mkdir(parents=True)
        locked = {}
        for name in ('Dockerfile', '.dockerignore', 'global.json', 'Summa.Fiscal.sln', 'deploy/docker-entrypoint.sh'):
            (src/name).parent.mkdir(exist_ok=True)
            (src/name).write_bytes(b'test')
            locked[name] = hashlib.sha1(b'blob 4\x00test').hexdigest()
        (base/'policy.json').write_text(json.dumps({'fiscal-api': {'locked': locked, 'rev': OLD}}))
        with patch.dict(sys.modules), patch.object(sys, 'path', sys.path.copy()):
            for name in ('release','rules','control'):
                sys.modules.pop(name, None)
            sys.path.insert(0, str(base))
            import release as r
        self.r = r
        r.state = r.stage = r.work = root
        r.row = lambda n: root/'job.json'
        r.compose = root/'compose.yaml'
        r.paths[r.F]['compose'] = r.compose
        self.initial = json.dumps({'services': {
            'api': {'image': 'summa-fiscal-api:'+OLD, 'environment': {'Database__MigrateOnStartup':'false'},
                    'volumes':['/test:/certificates:rw']},
            'worker': {'image':'summa-fiscal-worker:'+OLD, 'network_mode':'none'}
        }})
        r.compose.write_text(self.initial)
        self.s = dict(r.initial(r.F), requestId='batch', signature=r.fingerprint(r.F))
        self.calls = []
        r.run = self.docker
        r.health = lambda n: r.check_pair()
        r.retry = r.health
        r.build = lambda *args: None
        r.latest = lambda n: NEW
        r.backup = lambda s: self.calls.append('backup')
        self.fail = ''

    def docker(self, *args, **kwargs):
        args = args[1:]
        if args[0] == 'logs':
            if self.fail == 'scan' and self.calls[-1] == NEW:
                return b'Certificate expiry scan failed'
            return b'Certificate expiry scan completed'
        if args[0] == 'compose':
            if args[3] == 'config':
                return Path(args[2]).read_bytes()
            self.assertEqual(args[3], 'up')
            self.assertEqual(args[-2:], TARGETS)
            self.assertIn('--wait', args)
            self.assertIn('--no-build', args)
            self.calls.append(self.r.fiscal_revision(self.r.fiscal_config(self.r.compose)))
            if self.fail == 'startup' and self.calls[-1] == NEW:
                raise RuntimeError('startup')
            return b''
        if args[0] == 'build':
            self.assertTrue(kwargs['stdin'].read(512))
            self.calls.append(args[2])
            if self.fail == 'build' and args[2] == 'worker':
                raise RuntimeError('build')
            return b''
        if args[0] == 'inspect':
            image = self.r.fiscal_config(self.r.compose)['services'][args[-1].split('-')[-1]]['image']
        else:
            self.assertEqual(args[:2], ('image','inspect'))
            image = args[-1]
            if '--format' in args:
                return image.encode()
        service,rev = image.split(':')
        target = service.split('-')[-1]
        cfg = {'Image':image, 'User':'summa','Cmd':['dotnet','Summa.Fiscal.'+target.capitalize()+'.dll'],
               'Labels':{'org.opencontainers.image.revision':rev}}
        failed = self.fail == 'health' and target == 'worker' and rev == NEW
        return json.dumps([{'Image':image,'Config':cfg,
            'State':{'Running':True,'Health':{'Status':'unhealthy' if failed else 'healthy'}},
            'HostConfig':{'ReadonlyRootfs':True,'Privileged':False,'CgroupParent':'summaefi.slice','NetworkMode':'host'}
        }]).encode()

    def test_pair(self):
        self.r.perform(self.s)
        self.assertEqual(self.calls, ['api','worker','backup',NEW])
        self.assertEqual(self.r.compose.read_text(),self.initial.replace(OLD,NEW))
        self.assertEqual(self.s['currentCommit'],NEW)
        self.r.perform(self.s)
        self.assertEqual(self.s['phase'],'same')
        self.assertEqual(len(self.calls),4)

    def test_worker_build_stops_before_backup(self):
        self.fail = 'build'
        with self.assertRaises(RuntimeError):
            self.r.perform(self.s)
        self.assertEqual(self.calls,['api','worker'])
        self.assertEqual(self.r.compose.read_text(),self.initial)

    def test_failed_backup_keeps_both(self):
        self.r.backup = lambda s: self.r.require(False,'backup')
        with self.assertRaisesRegex(RuntimeError,'backup'):
            self.r.perform(self.s)
        self.assertEqual(self.calls,['api','worker'])
        self.assertEqual(self.r.compose.read_text(),self.initial)

    def rollback(self, failure):
        self.fail = failure
        with self.assertRaises(RuntimeError):
            self.r.perform(self.s)
        self.assertEqual(self.calls,['api','worker','backup',NEW,OLD])
        self.assertEqual(self.r.compose.read_text(),self.initial)
        self.assertEqual(self.s['currentCommit'],OLD)
        self.assertEqual(self.s['phase'],'rollback')
        self.assertFalse((self.r.state/'pending').exists())

    def test_worker_unhealthy(self):
        self.rollback('health')

    def test_startup_failure(self):
        self.rollback('startup')

    def test_worker_alive_but_scan_failed(self):
        with patch.object(self.r.time, 'sleep'):
            self.rollback('scan')

    def test_revision_changes_during_backup(self):
        def backup(_):
            self.r.latest = lambda n: 'c' * 40
        self.r.backup = backup
        with self.assertRaisesRegex(RuntimeError, 'head changed'):
            self.r.perform(self.s)
        self.assertEqual(self.calls, ['api','worker'])
        self.assertEqual(self.r.compose.read_text(), self.initial)

    def test_unchanged_revision_no_build_or_restart(self):
        self.r.latest = lambda n: OLD
        self.r.perform(self.s)
        self.assertEqual(self.calls, [])
        self.assertEqual(self.s['phase'], 'same')

    def test_legacy_auto_migrate_blocked(self):
        self.r.compose.write_text(self.initial.replace('false','true'))
        with self.assertRaisesRegex(RuntimeError,'migration'):
            self.r.fiscal_config(self.r.compose)

    def test_mixed_versions_blocked(self):
        self.r.compose.write_text(self.initial.replace(OLD,NEW,1))
        with self.assertRaisesRegex(RuntimeError,'mixed'):
            self.r.check_pair()

if __name__ == '__main__':
    unittest.main()
