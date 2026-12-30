/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS test runner. */
// Exercise the real save action with an isolated permission store (no database writes).
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const assert = require('node:assert/strict');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
let role = 'klijent';
let rights = [];
process.env.SUBSCRIPTION_ACCOUNTING_ENFORCEMENT = 'true';
const period = { vrsta: 'GRATIS_TRAJNO', status: 'AKTIVNA', pocinje_at: new Date('2020-01-01'), istice_at: null };
const contract = { ...period, paket_id: 'package', samo_pregled: false,
  stavke: [{ ...period, usluga: 'ROBNO', firma_id: null, ukljucena: true }] };
const matches = (where, right) => where.OR.some(p => p.modul === right.modul && p.akcija === right.akcija);
const prisma = {
  agencijaPretplata: { findFirst: async ({ where }) => {
    assert.equal(where.agencija_id, 'agency');
    return contract;
  } },
  posRegister: {
    findMany: async () => [{ id: 'register' }],
    findFirst: async () => ({ aktivan: true, fiscal_business_unit_id: 'unit' })
  },
  posLicenca: { findFirst: async () => ({ ...period, fiscal_business_unit_id: 'unit' }) },
  posPodesavanje: { findFirst: async () => ({ id: 'pos' }) },
  firmaOfficeLicenca: { findFirst: async () => period },
  fiscalCompanyLink: { findFirst: async () => ({
    fiscal_api_company_id: 'company', fiscal_environment: 'Test', onboarding_status: 'TEST_ACTIVE', is_suspended: false
  }) },
  korisnik: { findFirst: async () => ({ id: 'user', rola: role }) },
  firma: { findFirst: async () => ({ id: 'firm' }) },
  korisnikPravo: {
    findMany: async ({ where }) => rights.filter(right => matches(where, right)),
    deleteMany: async ({ where }) => {
      assert.equal(where.agencija_id, 'agency');
      assert.equal(where.korisnik_id, 'user');
      assert.equal(where.firma_id, 'firm');
      rights = rights.filter(right => !matches(where, right));
    },
    createMany: async ({ data }) => { rights.push(...data); }
  },
  $transaction: async (fn) => fn(prisma)
};
const navigation = { redirect(url) { throw new Error('REDIRECT:' + url); } };
const loadService = require('../tests/helpers/source-loader.cjs').sourceLoader({
  '@/lib/prisma': { prisma }, 'next/navigation': navigation,
  '@/lib/auth': { getCurrentUser: async () => ({ agencija_id: 'agency', rola: 'admin_agencije' }) }
});
const mocks = {
  '@/lib/work-context': { readWorkContext: async () => ({ firmaId: 'firm' }) },
  '@/lib/prisma': { prisma },
  '@/lib/auth': { requireRole: async (required) => {
    assert.equal(required, 'admin_agencije'); return { id: 'admin', agencija_id: 'agency' };
  } },
  '@/lib/audit': { auditLogInTransaction: async (tx, data) => {
    assert.equal(tx, prisma);
    assert.equal(data.akcija, 'set_permission_matrix');
  } },
  '@/components/AgencyCapacity': { AgencyCapacity: () => null },
  '@/lib/accounting-write': loadService('src/lib/accounting-write.ts'),
  '@/lib/module-delegation': loadService('src/lib/module-delegation.ts'),
  '@/lib/module-policy': loadService('src/lib/module-policy.ts'),
  '../actions': {},
  'react/jsx-runtime': require('react/jsx-runtime'),
  'next/link': { __esModule: true, default: ({ children, ...props }) => React.createElement('a', props, children) },
  'next/cache': { revalidatePath() {} },
  'next/navigation': navigation
};
function load(file) {
  const filename = path.resolve(file);
  const mod = new Module(filename, module);
  mod.filename = filename; mod.paths = module.paths;
  mod.require = (id) => {
    if (id in mocks) return mocks[id];
    if (['@/lib/permission-policy', '@/lib/client-permission-policy'].includes(id)) return load('src/' + id.slice(2) + '.ts');
    if (id === './WorkerPermissionMatrix') return load(path.join(path.dirname(filename), 'WorkerPermissionMatrix.tsx'));
    if (id === 'react') return React;
    return {};
  };
  mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX }
  }).outputText, filename);
  return mod.exports;
}
const { saveUserPermissionMatrix } = load('src/app/agencija/actions.ts');
async function save(groups, kind = 'klijent', extra = [], expected = /REDIRECT:.*prava_sacuvana/) {
  const form = new FormData();
  form.set('korisnik_id', 'user'); form.set('firma_id', 'firm'); form.set('matrica', kind);
  const matrix = await mocks['@/lib/module-delegation'].delegation(prisma, 'agency', 'firm', kind === 'klijent');
  form.set('usluge', matrix.version);
  groups.forEach((group) => form.append('pregledi', group));
  extra.forEach((right) => form.append('prava', right));
  await assert.rejects(saveUserPermissionMatrix(form), expected);
}
const keys = () => rights.map((r) => `${r.modul}:${r.akcija}`).sort();
(async () => {
  rights = [{ modul: 'pos', akcija: 'create' }, { modul: 'robno', akcija: 'view' }];
  await save(['partneri', 'pdv'], 'klijent', ['nalozi:post']);
  assert.deepEqual(keys(), ['izvjestaji:view', 'nalozi:view', 'pdv:view', 'pos:create']);
  await save(['pdv']); // Shared reports permission survives disabling partner reports.
  assert.deepEqual(keys(), ['izvjestaji:view', 'pdv:view', 'pos:create']);
  contract.samo_pregled = true;
  await save(['robno'], 'klijent', [], /REDIRECT:.*samo-pregled/);
  contract.samo_pregled = false;
  await save(['robno', 'unknown'], 'klijent', [], /REDIRECT:.*prava_paket/);
  assert.deepEqual(keys(), ['izvjestaji:view', 'pdv:view', 'pos:create']);
  await save(['robno']);
  assert.deepEqual(keys(), ['pos:create', 'robno:view']);
  await save(['dokumentacija'], 'klijent', ['dokumentacija:update']);
  assert.deepEqual(keys(), ['dokumentacija:create', 'dokumentacija:view', 'pos:create']);
  await save([]);
  assert.deepEqual(keys(), ['pos:create']);
  // A client matrix may only replace editable cells, even with a forged worker key.
  rights.push({ modul: 'plate', akcija: 'view' });
  await save([], 'klijent', ['plate:update']);
  assert.deepEqual(keys(), ['plate:view', 'pos:create']);
  const form = new FormData();
  form.set('korisnik_id', 'user'); form.set('firma_id', 'firm'); form.set('matrica', 'radnik');
  form.append('prava', 'nalozi:post');
  await assert.rejects(saveUserPermissionMatrix(form), /REDIRECT:.*prava_greska/);
  assert.deepEqual(keys(), ['plate:view', 'pos:create']);
  role = 'korisnik_agencije';
  await save([], 'radnik', ['nalozi:view', 'nalozi:post', 'robno:create']);
  assert.deepEqual(keys(), ['nalozi:post', 'nalozi:view', 'robno:create']);
  const company = { id: 'firm', naziv: 'Test company', pib: null };
  prisma.firma.findMany = async () => [company];
  prisma.korisnik.findMany = async () => [{ id: 'user', korisnicko_ime: 'Test user', rola: role,
    email: null, aktivan: true, zadnja_prijava_at: null,
    firme: [{ id: 'assignment', firma: company, glavni_radnik: false }],
    prava: rights.map((right) => ({ ...right, firma_id: 'firm', dozvoljeno: true })) }];
  const page = load('src/app/agencija/korisnici/page.tsx').default;
  const render = async () => renderToStaticMarkup(await page({ searchParams: Promise.resolve({ korisnik: 'user', firma: 'firm', tip: role === 'klijent' ? 'klijenti' : undefined }) }));
  let html = await render();
  assert.match(html, /name="prava"/); assert.match(html, /Knjiženje/);
  role = 'klijent';
  html = await render();
  assert.match(html, /Kupci i dobavljači/); assert.match(html, /PDV pregled/);
  assert.equal((html.match(/name="pregledi"/g) || []).length, 4);
  assert.doesNotMatch(html, /name="prava"|Knjiženje|Storniranje/);
  // Real activity page: tenant scope on every lookup, bounded pagination and DST dates.
  let captured;
  prisma.korisnik.findMany = async ({ where }) => { assert.equal(where.agencija_id, 'agency'); return []; };
  prisma.firma.findMany = async ({ where }) => { assert.equal(where.agencija_id, 'agency'); return []; };
  prisma.auditLog = {
    groupBy: async ({ where }) => { assert.equal(where.agencija_id, 'agency'); return [{ akcija: 'create' }]; },
    count: async ({ where }) => { assert.equal(where.agencija_id, 'agency'); captured = where; return 51; },
    findMany: async (args) => {
      assert.equal(args.where.agencija_id, 'agency');
      assert.equal(args.take, 50); assert.ok(args.skip <= 50);
      return [{ id: 'log', created_at: new Date('2026-03-29T10:00:00Z'), korisnik_id: null, firma_id: null,
        modul: 'nalozi', akcija: 'create', tip_entiteta: 'Nalog', entitet_id: null }];
    }
  };
  const activity = load('src/app/agencija/korisnici/audit-log/page.tsx').default;
  html = renderToStaticMarkup(await activity({ searchParams: Promise.resolve({ od: '2026-03-29', do: '2026-03-29', stranica: '99999999' }) }));
  assert.equal(captured.created_at.gte.toISOString(), '2026-03-28T23:00:00.000Z');
  assert.equal(captured.created_at.lt.toISOString(), '2026-03-29T22:00:00.000Z');
  assert.match(html, /Stranica 2 od 2/);
  assert.match(html, /Sistem/);
  html = renderToStaticMarkup(await activity({ searchParams: Promise.resolve({ od: '2026-02-31' }) }));
  assert.match(html, /Provjerite filtere/);
  html = renderToStaticMarkup(await activity({ searchParams: Promise.resolve({ firma: 'not-a-uuid' }) }));
  assert.match(html, /Provjerite filtere/);
  mocks['@/lib/auth'].requireRole = async () => { throw new Error('DENIED'); };
  await assert.rejects(activity({}), /DENIED/);
  console.log('PASS: client groups, shared permissions, revocation, POS preservation, role spoofing and worker permissions');
})().catch((error) => { console.error(error); process.exitCode = 1; });
