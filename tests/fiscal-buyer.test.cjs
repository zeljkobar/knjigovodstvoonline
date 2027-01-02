/* eslint-disable @typescript-eslint/no-require-imports -- Fiscal boundary regression tests without network or database. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sourceLoader } = require('./helpers/source-loader.cjs');
const { fiscalBuyer, fiscalBuyerCountry, ensureFiscalBuyerSnapshot } = sourceLoader()('src/lib/fiscal-buyer.ts');
const slovak = { naziv: 'Test s.r.o.', pib: 'SK2120282813', is_foreign: true, country_code: 'SK', drzava: 'Crna Gora' };

test('foreign VAT in legacy PIB is sent as Vat/SVK without removing prefix or changing the partner', () => {
  const original = structuredClone(slovak);
  const result = fiscalBuyer(slovak);
  assert.equal(result.identificationType, 'Vat');
  assert.equal(result.identificationNumber, 'SK2120282813');
  assert.equal(result.country, 'SVK');
  assert.deepEqual(slovak, original);
  assert.equal(fiscalBuyer({ ...slovak, country_code: null, is_foreign: false }).country, 'SVK');
});

test('country codes and names normalize; explicit foreign code takes precedence over legacy default text', () => {
  for (const [value, expected] of [['SK','SVK'],['svk','SVK'],['Slovačka','SVK'],['Slovakia','SVK'],['DE','DEU'],['SRB','SRB'],['US','USA'],['United States','USA'],['ME','MNE'],['UK','GBR'],['EL','GRC']])
    assert.equal(fiscalBuyerCountry(value), expected);
  assert.equal(fiscalBuyer({ ...slovak, country_code: 'svk' }).country, 'SVK');
  assert.equal(fiscalBuyer({ ...slovak, country_code: null, country_name: 'Slovačka' }).country, 'SVK');
  assert.equal(fiscalBuyerCountry('XK'), 'RKS');
  assert.equal(fiscalBuyerCountry('RKS'), 'RKS');
  for (const value of ['', 'ZZ', 'ZZZ', 'Neodredjeno']) assert.throws(() => fiscalBuyerCountry(value), e => e.code === 'BUYER_COUNTRY_INVALID');
});

test('domestic PIB/JMBG stays Tin/MNE and anonymous domestic POS stays anonymous', () => {
  for (const id of ['00123456', '0101990123456']) {
    const result = fiscalBuyer({ naziv: 'Domaći', pib: id, pdv_broj: '30/31-001', drzava: 'Crna Gora' });
    assert.equal(result.identificationType, 'Tin'); assert.equal(result.identificationNumber, id); assert.equal(result.country, 'MNE');
  }
  assert.equal(fiscalBuyer(null), null);
  assert.equal(fiscalBuyer({ naziv: 'KRAJNJI POTROŠAČ' }), null);
  assert.throws(() => fiscalBuyer({ naziv: 'Domaći', pib: '123456789' }), e => e.code === 'BUYER_ID_INVALID');
});

test('foreign tax ID is Tax, not automatically Vat; dedicated PDV number and foreign-only identifiers work', () => {
  const tax = fiscalBuyer({ naziv: 'Strani', is_foreign: true, country_code: 'US', foreign_tax_number: '00-1234567' });
  assert.equal(tax.identificationType, 'Tax'); assert.equal(tax.identificationNumber, '00-1234567'); assert.equal(tax.country, 'USA');
  const vat = fiscalBuyer({ naziv: 'Strani', country_code: 'DE', pdv_broj: 'DE123456789', pib: null });
  assert.equal(vat.identificationType, 'Vat'); assert.equal(vat.identificationNumber, 'DE123456789');
  assert.equal(fiscalBuyer({ naziv: 'Strani', country_code: 'SK', foreign_tax_number: 'SK2120282813' }).identificationType, 'Vat');
  assert.equal(fiscalBuyer({ naziv: 'Strani', country_code: 'SK', foreign_tax_number: '2120282813' }).identificationType, 'Tax');
});

test('missing and contradictory foreign data fail closed; no foreign MNE fallback or silent ID truncation', () => {
  for (const [partner, code] of [
    [{ naziv: 'X', is_foreign: true, foreign_tax_number: '123' }, 'BUYER_COUNTRY_REQUIRED'],
    [{ ...slovak, country_code: 'MNE' }, 'BUYER_COUNTRY_MISMATCH'],
    [{ ...slovak, country_code: 'DE' }, 'BUYER_COUNTRY_MISMATCH'],
    [{ naziv: 'X', country_code: 'ZZ', foreign_tax_number: '123' }, 'BUYER_COUNTRY_INVALID'],
    [{ naziv: 'X', country_code: 'US' }, 'BUYER_ID_REQUIRED'],
    [{ naziv: 'X', country_code: 'US', foreign_tax_number: '1'.repeat(21) }, 'BUYER_ID_INVALID'],
    [{ naziv: 'X', country_code: 'US', foreign_tax_number: '123 456' }, 'BUYER_ID_INVALID']
  ]) assert.throws(() => fiscalBuyer(partner), e => e.code === code);
});

test('stale remote buyer blocks sending; matching snapshots and successful/pending recovery are not rewritten', () => {
  const expected = fiscalBuyer(slovak);
  for (const status of ['ReadyForFiscalization', 'FiscalizationFailed']) {
    assert.throws(() => ensureFiscalBuyerSnapshot({ status, buyer: { identificationType: 'Tin', identificationNumber: slovak.pib, country: 'MNE' } }, expected), e => e.code === 'FISCAL_BUYER_SNAPSHOT_MISMATCH');
    assert.doesNotThrow(() => ensureFiscalBuyerSnapshot({ status, buyer: expected }, expected));
  }
  for (const status of ['Fiscalized', 'StornoCreated', 'FiscalizationPending'])
    assert.doesNotThrow(() => ensureFiscalBuyerSnapshot({ status, buyer: { country: 'MNE' } }, expected));
});

function officeFixture(remoteExists, invoiceType = 'NORMAL') {
  const audits = [], creates = [], submits = [], writes = [];
  class ApiError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const firm = { id: 'firm', pib: '00123456', fiscalCompanyLink: { fiscal_api_company_id: 'company' } };
  const day = new Date('2026-12-18T12:00:00Z');
  const invoice = { id: 'invoice', poslovna_godina: {periodicno_razduzenje:false}, firma: firm, kupac: slovak, status: 'DRAFT', fiscal_status: 'FiscalizationFailed', fiscal_environment: 'Production',
    fiscal_api_invoice_id: remoteExists ? 'existing' : null, idempotency_key: 'stable-key', issued_at: day,
    fiskalizacija_rezim: 'SUMMA', vrsta_racuna: invoiceType, valuta: 'EUR', ukupno_sa_pdv: '500', nacin_placanja: 'BANK_TRANSFER',
    datum_racuna: day, datum_prometa: day, datum_valute: day, interni_broj: 'IF-2',
    stavke: [{ naziv_artikla: 'Usluga', kolicina: '1', jedinicna_cijena_sa_pdv: '500', ukupno_sa_pdv: '500', pdv_stopa_procenat: '0', rabat_iznos: '0', artikal: { usluga: true } }] };
  const db = { firma: { findFirst: async () => firm }, poslovnaGodina: { findFirst: async () => ({ zakljucena: false }) }, pdvPeriod: { findFirst: async () => null },
    fiskalniIzlazniRacun: { findFirst: async () => invoice, update: async q => { writes.push(q); return invoice; }, updateMany: async q => { writes.push(q); return { count: 1 }; } },
    fiscalizationAttempt: { findFirst: async () => ({ attempt_number: 1 }), create: async q => q.data, update: async q => q.data }, $executeRaw: async () => {} };
  db.$transaction = async fn => typeof fn === 'function' ? fn(db) : Promise.all(fn);
  const api = { FiscalAdminApiError: ApiError, fiscalAdminApi: {
    getCompany: async () => ({ data: { id: 'company', tin: firm.pib, isActive: true, environment: 'Production' } }), getReadiness: async () => ({ data: { isReady: true } }),
    listBusinessUnits: async () => ({ data: [{ id: 'unit', isActive: true }] }), listDevices: async () => ({ data: [{ id: 'device', isActive: true, businessUnitId: 'unit' }] }),
    listOperators: async () => ({ data: [{ id: 'operator', isActive: true }] }),
    getInvoice: async () => ({ data: { id: 'existing', companyId: 'company', totalGrossAmount: 500, status: 'FiscalizationFailed', buyer: { identificationType: 'Tin', identificationNumber: slovak.pib, country: 'MNE' } } }),
    createInvoice: async (payload, key) => { creates.push({ payload, key }); return { data: { id: 'new-mock', companyId: 'company', totalGrossAmount: 500, status: 'ReadyForFiscalization', buyer: payload.buyer } }; },
    fiscalizeInvoice: async () => { submits.push('simulated-only'); throw new ApiError('SIMULATED_STOP', 'No real transport'); }
  } };
  const load = sourceLoader({ '@/lib/prisma': { prisma: db }, '@/lib/audit': { auditLog: async x => audits.push(x) },
    '@/lib/fiscal-admin-api': api, './fiscal-admin-api': api,
    './advance-invoice-service': { validateAdvanceForFiscalization: async () => null } });
  const formData = new FormData(); formData.set('faktura_id', invoice.id);
  return { creates, submits, audits, writes, invoice, run: () => load('src/lib/outgoing-invoice-service.ts').fiscalizeOutgoingInvoiceDocument({
    context: { agencijaId: 'agency', firmaId: 'firm', poslovnaGodinaId: 'year', userId: 'user', userName: 'User' },
    formData, options: { accountingMode: 'CONFIGURED', partnerAccess: 'AGENCY' }
  }) };
}

test('actual invoice/advance service sends correct buyer and retains amounts and idempotency key (simulated API)', async () => {
  for (const type of ['NORMAL', 'ADVANCE']) {
    const f = officeFixture(false, type);
    const result = await f.run();
    assert.equal(result.errorCode, 'SIMULATED_STOP');
    assert.equal(f.creates.length, 1); assert.equal(f.creates[0].key, 'stable-key');
    assert.equal(f.creates[0].payload.buyer.identificationType, 'Vat'); assert.equal(f.creates[0].payload.buyer.country, 'SVK');
    assert.equal(f.creates[0].payload.payments[0].amount, 500); assert.equal(f.invoice.kupac.pib, slovak.pib);
  }
});

test('actual service audits stale snapshot without create/fiscalize calls or changing the linked API ID', async () => {
  const f = officeFixture(true), result = await f.run();
  assert.equal(result.errorCode, 'FISCAL_BUYER_SNAPSHOT_MISMATCH');
  assert.equal(f.creates.length, 0); assert.equal(f.submits.length, 0);
  assert.equal(f.invoice.fiscal_api_invoice_id, 'existing');
  assert(f.audits.some(x => x.akcija === 'fiscalize_outgoing_invoice_failed'));
});

test('all invoice and POS creation/retry call sites use the same mapper, not hardcoded Tin/MNE', () => {
  const fs = require('node:fs');
  for (const [file, calls] of [['src/lib/outgoing-invoice-service.ts', 1], ['src/lib/pos-sale-service.ts', 2], ['src/app/agencija/pos/actions.ts', 1]]) {
    const source = fs.readFileSync(file, 'utf8');
    assert.equal((source.match(/buyer: fiscalBuyer\(/g) || []).length, calls);
    assert.doesNotMatch(source, /identificationType: "Tin"/);
    assert.match(source, /ensureFiscalBuyerSnapshot\(/);
  }
});
