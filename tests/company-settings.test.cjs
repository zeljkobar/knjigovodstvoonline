/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS source regression loader. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { renderToStaticMarkup } = require('react-dom/server');
const { sourceLoader } = require('./helpers/source-loader.cjs');
const React = require('react');

async function render({ company = null, agency = 'agency-a', activeId = 'company-a', mail = null } = {}) {
  const queries = [];
  const read = (name, result) => async args => { queries.push({ name, args }); return result; };
  const prisma = {
    firma: { findFirst: read('firma', company) },
    dokumentaFolder: { findFirst: read('folder', null) },
    dokumentaOneDrive: { findUnique: read('drive', null) },
    firmaMailPodesavanje: { findFirst: read('mail', mail) },
    sepAutomatikaPodesavanje: { findFirst: read('sep', null) },
    agencija: { findFirst: read('agency', { email_reply_to: null }) },
    agencijaKnjizenjeTemplate: { findUnique: read('template', null) }
  };
  const load = sourceLoader({
    '@/lib/auth': { requireRole: async role => { assert.equal(role, 'admin_agencije'); return { agencija_id: agency }; } },
    '@/lib/work-context': { readWorkContext: async () => ({ firmaId: activeId }) },
    '@/lib/prisma': { prisma },
    'next/link': ({ children, href }) => React.createElement('a', { href }, children)
  });
  const Page = load('src/app/agencija/firme/podesavanja/page.tsx').default;
  return { html: renderToStaticMarkup(await Page()), queries };
}
const company = { id: 'company-a', naziv: 'Firma A', pib: '123', email: null, pdv_obveznik: false,
  dozvoli_negativan_lager: false, bankovni_racuni: [], _count: { konta: 0, podrazumijevanaKonta: 0 } };

test('nedostupna firma i prazan kontekst ne čitaju postavke drugih firmi', async () => {
  for (const args of [{}, { activeId: null }, { agency: null }]) {
    const { html, queries } = await render(args);
    assert.match(html, /Izaberite dostupnu aktivnu firmu/);
    assert.ok(queries.every(q => q.name === 'firma'));
    for (const q of queries) assert.deepEqual(q.args.where, { id: 'company-a', agencija_id: 'agency-a', is_deleted: false, aktivan: true });
  }
});

test('pregled koristi potvrđenu firmu i agenciju, čita samo javna polja', async () => {
  const { html, queries } = await render({ company });
  for (const q of queries.filter(q => ['folder', 'mail', 'sep'].includes(q.name))) {
    assert.equal(q.args.where.firma_id, company.id);
    assert.equal(q.args.where.agencija_id, 'agency-a');
  }
  for (const q of queries.filter(q => ['drive', 'template'].includes(q.name))) assert.equal(q.args.where.agencija_id, 'agency-a');
  assert.doesNotMatch(JSON.stringify(queries), /lozinka|refresh_token|sifrovani_podaci/);
  assert.match(html, /KIF\/KUF šeme/);
  assert.match(html, /računi se time ne knjiže/);
  assert.match(html, /Nije podešena/);
  assert.doesNotMatch(html, /ModulePlaceholder|<form/);
});

test('obrisan mail nalog ne prikazuje prijem kao uključen', async () => {
  const { html } = await render({ company, mail: { aktivno: true, folder: 'Firma A', prijem_dokumenata: true,
    mail_nalog: { aktivan: true, is_deleted: true, naziv: 'Uklonjen nalog', automatska_obrada: true } } });
  assert.match(html, /Isključen ili nalog nije aktivan/);
  assert.match(html, /provjerite nalog, foldere i OneDrive/);
  assert.doesNotMatch(html, /Uklonjen nalog/);
});
