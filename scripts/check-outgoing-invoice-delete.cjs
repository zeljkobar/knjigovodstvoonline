/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS regression harness executes TypeScript with explicit infrastructure mocks. */
const fs = require('node:fs');
const Module = require('node:module');
const assert = require('node:assert/strict');
const ts = require('typescript');

let cancellations = 0, cancelFailure = false;
let changes = 0, audits = 0, period = null, movement = null;
let remote = null, remoteAfter = null, remoteError = false, historyError = false, auditError = false;
let remoteReads = 0, historyReads = 0, coverage = null, history = [], historyPageSize = 25, pageOverride = null;
let lastAudit = null, cases = 0;
const base = {
  firma: { fiscalCompanyLink: { fiscal_api_company_id: 'company' } }, fiskalni_pokusaji: [],
  id: 'invoice', status: 'DRAFT', fiscal_status: 'DRAFT', datum_racuna: new Date('2026-10-02'),
  poslovna_godina: { zakljucena: false },
  _count: { fiskalni_pokusaji: 0, placanja: 0, corrective_invoices: 0 }
};
let invoice = base;
const tx = {
  $executeRaw: async () => {},
  fiskalniIzlazniRacun: {
    findFirst: async ({ where }) => {
      assert.equal(where.agencija_id, 'agency'); assert.equal(where.firma_id, 'firm');
      assert.equal(where.poslovna_godina_id, 'year'); assert.equal(where.is_deleted, false);
      assert.equal(where.sales_channel, 'OFFICE'); return invoice;
    },
    update: async ({ data }) => {
      assert.equal(data.is_deleted, true); assert.equal(data.deleted_by, 'user'); changes++;
    }
  },
  pdvPeriod: { findFirst: async () => period },
  prometZaliha: { findFirst: async () => movement }
};
const mod = new Module('delete-test', module);
mod.require = name => {
  if (name === '@prisma/client') return require(name);
  if (name === './prisma') return { prisma: { $transaction: async fn => {
    const before = [changes, audits, lastAudit];
    try { return await fn(tx); }
    catch (error) { [changes, audits, lastAudit] = before; throw error; }
  } } };
  if (name === './audit') return { auditLogInTransaction: async (client, entry) => {
    assert.equal(client, tx);
    if (auditError) throw Error('audit transaction failure');
    audits++; lastAudit = entry;
  } };
  if (name === './fiscal-admin-api') return {
    fiscalAdminApi: {
      cancelUnsubmitted: async (actor, id) => {
        assert.equal(id, 'remote'); assert.equal(actor.id, 'user'); cancellations++;
        if (cancelFailure) throw Error('timeout');
        remote = { ...remote, status: 'Cancelled' };
        return { data: remote };
      }
    },
    fiscalReviewApi: {
      invoice: async (actor, id) => {
        assert.equal(actor.id, 'user'); assert.equal(id, 'remote'); remoteReads++;
        if (remoteError) throw Error('read key denied or API unavailable');
        return { data: remoteReads > 1 && remoteAfter ? remoteAfter : remote };
      },
      invoiceExchanges: async (actor, id, page) => {
        assert.equal(actor.id, 'user'); assert.equal(id, 'remote'); historyReads++;
        if (historyError) throw Error('history unavailable');
        const data = {
          page, pageSize: historyPageSize, totalCount: history.length, coverage,
          items: history.slice((page - 1) * historyPageSize, page * historyPageSize)
        };
        return { data: pageOverride ? pageOverride(data, historyReads) : data };
      }
    }
  };
  return {};
};
mod._compile(ts.transpileModule(fs.readFileSync('src/lib/outgoing-invoice-delete.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText, 'delete-test');
const run = () => mod.exports.deleteOutgoingInvoiceDraftDocument({
  agencijaId: 'agency', firmaId: 'firm', yearId: 'year', userId: 'user'
}, 'invoice');
async function blocked(expected = 'fiskalni_status_nepotvrdjen') {
  const before = [changes, audits];
  assert.equal(await run(), expected); assert.deepEqual([changes, audits], before); cases++;
}
async function deleted() {
  const before = [changes, audits];
  assert.equal(await run(), 'obrisana'); assert.deepEqual([changes, audits], before.map(x => x + 1)); cases++;
}
const failed = {
  ...base, fiscal_status: 'FiscalizationFailed', issued_at: new Date(), last_fiscal_attempt_at: new Date(),
  fiskalni_pokusaji: [{ status: 'FAILED', finished_at: new Date(), error_code: 'VALIDATION_ERROR', fiscal_api_invoice_id: null }],
  _count: { ...base._count, fiskalni_pokusaji: 1 }
};
const rejected = {
  exchangeId: 'exchange', invoiceId: 'remote', companyId: 'company', environment: 'Production',
  correlationId: 'corr', error: { code: 'SOAP_FAULT' }, operation: 'RegisterInvoice', startedAt: '2026-10-02T10:01:00Z', completedAt: '2026-10-02T10:01:01Z',
  outcome: 'Rejected', evidenceState: 'Complete', localCompletion: 'Completed', provenance: 'Live', puHttpStatus: 500
};
const remoteFailed = {
  id: 'remote', companyId: 'company', status: 'FiscalizationFailed', jikr: null,
  createdAt: '2026-10-02T10:00:00Z', environment: 'Production', diagnosticsAvailability: 'Indexed',
  iic: 'iic', lastAttempt: { correlationId: 'corr', startedAt: rejected.startedAt, outcome: 'Rejected', exchangeId: 'exchange', completedAt: rejected.completedAt }
};
function resetRemote() {
  invoice = { ...failed, fiscal_environment: 'Production', fiscal_api_invoice_id: 'remote',
    fiskalni_pokusaji: [{ ...failed.fiskalni_pokusaji[0], fiscal_api_invoice_id: 'remote' }] };
  remote = remoteFailed; remoteAfter = null; remoteError = false; historyError = false; pageOverride = null;
  remoteReads = 0; historyReads = 0; historyPageSize = 25;
  coverage = { partial: true, availableSince: '2026-09-01T00:00:00Z' }; history = [rejected];
}

(async () => {
  await deleted();
  for (const patch of [{ status: 'POSTED' }, { fiscal_status: 'Fiscalized' }, { fiscal_status: 'FiscalizationPending' },
    { nalog_id: 'journal' }, { kif_entry_id: 'kif' }, { last_fiscal_attempt_at: new Date() },
    { fiscal_api_invoice_id: 'external' }, { _count: { fiskalni_pokusaji: 1 } },
    { _count: { placanja: 1 } }, { original_invoice_id: 'original' }, { avansni_racun_id: 'advance' }]) {
    invoice = { ...base, ...patch }; await blocked('brisanje_nedozvoljeno');
  }
  invoice = { ...base, fiscal_status: 'FiscalizationFailed' }; await blocked();
  invoice = { ...base, poslovna_godina: { zakljucena: true } }; await blocked('zakljucana');
  invoice = base; period = { status: 'LOCKED' }; await blocked('pdv_period'); period = null;
  movement = { id: 'stock' }; await blocked('brisanje_nedozvoljeno'); movement = null;
  invoice = null; await blocked('nije_nacrt');
  invoice = failed; await deleted(); assert.equal(remoteReads, 0);
  for (const error_code of ['FISCAL_API_TIMEOUT', 'FISCALIZATION_FAILED', 'INTERNAL_SERVER_ERROR']) {
    invoice = { ...failed, fiskalni_pokusaji: [{ ...failed.fiskalni_pokusaji[0], error_code }] }; await blocked();
  }
  for (const error_code of ['BUYER_ID_REQUIRED', 'BUYER_ID_INVALID', 'BUYER_COUNTRY_MISMATCH']) {
    invoice = { ...failed, fiskalni_pokusaji: [{ ...failed.fiskalni_pokusaji[0], error_code }] }; await deleted();
  }

  resetRemote(); await deleted(); assert.equal(remoteReads, 2); assert.equal(historyReads, 2);
  assert.deepEqual(lastAudit.novaVrijednost.provjerene_razmjene, ['exchange']);
  assert.equal(lastAudit.staraVrijednost.fiscal_api_invoice_id, 'remote');

  // Regression: PU accepted, local completion failed, no JIKR persisted on the invoice.
  resetRemote(); remote = { ...remoteFailed, lastAttempt: { ...remoteFailed.lastAttempt, outcome: 'Accepted' } };
  history = [{ ...rejected, outcome: 'Accepted', localCompletion: 'Failed' }]; await blocked();
  assert.equal(historyReads, 0); // Summary alone is enough to veto, never enough to authorize deletion.

  // A newer rejection cannot hide an earlier acceptance on a subsequent page.
  resetRemote(); historyPageSize = 1;
  history = [rejected, { ...rejected, exchangeId: 'earlier-accepted', outcome: 'Accepted', localCompletion: 'Failed' }];
  await blocked(); assert.equal(historyReads, 2);
  resetRemote(); historyPageSize = 1;
  history = [rejected, { ...rejected, exchangeId: 'earlier-rejected' }]; await deleted();
  assert.equal(historyReads, 4); assert.deepEqual(lastAudit.novaVrijednost.provjerene_razmjene, ['earlier-rejected', 'exchange']);

  for (const patch of [{ status: 'Fiscalized' }, { status: 'FiscalizationPending' }, { status: 'ReadyForFiscalization' },
    { companyId: 'other' }, { id: 'other' }, { jikr: 'confirmed' }, { fiscalizedAt: '2026-10-02' },
    { diagnosticsAvailability: 'Partial' }, { lastAttempt: null }, { createdAt: undefined }, { environment: 'Unknown' }]) {
    resetRemote(); remote = { ...remoteFailed, ...patch }; await blocked();
  }
  for (const patch of [{ outcome: 'Accepted', localCompletion: 'Failed' }, { outcome: 'Timeout' },
    { outcome: 'Unknown' }, { outcome: 'Started' }, { evidenceState: 'RequestOnly' }, { evidenceState: 'Incomplete' },
    { localCompletion: 'Failed' }, { localCompletion: 'Pending' }, { provenance: 'Backfill' },
    { invoiceId: 'other' }, { companyId: 'other' }, { environment: 'Test' }, { puHttpStatus: null },
    { completedAt: null }, { operation: 'Other' }]) {
    resetRemote(); history = [{ ...rejected, ...patch }]; await blocked();
  }
  resetRemote(); history = []; await blocked();
  resetRemote(); historyError = true; await blocked();
  resetRemote(); remoteError = true; await blocked();
  for (const value of [null, { partial: true, availableSince: null }, { partial: true, availableSince: '2026-10-03T00:00:00Z' }]) {
    resetRemote(); coverage = value; await blocked();
  }
  resetRemote(); history = [rejected, rejected]; await blocked();
  resetRemote(); pageOverride = data => ({ ...data, totalCount: 501 }); await blocked();
  resetRemote(); pageOverride = data => ({ ...data, page: 2 }); await blocked();
  resetRemote(); pageOverride = (data, read) => read === 2 ? { ...data, totalCount: 2 } : data; await blocked();
  resetRemote(); pageOverride = (data, read) => read === 2 ? { ...data, items: [{ ...rejected, outcome: 'Accepted' }] } : data; await blocked();
  resetRemote(); remoteAfter = { ...remoteFailed, status: 'FiscalizationPending' }; await blocked();
  resetRemote(); remoteAfter = { ...remoteFailed, jikr: 'accepted-during-check' }; await blocked();
  resetRemote(); invoice = { ...invoice, fiskalni_pokusaji: [{ status: 'PENDING', finished_at: null }] }; await blocked();
  resetRemote(); invoice = { ...invoice, fiskalni_pokusaji: [{ status: 'SUCCEEDED', finished_at: new Date() }] }; await blocked();
  resetRemote(); invoice = { ...invoice, fiskalni_pokusaji: [{ status: 'FAILED', finished_at: new Date(), fiscal_api_invoice_id: 'other' }] }; await blocked();

  const scope = { agencijaId: 'agency', firmaId: 'firm', yearId: 'year', userId: 'user' };
  const check = options => mod.exports.removeDraftInTransaction(tx, scope, 'invoice', options);
  function boundary() {
    resetRemote();
    coverage = { partial: true, availableSince: rejected.startedAt };
    const a = invoice.fiskalni_pokusaji[0];
    Object.assign(a, { correlation_id: 'corr', attempt_number: 1, error_code: 'env:CLIENT',
      started_at: new Date(remote.createdAt), finished_at: new Date(rejected.completedAt) });
  }
  boundary(); await deleted();
  for (const patch of [{ correlationId: 'other' }, { error: null }, { puHttpStatus: 200 },
    { startedAt: '2026-10-02T10:01:00.0001Z' }, { provenance: 'Backfill' }]) {
    boundary(); history = [{ ...rejected, ...patch }]; await blocked();
  }
  for (const patch of [{ attempt_number: 2 }, { correlation_id: '' }, { started_at: new Date(rejected.startedAt) },
    { error_code: 'INTERNAL_SERVER_ERROR' }, { finished_at: new Date(remoteFailed.createdAt) }]) {
    boundary(); Object.assign(invoice.fiskalni_pokusaji[0], patch); await blocked();
  }
  boundary(); invoice.fiscal_environment = 'Test'; await blocked();
  boundary(); invoice.fiskalni_pokusaji.push({ ...invoice.fiskalni_pokusaji[0], attempt_number: 2 });
  invoice._count = { ...invoice._count, fiskalni_pokusaji: 2 }; await blocked();
  boundary(); remote = { ...remote, lastAttempt: { ...remote.lastAttempt, correlationId: 'other' } }; await blocked();
  boundary(); assert.equal(await check({ preview: true, operatorCheck: { exchangeId: 'other', iic: 'iic' } }), 'fiskalni_status_nepotvrdjen');
  assert.equal(cancellations, 0);
  function ready() {
    boundary();
    remote = { ...remote, status: 'ReadyForFiscalization', iic: null, lastAttempt: null, diagnosticsAvailability: 'NotRecorded' };
    history = [];
    const a = invoice.fiskalni_pokusaji[0];
    a.error_code = 'INTERNAL_SERVER_ERROR';
    invoice.fiskalni_pokusaji.push({ ...a, correlation_id: 'corr2', attempt_number: 2, error_code: 'VALIDATION_ERROR' });
    invoice._count = { ...invoice._count, fiskalni_pokusaji: 2 };
    cancelFailure = false;
  }
  const opt = { cancelUnsubmitted: true, operatorCheck: 'unsubmitted' };
  ready(); await blocked('potvrdi_otkazivanje');
  const unchanged = [changes, audits];
  assert.deepEqual(await check({ ...opt, preview: true }), { status: 'ReadyForFiscalization', exchanges: [] });
  for (const patch of [{ iic: 'signed' }, { jikr: 'ok' }, { lastAttempt: {} }, { lastPuError: {} },
    { diagnosticsAvailability: 'Partial' }, { qrCodeData: 'qr' }, { environment: 'Test' }]) {
    ready(); remote = { ...remote, ...patch };
    assert.equal(await check(opt), 'fiskalni_status_nepotvrdjen'); cases++;
  }
  ready(); history = [rejected]; assert.equal(await check(opt), 'fiskalni_status_nepotvrdjen');
  ready(); invoice.fiskalni_pokusaji[1].error_code = 'FISCAL_API_TIMEOUT';
  assert.equal(await check(opt), 'fiskalni_status_nepotvrdjen');
  ready(); pageOverride = (data, n) => n === 2 ? { ...data, totalCount: 1 } : data;
  assert.equal(await check(opt), 'fiskalni_status_nepotvrdjen');
  assert.equal(cancellations, 0);
  ready(); cancelFailure = true; assert.equal(await check(opt), 'fiskalni_status_nepotvrdjen');
  assert.equal(cancellations, 1);
  ready(); pageOverride = (data, n) => n === 3 ? { ...data, totalCount: 1 } : data;
  assert.equal(await check(opt), 'fiskalni_status_nepotvrdjen');
  assert.deepEqual([changes, audits], unchanged);
  pageOverride = null; await deleted(); assert.equal(cancellations, 2);
  ready(); assert.equal(await check(opt), 'obrisana'); assert.equal(cancellations, 3);
  assert.equal(lastAudit.novaVrijednost.provjereni_udaljeni_status, 'Cancelled');
  assert.deepEqual(lastAudit.novaVrijednost.provjerene_razmjene, []);
  cases++;
  resetRemote(); auditError = true;
  const before = [changes, audits]; await assert.rejects(run(), /audit transaction failure/);
  assert.deepEqual([changes, audits], before); auditError = false; cases++;
  assert.equal(audits, changes);
  console.log(`PASS: ${cases} draft-deletion checks; accepted/local-failure, every page, incomplete evidence, races, tenant guards and audit rollback`);
})().catch(error => { console.error(error); process.exitCode = 1; });
