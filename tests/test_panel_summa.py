"""Exercise the same file selection and validation as the VPS build service."""
import json
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
from unittest.mock import patch


class PanelFiles(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        base = Path(tmp.name)/'panel'
        shutil.copytree(Path(__file__).resolve().parents[1]/'scripts/ops/panel', base)
        (base/'policy.json').write_text(json.dumps({}))
        with patch.dict(sys.modules), patch.object(sys, 'path', sys.path.copy()):
            for name in ('build','rules'):
                sys.modules.pop(name, None)
            sys.path.insert(0, str(base))
            import build
        self.b = build
        self.zip = 'public/summasummarum/downloads/bank-statement-downloader.zip'

    def test_spedicija_runtime(self):
        b = self.b
        self.assertTrue(b.selected(b.P, 'backend/src/services/invoicePayments.service.js'))
        self.assertFalse(b.selected(b.P, 'backend/src/services/invoicePayments.test.js'))
        self.assertFalse(b.selected(b.P, 'backend/.env'))
        for name in ('backend/src/middleware/auth.js','backend/src/services/auth.service.js',
                     'runtime/package.json','runtime/package-lock.json',
                     'backend/prisma/schema.prisma','frontend/package-lock.json'):
            self.assertTrue(b.locked(b.P, name))
        self.assertFalse(b.selected(b.P, 'runtime/package.json'))
        self.assertTrue(b.schema(b.P, 'backend/prisma/migrations/version/migration.sql'))

    def test_only_summa_download(self):
        b = self.b
        self.assertTrue(b.selected(b.S,self.zip))
        self.assertTrue(b.locked(b.S,self.zip))
        for name in ('public/backup.zip',self.zip.upper(),self.zip+'.zip','src/other.ZIP','public/.env'):
            self.assertFalse(b.selected(b.S,name))
        for project in (b.P,b.K,b.F,b.R):
            self.assertFalse(b.selected(project,self.zip))

    def test_changed_or_missing_protected_files_stop_build(self):
        b = self.b
        names = (self.zip,'src/controllers/authController.js','src/routes/adminRoutes.js',
                 'package.json','package-lock.json','database/add_roles.sql')
        tree = dict.fromkeys(names, 'a'*40)
        b.policy[b.S] = {'locked':tree.copy(),'overrides':{}}
        b.validate(b.S,tree)
        for name in names:
            self.assertTrue(b.locked(b.S,name))
            for value in ('b'*40,None):
                updated = tree.copy()
                if value is None:
                    del updated[name]
                else:
                    updated[name] = value
                with self.assertRaises(SystemExit) as error:
                    b.validate(b.S,updated)
                self.assertEqual(error.exception.code, 21 if name.endswith('.sql') else 20)


if __name__ == '__main__':
    unittest.main()
