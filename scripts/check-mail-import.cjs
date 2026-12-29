/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS PostgreSQL regression. */
// Integration regression: real parsers/import persistence, synthetic mailbox/session,
// temporary company and all DB mutations rolled back. No real mail is downloaded.
const root = process.cwd();
require('@next/env').loadEnvConfig(root, false, { info() {}, error() {} });
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const assert = require('node:assert/strict');
const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient();
const rollback = new Error('ROLLBACK_TEST');
let verified = false;
(async () => {
  try {
    await db.$transaction(async (tx) => {
      const agency = await tx.agencija.create({data:{naziv:'Mail regression fixture'}});
      const user = await tx.korisnik.create({data:{agencija_id:agency.id,korisnicko_ime:require('node:crypto').randomUUID(),lozinka_hash:'disabled',rola:'admin_agencije'}});
      const mailbox=await tx.agencijaMailNalog.create({data:{agencija_id:agency.id,naziv:'Test mail',host:'imap.example.com',korisnicko_ime:'test@example.com',lozinka_sifrovana:'fixture',automatska_obrada:true}});
      if (!await tx.vrstaNaloga.findFirst({where:{sifra:'BANK_STATEMENT',aktivan:true}})) await tx.vrstaNaloga.create({data:{sifra:'BANK_STATEMENT',naziv:'Izvod test',prefiks:'IZ',sistemska:true}});
      const firma = await tx.firma.create({ data: { agencija_id: user.agencija_id, naziv: 'Temporary mail import regression' } });
      const year = await tx.poslovnaGodina.create({ data: { firma_id: firma.id, godina: 2026, datum_od: new Date('2026-01-01'), datum_do: new Date('2026-12-31') } });
      await tx.firmaBankovniRacun.create({ data: { agencija_id: user.agencija_id, firma_id: firma.id, broj_racuna: '530-123456-78', naziv_banke: 'NLB' } });
      const konto = await tx.firmaKonto.create({ data: { firma_id: firma.id, sifra: '241099', naziv: 'Test bank account', tip_konta: 'analiticko' } });
      const template = await tx.firma.create({data:{agencija_id:agency.id,naziv:'Mail template fixture'}});
      const templateBank = await tx.firmaBankovniRacun.create({data:{agencija_id:agency.id,firma_id:template.id,naziv_banke:'NLB',broj_racuna:'530-999999-99'}});
      const templateKonto = await tx.firmaKonto.create({data:{firma_id:template.id,sifra:konto.sifra,naziv:konto.naziv,tip_konta:'analiticko'}});
      await tx.bankStatementAccountSetting.create({data:{agencija_id:agency.id,firma_id:template.id,company_bank_account_id:templateBank.id,bank_account_konto_id:templateKonto.id}});
      await tx.agencijaKnjizenjeTemplate.create({data:{agencija_id:agency.id,firma_id:template.id}});
      const context = { firmaId: firma.id, poslovnaGodinaId: year.id };
      let allowed = true;
      let downloads = 0;
      let mailEnabled = true;
      let receiveDocuments = false;
      let discovered = 0;
      let xml = '<stmtrs><acctid>530000000012345678</acctid><stmtnumber>186</stmtnumber><ledgerbal><balamt>10.00</balamt><dtasof>2026-09-25</dtasof></ledgerbal><availbal><balamt>15.00</balamt><dtasof>2026-09-25</dtasof></availbal><stmttrn><benefit>credit</benefit><trnamt>5.00</trnamt><dtposted>2026-09-25</dtposted><purpose>Test</purpose></stmttrn></stmtrs>';
      let fixture = () => [{ index: 0, filename: 'statement.xml', content: Buffer.from(xml), contentType: 'application/xml' }];
      const proxy = require('../tests/helpers/source-loader.cjs').transactionProxy(tx);
      const archiveDrive = 'test-archive-drive';
      const archiveFolder = 'test-archive-folder';
      let uploaded;
      let expectedNumber = '186';
      let expectedUid = 1;
      let uploads = 0;
      let offline = false;
      const originalFetch = globalThis.fetch;
      const mocks = {
        'server-only': {},
        'next/cache': { revalidatePath() {}, unstable_cache: callback => callback },
        'next/headers': { headers: async () => new Headers() },
        'next/navigation': { redirect(url) { throw new Error('REDIRECT:' + url); } },
        '@/lib/prisma': { prisma: proxy },
        'pdfjs-dist/legacy/build/pdf.worker.mjs': {},
        'pdfjs-dist/legacy/build/pdf.mjs': { getDocument({data}) {
          structuredClone(data.buffer, {transfer: [data.buffer]});
          return {promise: Promise.resolve({numPages: 0})};
        } },
        '@/lib/audit': { auditLog: async () => {}, auditLogInTransaction: async (client, input) => client.auditLog.create({data:{korisnik_id:input.korisnikId,agencija_id:input.agencijaId,firma_id:input.firmaId,modul:input.modul,akcija:input.akcija,tip_entiteta:input.tipEntiteta,entitet_id:input.entitetId,nova_vrijednost:input.novaVrijednost}}) },
        '@/lib/auth': { requireAnyRole: async () => user, requireRole: async () => user },
        '@/lib/permissions': { hasPermission: async () => allowed, requirePermissionForUser: async () => { if (!allowed) throw new Error('DENIED'); } },
        '@/lib/work-context': { readWorkContext: async () => context },
        '@/app/agencija/izvodi/imap/access': { requireImapCompany: async (id) => { if (id !== firma.id) throw new Error('DENIED'); return { user, firma }; } },
        '@/lib/company-mail-settings': { getCompanyMailConfigs: async () => mailEnabled ? [{ firmaId: firma.id, agencyId:agency.id, mailAccountId:mailbox.id, receiveDocuments, folder:'INBOX', includeInbox:true, rules:[] }] : [] },
        '@/lib/dokumentacija-onedrive': {
          driveItemPath: (drive, folder) => `drives/${drive}/items/${folder}`,
          oneDriveAccess: async (id) => {
            assert.equal(id, agency.id);
            return { token: 'fixture', driveId: archiveDrive };
          },
          GraphError: class GraphError extends Error { constructor(status) { super(`HTTP ${status}`); this.status = status; } },
          graph: async (_token, path, options) => {
            assert.ok(path.startsWith(`drives/${archiveDrive}/items/${archiveFolder}:/${expectedNumber}.xml`));
            if (!options) return { id: 'archive-item', file: {}, size: uploaded.length, '@microsoft.graph.downloadUrl': 'https://fixture.test/download' };
            assert.equal(JSON.parse(options.body).item['@microsoft.graph.conflictBehavior'], 'fail');
            return { uploadUrl: 'https://fixture.test/upload' };
          }
        },
        '@/lib/imap-mail': { mailReference: () => {}, getMailAttachment: async (uid, validity, index, folder) => {
          assert.deepEqual([uid, validity, index, folder], [expectedUid, '1', 0, 'INBOX']);
          return { filename: 'statement.xml', content: Buffer.from(xml) };
        }, listCompanyInbox: async () => { discovered++; return {references:[]}; }, getMailImportAttachments: async () => { downloads++; return fixture(); }, MailError: class extends Error {} }
      };
      const cache = new Map();
      function load(filename) {
        if (cache.has(filename)) return cache.get(filename).exports;
        const mod = new Module(filename, module); mod.filename = filename; mod.paths = module.paths; cache.set(filename, mod);
        const native = Module.createRequire(filename);
        mod.require = (id) => {
          if (id in mocks) return mocks[id];
          if (id.startsWith('@/')) return load(path.join(root, 'src', id.slice(2) + '.ts'));
          if (id.startsWith('.') && fs.existsSync(path.resolve(path.dirname(filename), id + '.ts'))) {
            const resolved = path.resolve(path.dirname(filename), id + '.ts');
            return mocks['@/' + path.relative(path.join(root, 'src'), resolved).replace(/\.ts$/, '')] ?? load(resolved);
          }
          return native(id);
        };
        mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText + (filename.endsWith('/bank-statement-service.ts') ? '\nexports.testReadUploadedFile = readUploadedFile;' : ''), filename);
        return mod.exports;
      }
      const actions = load(path.join(root, 'src/lib/bank-statement-service.ts'));
      // PDF.js detaches the input buffer. Different PDFs must keep different original hashes.
      const policy = load(path.join(root, 'src/lib/mail-import-policy.ts'));
      const firstPdf = Buffer.from('%PDF-first');
      const secondPdf = Buffer.from('%PDF-second');
      const firstRead = await actions.testReadUploadedFile(new File([firstPdf], 'first.pdf'));
      const secondRead = await actions.testReadUploadedFile(new File([secondPdf], 'second.pdf'));
      assert.equal(firstRead.contentHash, policy.attachmentHash(firstPdf));
      assert.equal(secondRead.contentHash, policy.attachmentHash(secondPdf));
      assert.notEqual(firstRead.contentHash, secondRead.contentHash);
      const ref = { mailAccountId:mailbox.id, firmaId: firma.id, yearId: year.id, folder: 'INBOX', validity: '1', uid: 1 };
      await assert.rejects(actions.importBankStatementMailMessage({...ref,mailAccountId:'wrong-account'}),/promijenjen/);
      const originalFixture = fixture;
      const beforeNoise = await tx.mailIzvodObrada.count({where:{firma_id:firma.id}});
      fixture = () => [{index:0,filename:'logo.png',content:Buffer.from('logo'),contentType:'image/png'}];
      assert.equal((await actions.importBankStatementMailMessage({...ref,uid:900}))[0].status,'SKIPPED');
      fixture = () => [];
      assert.equal((await actions.importBankStatementMailMessage({...ref,uid:901}))[0].status,'SKIPPED');
      assert.equal(await tx.mailIzvodObrada.count({where:{firma_id:firma.id}}),beforeNoise);
      fixture = originalFixture;
      downloads = 0;
      let result = await actions.importBankStatementMailMessage(ref);
      assert.equal(result[0].status, 'IMPORTED');
      const statementId = result[0].statementId;
      let statement = await tx.bankStatement.findUnique({ where: { id: statementId }, include: { lines: true } });
      assert.equal(statement.lines.length, 1); assert.equal(statement.journal_id, null); assert.notEqual(statement.status, 'POSTED');
      const completed = load(path.join(root, 'src/lib/mail-import-completion.ts'));
      const scope = {agencija_id:user.agencija_id,firma_id:firma.id,poslovna_godina_id:year.id};
      const sourceKey = policy.mailSourceKey(ref.folder,ref.validity,ref.uid,mailbox.id);
      assert.ok((await completed.completedMailKeys(scope)).has(sourceKey));
      const beforeRepeat = downloads;
      result = await actions.importBankStatementMailMessage(ref); assert.equal(result[0].statementId, statementId);
      assert.equal(downloads, beforeRepeat, 'Completed mail must not be downloaded again');
      // A failed second attachment keeps the message eligible despite a successful first one.
      const pending = await tx.mailIzvodObrada.create({data:{...scope,kljuc:`${sourceKey}:1`,poruka_kljuc:sourceKey,naziv_priloga:'second.xml',status:'ERROR',updated_by:user.id}});
      assert.ok(!(await completed.completedMailKeys(scope)).has(sourceKey));
      await tx.mailIzvodObrada.delete({where:{id:pending.id}});
      await tx.bankStatement.update({where:{id:statementId},data:{is_deleted:true}});
      assert.ok(!(await completed.completedMailKeys(scope)).has(sourceKey));
      await tx.bankStatement.update({where:{id:statementId},data:{is_deleted:false}});

      result = await actions.importBankStatementMailMessage({ ...ref, folder: 'Izvodi/test', uid: 20 }); assert.equal(result[0].status, 'DUPLICATE');
      assert.equal(await tx.bankStatement.count({ where: { firma_id: firma.id } }), 1);
      // Legacy manual imports have no content hash. Identity must still prevent duplication.
      await tx.bankStatement.update({ where: { id: statementId }, data: { sadrzaj_hash: null } });
      result = await actions.importBankStatementMailMessage({ ...ref, uid: 2 }); assert.equal(result[0].status, 'DUPLICATE');
      const original = xml;
      xml = original.replace('15.00', '16.00');
      result = await actions.importBankStatementMailMessage({ ...ref, uid: 3 }); assert.equal(result[0].status, 'REVIEW');
      xml = original.replace('530000000012345678', '530-999999-00');
      result = await actions.importBankStatementMailMessage({ ...ref, uid: 4 }); assert.equal(result[0].status, 'REVIEW');
      xml = original.replaceAll('2026-09-25', '2025-09-25');
      result = await actions.importBankStatementMailMessage({ ...ref, uid: 5 }); assert.equal(result[0].status, 'REVIEW');
      xml = original;
      await assert.rejects(actions.importBankStatementMailMessage({ ...ref, firmaId: 'wrong' }));
      await assert.rejects(actions.importBankStatementMailMessage({ ...ref, yearId: 'wrong' }));
      allowed = false; await assert.rejects(actions.importBankStatementMailMessage(ref)); allowed = true;
      await tx.poslovnaGodina.update({ where: { id: year.id }, data: { zakljucena: true } });
      await assert.rejects(actions.importBankStatementMailMessage(ref));
      await tx.poslovnaGodina.update({ where: { id: year.id }, data: { zakljucena: false } });
      // Technical receipt follows physical deletion, then permits a deliberate re-import.
      await tx.bankStatement.delete({ where: { id: statementId } });
      assert.equal(await tx.mailIzvodObrada.count({ where: { firma_id: firma.id, izvod_id: { not: null } } }), 0);
      result = await actions.importBankStatementMailMessage(ref); assert.equal(result[0].status, 'IMPORTED');
      // Scheduler uses the same importer/poster with explicit context and no browser session.
      const automation = load(path.join(root, 'src/lib/bank-automation.ts'));
      const clock = load(path.join(root, 'src/lib/bank-automation-clock.ts'));
      assert.equal(clock.bankAutomationDay(new Date('2026-10-01T07:59:00Z')).due,false);
      assert.equal(clock.bankAutomationDay(new Date('2026-10-01T08:00:00Z')).due,true);
      assert.equal(clock.bankAutomationDay(new Date('2026-12-01T09:00:00Z')).due,true);
      const expense = await tx.firmaKonto.create({data:{firma_id:firma.id,sifra:'300099',naziv:'Automation test',tip_konta:'analiticko',analitika_obavezna:false,override_type:'CUSTOM'}});
      const automaticId=result[0].statementId;
      await tx.bankStatementLine.updateMany({where:{bank_statement_id:automaticId},data:{posting_status:'READY',credit_account_id:expense.id}});
      await tx.bankStatement.update({where:{id:automaticId},data:{status:'READY'}});
      const execution={userId:user.id,agencyId:user.agencija_id,companyId:firma.id,yearId:year.id};
      const bank = await tx.bankStatement.findUniqueOrThrow({ where: { id: automaticId } });
      await tx.bankStatementArchiveFolder.create({ data: { ...scope, bankovni_racun_id: bank.company_bank_account_id,
        drive_id: archiveDrive, folder_id: archiveFolder, naziv: 'NLB' } });
      const archive = load(path.join(root, 'src/lib/bank-statement-archive.ts'));
      assert.equal(archive.statementArchiveName('45', 'NLB.HTM'), '045.html');
      await archive.runBankStatementArchive();
      assert.equal(uploads, 0);
      assert.equal(await tx.mailIzvodObrada.count({ where: { ...scope, arhiva_pokusaj_at: { not: null } } }), 0);
      const postingForm=new FormData();postingForm.append('statement_id',automaticId);
      const period=await tx.pdvPeriod.create({data:{...scope,mjesec:9,datum_od:new Date('2026-09-01'),datum_do:new Date('2026-09-30'),status:'LOCKED'}});
      await assert.rejects(actions.postSelectedBankStatements(postingForm,execution),/PDV period|pdv_period_zakljucan/);
      assert.equal((await tx.bankStatement.findUniqueOrThrow({where:{id:automaticId}})).journal_id,null);
      await tx.pdvPeriod.update({where:{id:period.id},data:{status:'OPEN'}});
      await tx.bankStatement.update({where:{id:automaticId},data:{total_inflow:'6.00',closing_balance:'16.00'}});
      await assert.rejects(actions.postSelectedBankStatements(postingForm,execution),/Zbir stavki|izvod_promet_greska/);
      await tx.bankStatement.update({where:{id:automaticId},data:{total_inflow:'5.00',closing_balance:'15.00'}});
      const previousFlag=process.env.BANK_AUTOMATION_ENABLED;
      process.env.BANK_AUTOMATION_ENABLED='true';
      try {
        mailEnabled=false;await automation.runDailyBankAutomation(new Date('2026-10-01T08:00:00Z'));assert.equal(discovered,0);mailEnabled=true;
        await automation.runDailyBankAutomation(new Date('2026-10-01T07:59:00Z'));assert.equal(discovered,0);
        await automation.runDailyBankAutomation(new Date('2026-10-01T08:00:00Z'));
        const automatic=await tx.bankStatement.findUniqueOrThrow({where:{id:automaticId}});
        assert.equal(automatic.status,'POSTED');assert.ok(automatic.journal_id);
        const journalLines=await tx.stavkaNaloga.findMany({where:{nalog_id:automatic.journal_id}});
        assert.equal(journalLines.reduce((sum,line)=>sum+Math.round(Number(line.duguje)*100)-Math.round(Number(line.potrazuje)*100),0),0);
        await automation.runDailyBankAutomation(new Date('2026-10-01T09:00:00Z'));assert.equal(discovered,1);
        assert.equal(await tx.auditLog.count({where:{firma_id:firma.id,akcija:'AUTO_BANK_RUN'}}),1);
        assert.equal(await tx.auditLog.count({where:{firma_id:firma.id,akcija:'AUTO_POST'}}),1);
      } finally { if(previousFlag===undefined)delete process.env.BANK_AUTOMATION_ENABLED;else process.env.BANK_AUTOMATION_ENABLED=previousFlag; }
      const receipt = await tx.mailIzvodObrada.findFirstOrThrow({ where: { ...scope, izvod_id: automaticId, status: 'IMPORTED' } });
      assert.equal(receipt.imap_uid, 1n);
      globalThis.fetch = async (url, options) => {
        if (url === 'https://fixture.test/download') return new Response(new Uint8Array(uploaded));
        assert.equal(url, 'https://fixture.test/upload');
        uploads++;
        if (offline) return new Response(null, { status: 503 });
        if (uploaded) return new Response(null, { status: 409 });
        uploaded = Buffer.from(options.body);
        return Response.json({ id: 'archive-item' }, { status: 201 });
      };
      const receiptWhere = { id: receipt.id };
      const receiptStatus = async () => (await tx.mailIzvodObrada.findUniqueOrThrow({ where: receiptWhere })).arhiva_status;
      const expireAttempt = () => tx.mailIzvodObrada.update({ where: receiptWhere, data: { arhiva_status: null, arhiva_pokusaj_at: new Date(0) } });
      try {
        offline = true;
        await archive.runBankStatementArchive();
        assert.equal(await receiptStatus(), 'RETRY');
        assert.equal((await tx.bankStatement.findUniqueOrThrow({ where: { id: automaticId } })).status, 'POSTED');
        await archive.runBankStatementArchive();
        assert.equal(uploads, 1);
        await expireAttempt();
        offline = false;
        await archive.runBankStatementArchive();
        assert.equal(await receiptStatus(), 'SAVED');
        assert.deepEqual(uploaded, Buffer.from(xml));
        await archive.runBankStatementArchive();
        assert.equal(uploads, 2);
        await expireAttempt();
        await archive.runBankStatementArchive();
        assert.equal(await receiptStatus(), 'SAVED');
        uploaded[0] ^= 1;
        await expireAttempt();
        await archive.runBankStatementArchive();
        assert.equal(await receiptStatus(), 'REVIEW');
        assert.notDeepEqual(uploaded, Buffer.from(xml));
        expectedUid = 40;
        expectedNumber = '045';
        uploaded = undefined;
        xml = original.replace('<stmtnumber>186', '<stmtnumber>45');
        const manual = (await actions.importBankStatementMailMessage({ ...ref, uid: expectedUid }))[0];
        await tx.bankStatementLine.updateMany({ where: { bank_statement_id: manual.statementId },
          data: { posting_status: 'READY', credit_account_id: expense.id } });
        await tx.bankStatement.update({ where: { id: manual.statementId }, data: { status: 'READY' } });
        const manualForm = new FormData();
        manualForm.append('statement_id', manual.statementId);
        await assert.rejects(actions.postSelectedBankStatements(manualForm), /REDIRECT:.*izvodi_proknjizeni/);
        await archive.runBankStatementArchive();
        assert.equal((await tx.mailIzvodObrada.findFirstOrThrow({ where: { ...scope, izvod_id: manual.statementId } })).arhiva_status, 'SAVED');
        assert.deepEqual(uploaded, Buffer.from(xml));
      } finally { globalThis.fetch = originalFetch; }
      const cloudData = new Map([
        ['renamed-posted', original.replace('<stmtnumber>186', '<stmtnumber>0186/2026')],
        ['mail-archived', original.replace('<stmtnumber>186', '<stmtnumber>45')],
        ['new', original.replace('<stmtnumber>186', '<stmtnumber>46')],
        ['new-copy', original.replace('<stmtnumber>186', '<stmtnumber>46')],
        ['wrong-account', original.replace('530000000012345678', '530-999999-00')],
        ['review', original.replace('15.00', '16.00')]
      ]);
      const item = id => ({ id, name: `${id}.xml`, size: Buffer.byteLength(cloudData.get(id)), eTag: 'v1',
        file: { mimeType: 'application/xml' }, parentReference: { id: archiveFolder, driveId: archiveDrive },
        '@microsoft.graph.downloadUrl': `https://fixture.test/${id}` });
      mocks['@/lib/dokumentacija-onedrive'].graph = async (_token, path) => {
        const id = path.split('/').at(-1);
        const metadata = item(id);
        if (id === 'outside') metadata.parentReference.id = 'other-folder';
        return metadata;
      };
      cloudData.set('outside', cloudData.get('new'));
      mocks['@/lib/dokumentacija-onedrive'].driveChildren = async () =>
        [...cloudData.keys()].filter(id => id !== 'outside').map(item);
      globalThis.fetch = async url => new Response(cloudData.get(new URL(url).pathname.slice(1)));
      try {
        const cloud = load(path.join(root, 'src/lib/bank-statement-cloud.ts'));
        const folders = await cloud.statementCloudFolders(scope);
        const scan = async () => (await cloud.scanStatementCloud(scope, 2026, folders))[0].rows;
        let rows = await scan();
        assert.equal(rows.find(row => row.id === 'mail-archived').status, 'POSTED');
        assert.equal(rows.find(row => row.id === 'wrong-account').status, 'REVIEW');
        assert.equal(rows.find(row => row.id === 'review').status, 'REVIEW');
        assert.equal(rows.find(row => row.id === 'renamed-posted').status, 'POSTED');
        assert.equal(rows.filter(row => row.status === 'NEW').length, 1);
        assert.equal((await cloud.importCloudStatement(scope, bank.company_bank_account_id, 'renamed-posted', 'v1')).status, 'DUPLICATE');
        await assert.rejects(cloud.importCloudStatement(scope, bank.company_bank_account_id, 'outside', 'v1'), /povezanom folderu/);
        await assert.rejects(cloud.importCloudStatement(scope, bank.company_bank_account_id, 'wrong-account', 'v1'), /računu firme/);
        assert.equal((await cloud.importCloudStatement(scope, bank.company_bank_account_id, 'new', 'v1')).status, 'IMPORTED');
        rows = await scan();
        assert.equal(rows.filter(row => row.status === 'NEW').length, 0);
        assert.equal(rows.find(row => row.id === 'new').status, 'IMPORTED');
      } finally { globalThis.fetch = originalFetch; }
      assert.equal(await tx.bankStatementAccountSetting.count({where:{firma_id:firma.id}}),0,'mail/manual import must not copy template mapping');
      const { purgeCompanyData } = load(path.join(root, 'src/lib/company-purge.ts'));
      // With document receipt enabled, ordinary PDF/XML attachments never enter financial import.
      receiveDocuments = true;
      fixture = () => [{index:0,filename:'racun.pdf',content:Buffer.from('%PDF-invoice'),contentType:'application/pdf',matchesRules:true},
        {index:1,filename:'kartica.xml',content:Buffer.from('<invoice>not a bank statement</invoice>'),contentType:'application/xml',matchesRules:true}];
      const financialBefore=await tx.bankStatement.count({where:{firma_id:firma.id}});
      const documentsOnly=await actions.importBankStatementMailMessage({...ref,uid:903});
      assert.ok(documentsOnly.every(row=>row.status==='SKIPPED'));
      assert.equal(await tx.bankStatement.count({where:{firma_id:firma.id}}),financialBefore);
      receiveDocuments = false;
      const purged = await purgeCompanyData(tx, { agencijaId: user.agencija_id, firmaId: firma.id, potvrdaNaziva: firma.naziv, korisnikId: user.id });
      assert.ok(purged.obrisano.mail_izvod_obrade > 0);
      assert.equal(purged.obrisano.izvodi_arhiva_folderi, 1);
      assert.equal(await tx.mailIzvodObrada.count({ where: { firma_id: firma.id } }), 0);
      verified = true;
      throw rollback;
    }, { timeout: 60000 });
  } catch (error) { if (error !== rollback) throw error; }
  console.log(JSON.stringify({ oneDriveArchiveAndRetry: verified, oneDriveScanAndImport: verified, dailyAutomationAndPosting: verified, noRepeatDaily: verified, lockedPeriodAndBalance: verified, importAndLines: verified, repeatAndMoveDeduplication: verified, legacyManualDuplicate: verified, wrongAccountYearAndScopeRejected: verified, lockedYearAndPermissionsRejected: verified, deleteAndReimport: verified, purge: verified, rolledBack: true }));
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => { return db.$disconnect(); });
