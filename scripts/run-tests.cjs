/* eslint-disable @typescript-eslint/no-require-imports -- Node CommonJS test runner. */
// Sequential runner: fail fast; never talks to a real fiscal or mail service.
const {spawnSync} = require('node:child_process');
const {randomBytes} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const dbOnly = process.argv.includes('--db');
const all = process.argv.includes('--all');
function run(args) {
  console.log('\n> node '+args.join(' '));
  const result = spawnSync(process.execPath,args,{stdio:'inherit',env:process.env});
  if(result.error) throw result.error;
  if(result.status!==0) process.exit(result.status||1);
}
if(!dbOnly) {
  run(['--test', 'tests/workspace-performance.test.cjs', 'tests/subscription-notices.test.cjs']);
  run(['--test', 'tests/access-security.test.cjs', 'tests/owner-security.test.cjs']);
  run(['tests/helpers/opening-result.cjs']);
  run(['scripts/check-outgoing-invoice-delete.cjs']);
  run(['--test', 'tests/fiscal-buyer.test.cjs', 'tests/fiscal-item-name.test.cjs']);
  run(['--test','tests/irms-server.test.cjs','tests/irms-vat.test.cjs','tests/irms-ioppd.test.cjs','tests/payroll-irms-comparison.test.cjs','tests/payroll-irms-import.test.cjs','tests/employment-contract-readiness.test.cjs']);
  run(['node_modules/typescript/bin/tsc','-p','tests/tsconfig.all.json']);
  const files=fs.readdirSync('tests').filter(f=>f.endsWith('.test.ts')).sort().map(f=>path.join('.test-build/tests',f.replace(/\.ts$/,'.js')));
  run(['--conditions=react-server','--test',...files]);
  run(['--test','tests/cbcg-helper.test.cjs','tests/settlement-plan.test.cjs','tests/primatech-opening.test.cjs','tests/epsilon-opening.test.cjs','tests/corporate-tax.test.cjs','tests/corporate-tax-accounts.test.cjs','tests/corporate-tax-liabilities.test.cjs']);
  run(['--test','tests/trial-balance-pdf.test.cjs','tests/accounting-print-pdf.test.cjs','tests/incoming-document-removal.test.cjs','tests/mail-document-reception.test.cjs','tests/incoming-cloud-deletion.test.cjs','tests/bank-manual-journal.test.cjs','tests/fixed-assets-final-controls.test.cjs','tests/admin-backup.test.cjs','tests/admin-deploy.test.cjs']);
  run(['--test','tests/payroll-calculation.test.cjs','tests/payroll-minimum.test.cjs','tests/invoice-posting-rates.test.cjs','tests/calculation-posting-rates.test.cjs','tests/pdv-controls.test.cjs','tests/sep.test.cjs','tests/sep-automation.test.cjs','tests/mapr-request.test.cjs','tests/pazar-import.test.cjs','tests/fiscal-delivery.test.cjs','tests/platform-pos-setup.test.cjs','tests/portal-help.test.cjs','tests/user-guides.test.cjs','tests/company-settings.test.cjs','tests/platform-fiscal-access.test.cjs','tests/fiscal-report-policy.test.cjs','tests/fiscal-report-buyers.test.cjs','tests/fiscal-context-snapshot.test.cjs','tests/fiscal-report-context-groups.test.cjs','tests/fiscal-report-advances.test.cjs','tests/agency-fiscal-report.test.cjs','tests/fiscal-report-page.test.cjs','tests/fiscal-report-detail.test.cjs','tests/fiscal-report-xlsx.test.cjs','tests/fiscal-report-export.test.cjs','tests/fiscal-report-print.test.cjs','tests/portal-fiscal-export.test.cjs','tests/fiscal-reconciliation.test.cjs','tests/fiscal-environment-repair.test.cjs','tests/automatic-documents.test.cjs','tests/theme.test.cjs','tests/invoice-posting-status.test.cjs','tests/account-search-select.test.cjs','tests/partner-summary.test.cjs','tests/partner-status.test.cjs','tests/agency-partner-projection.test.cjs','tests/posting-journal.test.cjs','tests/advance-invoice.test.cjs','tests/payroll-copy.test.cjs','tests/payroll-journal.test.cjs','tests/bank-statement-reopen.test.cjs','tests/journal-account-replacement.test.cjs','tests/foreign-partner-posting.test.cjs','tests/mail-secrets.test.cjs']);
  run(['scripts/check-client-permission-matrix.cjs']);
  run(['scripts/check-company-purge-coverage.mjs']);
}
if(dbOnly||all) {
  // Explicit isolated database is mandatory for the complete integration suite.
  // Existing individual rollback scripts remain usable against local development DB.
  if(!process.env.TEST_DATABASE_URL) throw new Error('Postavite TEST_DATABASE_URL na posebnu testnu bazu, pa primijenite migracije.');
  const url=new URL(process.env.TEST_DATABASE_URL);
  if(!/_test(?:_|$)/i.test(url.pathname)) throw new Error('Naziv testne baze mora sadržati _test.');
  process.env.DATABASE_URL=process.env.TEST_DATABASE_URL;
  process.env.SESSION_SECRET=randomBytes(32).toString('hex');
  run(['scripts/check-chart-periods.cjs']);
  run(['scripts/check-posting-schemes.cjs']);
  run(['scripts/check-scheme-inheritance.cjs']);
  run(['scripts/check-company-lifecycle.cjs']);
  run(['scripts/check-final-closing.cjs']);
  run(['scripts/check-fiscal-licenses.cjs','--office-retry']);
  run(['scripts/check-fiscal-licenses.cjs','--office-kif']);
  run(['scripts/check-fiscal-licenses.cjs','--office-auto']);
  run(['scripts/check-portal-draft-delete.cjs']);
  for(const name of ['access-security','two-factor','owner-email','tenant-isolation','company-constraints','fiscal-delivery','platform-fiscal-access','corporate-tax','opening-import','settlements','settlements-concurrency','sep','mapr-import-cache','agency-partner-overrides','travel-orders','pdv-periods','pdv-concurrency','payroll-euro','payroll-minimum','payroll-concurrency','payroll-lifecycle','payroll-copy','payroll-copy-concurrency','calculation-deletion','supplier-return','advance-invoices','invoice-book-creation','kuf-entry-deletion','dokumentacija','calculation-rates','agency-financial-templates','account-length','employment-contracts','job-position-import','deadlines','agency-statistics','bank-statement-warnings','bank-statement-reopen','bank-manual-journal','bank-statement-reopen-concurrency','journal-account-replacement','journal-account-replacement-concurrency','agency-profile','accounting-core','accounting-concurrency','invoice-lifecycle','office-storno','client-portal','fixed-assets','fixed-assets-tax','mail-import','mail-document-reception','sep-automation','theme','posting-template','foreign-partner-posting','mail-accounts','pazar-import','pazar-import-concurrency']) {
    run(['scripts/check-'+name+'.cjs']);
  }
}
console.log('\nIzabrane provjere završene bez neoznačenih grešaka. TODO testovi ostaju otvoreni problemi; provjerite sažetak iznad.');
