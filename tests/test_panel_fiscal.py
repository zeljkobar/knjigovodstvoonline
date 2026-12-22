"""Exercise the production panel transaction without a daemon or a database."""
import hashlib
import json
from pathlib import Path
import shutil
import sys
import tempfile
import subprocess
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
        self.labels = {}
        r.run = self.docker
        r.health = lambda n: r.check_pair()
        r.retry = r.health
        r.build = lambda *args: None
        r.latest = lambda n: NEW
        r.backup = lambda s: self.calls.append('backup')
        self.fail = ''
        def logs(cmd, **kwargs):
            if cmd[1:3] == ['image', 'rm']:
                self.assertIn(':probe-',cmd[-1])
                self.calls.append('cleanup')
                return subprocess.CompletedProcess(cmd,0)
            if cmd[1] == 'build':
                context = Path(cmd[-1])
                self.assertTrue((context/'Dockerfile').is_file())
                self.assertEqual((context/'deploy/docker-entrypoint.sh').stat().st_mode & 0o777, 0o755)
                self.assertNotEqual(context, src)
                self.labels[cmd[cmd.index('-t')+1]] = cmd[cmd.index('--label')+1].split('=',1)[1]
                self.calls.append(cmd[3])
                failed = self.fail == 'build' and cmd[3] == 'worker'
                return subprocess.CompletedProcess(cmd, int(failed), stdout=b'dotnet restore NU1301 private-field')
            self.assertIn('--since', cmd)
            self.assertEqual(cmd[-1], 'summa-fiscal-worker')
            fail = self.fail == 'scan' and self.calls and self.calls[-1] == NEW
            return subprocess.CompletedProcess(cmd, 0, stdout=b'Certificate expiry scan completed\n' +
                (b'Certificate expiry scan failed' if fail else b''))
        mock = patch.object(r.sp, 'run', side_effect=logs)
        mock.start()
        self.addCleanup(mock.stop)

    def docker(self, *args, **kwargs):
        args = args[1:]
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
        if args[0] == 'inspect':
            image = self.r.fiscal_config(self.r.compose)['services'][args[-1].split('-')[-1]]['image']
        else:
            self.assertEqual(args[:2], ('image','inspect'))
            image = args[-1]
            if '--format' in args:
                return image.encode()
        service,rev = image.split(':')
        rev = self.labels.get(image, rev)
        target = service.split('-')[-1]
        cfg = {'Image':image, 'User':'summa','Cmd':['dotnet','Summa.Fiscal.'+target.capitalize()+'.dll'],
               'Labels':{'org.opencontainers.image.revision':rev}}
        failed = self.fail == 'health' and target == 'worker' and rev == NEW
        state = {'Running':True, 'Status':'running', 'StartedAt':'2026-12-22T19:29:18Z'}
        if target == 'api' or failed:
            state['Health'] = {'Status':'unhealthy' if failed else 'healthy'}
        return json.dumps([{'Image':image,'Config':cfg,
            'State':state,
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

    def test_probe_uses_disposable_tags_and_leaves_live_pair_untouched(self):
        with tempfile.TemporaryDirectory(dir=self.r.stage) as batch:
            self.r.prepare(self.r.F, OLD, Path(batch), probe=True)
            cfg = self.r.fiscal_config(Path(batch)/'new'/'compose')
            tags = [cfg['services'][t]['image'].split(':')[1] for t in TARGETS]
            self.assertEqual(tags[0], tags[1])
            self.assertTrue(tags[0].startswith('probe-'))
        self.assertEqual(self.calls, ['api','worker','cleanup','cleanup'])
        self.assertEqual(self.r.compose.read_text(), self.initial)

    def test_private_file_rejected_before_build(self):
        (self.r.work/'result/docker/.env').write_text('placeholder')
        with self.assertRaisesRegex(RuntimeError, 'docker context'):
            self.r.perform(self.s)
        self.assertEqual(self.calls, [])

    def test_worker_build_stops_before_backup(self):
        self.fail = 'build'
        with self.assertRaisesRegex(RuntimeError,'docker build worker 1 dotnet restore nu1301$'):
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

    def test_worker_requires_scan_from_current_start(self):
        started = '2026-12-22T19:29:18Z'
        with patch.object(self.r.sp, 'run') as logs:
            logs.return_value.stdout = b'Application started'
            with self.assertRaisesRegex(RuntimeError, 'worker scan'):
                self.r.check_pair()
            cmd = logs.call_args.args[0]
            self.assertEqual(cmd[cmd.index('--since')+1], started)
            logs.return_value.stdout = b'Certificate expiry scan failed.\nCertificate expiry scan completed.'
            self.assertEqual(self.r.check_pair(), OLD)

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
