/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS test runner and source loader. */
const assert = require('node:assert/strict');
const test = require('node:test');
const { sourceLoader } = require('./helpers/source-loader.cjs');
const load = sourceLoader();
const guides = load('src/lib/user-guides.ts');
const { GET } = load('src/app/pomoc/[oznaka]/fajl/route.ts');
const inventory = require('../upustva/plan/evidencija.json');
const planned = inventory.cjeline.flatMap(section => section.items).find(item => item.status !== 'Završeno')?.oznaka ?? 'UP-999';
const get = (code, query = '') => GET(new Request('http://localhost/pomoc/'+encodeURIComponent(code)+'/fajl'+query), { params: Promise.resolve({ oznaka: code }) });

test('pomoć prikazuje završena uputstva i pretražuje bez dijakritike', () => {
  assert.ok(guides.userGuides.length >= 22);
  assert.equal(guides.findUserGuide(planned), undefined);
  assert.ok(guides.searchUserGuides('knjizenje').length);
  assert.ok(guides.searchUserGuides('putni nalozi').some(g => g.code === 'UP-020'));
  assert.ok(guides.searchUserGuides('', 'Izvodi').every(g => g.section === 'Izvodi'));
  assert.deepEqual(guides.searchUserGuides('nepostojeci pojam xyz'), []);
});

test('nezavršeno uputstvo ostaje nedostupno i kada je stvarni plan kompletiran', async () => {
  const fixture = structuredClone(inventory);
  const entry = fixture.cjeline[0].items[0];
  entry.status = 'U izradi';
  const fixtureLoad = sourceLoader({ '../../upustva/plan/evidencija.json': fixture });
  assert.equal(fixtureLoad('src/lib/user-guides.ts').findUserGuide(entry.oznaka), undefined);
  const { GET: fixtureGet } = fixtureLoad('src/app/pomoc/[oznaka]/fajl/route.ts');
  const response = await fixtureGet(new Request('http://localhost/pomoc/'+entry.oznaka+'/fajl'), {
    params: Promise.resolve({ oznaka: entry.oznaka })
  });
  assert.equal(response.status, 404);
});

test('sva objavljena uputstva imaju čitljiv PDF i HTML', async () => {
  for (const guide of guides.userGuides) {
    const pdf = await get(guide.code);
    assert.equal(pdf.status, 200, guide.code);
    assert.equal(pdf.headers.get('content-type'), 'application/pdf');
    assert.equal((await pdf.text()).slice(0, 5), '%PDF-');
    const html = await get(guide.code, '?format=html');
    assert.equal(html.status, 200, guide.code);
    assert.match(await html.text(), /data:image\/png;base64,/);
    assert.match(html.headers.get('content-security-policy'), /form-action 'none'.*sandbox/);
    assert.equal(html.headers.get('x-content-type-options'), 'nosniff');
  }
});

test('preuzimanje koristi attachment, odbijeni su planirani i proizvoljni putevi', async () => {
  const download = await get('UP-020', '?format=pdf&preuzmi=1');
  assert.match(download.headers.get('content-disposition'), /^attachment;/);
  for (const id of [planned, '../plan/evidencija.json', '../../.env', 'plan', 'UP-999']) {
    assert.equal((await get(id)).status, 404);
  }
  assert.equal((await get('UP-020', '?format=json')).status, 404);
});

test('povratak iz pomoći vodi gosta na prijavu a korisnika u njegov prostor', async () => {
  for (const user of [null, { id: 'demo' }]) {
    const routes = sourceLoader({ '@/lib/auth': {
      getCurrentUser: async () => user,
      resolveAuthenticatedHome: async id => { assert.equal(id, 'demo'); return '/portal'; }
    } });
    const response = await routes('src/app/pomoc/povratak/route.ts').GET();
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), user ? '/portal' : '/');
  }
});

test('UP-051 is absent from public search and all public file variants', async () => {
  assert.equal(guides.findUserGuide('up-051'), undefined);
  assert.deepEqual(guides.searchUserGuides('UP-051'), []);
  for (const query of ['', '?format=html', '?format=pdf&preuzmi=1']) {
    assert.equal((await get('UP-051', query)).status, 404);
  }
  // Even an accidentally published alias cannot point into the admin folder.
  const alias = sourceLoader({ '@/lib/user-guides': { findUserGuide: () => ({
    code: 'UP-999', pdf: 'upustva/plan/../admin/UP-051_Upravljanje_pretplatama.pdf'
  }) } })('src/app/pomoc/[oznaka]/fajl/route.ts');
  assert.equal((await alias.GET(new Request('http://localhost/pomoc/UP-999/fajl'),
    { params: Promise.resolve({ oznaka: 'UP-999' }) })).status, 404);
});

test('UP-051 checks current admin access on every page, iframe and download request', async () => {
  let session = null;
  let active = true;
  const loader = sourceLoader({
    '@/lib/session': { readSession: async () => session },
    '@/lib/prisma': { prisma: { korisnik: { findFirst: async ({ where }) => {
      assert.equal(where.aktivan, true);
      assert.equal(where.is_deleted, false);
      if (!active) return null;
      return { id: where.id, rola: where.rola, agencija: { aktivan: true, is_deleted: false } };
    } } } },
    'next/navigation': { redirect(url) { throw Error('redirect ' + url); } }
  });
  const page = loader('src/app/admin/pretplate/uputstvo/page.tsx').default;
  const route = loader('src/app/admin/pretplate/uputstvo/fajl/route.ts');
  const file = query => route.GET(new Request('http://localhost/admin/pretplate/uputstvo/fajl' + query));
  for (const role of [null, 'klijent', 'korisnik_agencije', 'admin_agencije', 'admin']) {
    session = role && { korisnikId: 'demo', rola: role };
    if (role === 'admin') assert.ok(await page());
    else await assert.rejects(page(), /redirect/);
    for (const query of ['', '?format=html', '?format=pdf&preuzmi=1']) {
      const response = await file(query);
      assert.equal(response.headers.get('cache-control'), 'private, no-store');
      if (role !== 'admin') {
        assert.equal(response.status, 404);
        assert.doesNotMatch(await response.text(), /UP-051|PREMIUM|%PDF/);
      } else {
        assert.equal(response.status, 200);
        if (query === '?format=html') {
          assert.match(response.headers.get('content-security-policy'), /sandbox/);
          assert.match(await response.text(), /Upravljanje pretplatama i licencama/);
        } else {
          assert.equal(response.headers.get('content-type'), 'application/pdf');
          assert.match(response.headers.get('content-disposition'), query ? /^attachment/ : /^inline/);
          assert.equal((await response.text()).slice(0, 5), '%PDF-');
        }
      }
    }
  }
  assert.equal((await file('?format=../plan')).status, 404);
  active = false;
  await assert.rejects(page(), /redirect/);
  assert.equal((await file('')).status, 404);
});
