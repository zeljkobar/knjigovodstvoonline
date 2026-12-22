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

const restricted = ['UP-050', 'UP-051', 'UP-052', 'UP-053', 'UP-060'];
const shared = ['UP-052', 'UP-053'];

test('60 oznaka, 55 javnih i tačan obuhvat pretrage', async () => {
  const all = inventory.cjeline.flatMap(section => section.items);
  assert.equal(all.length, 60);
  assert.deepEqual(all.map(item => item.oznaka).sort(),
    Array.from({ length: 60 }, (_, i) => 'UP-' + String(i + 1).padStart(3, '0')));
  assert.equal(guides.userGuides.length, 55);
  for (const [term, code] of [['Samo pregled', 'UP-001'], ['bankovnih izvoda', 'UP-017'],
    ['POS', 'UP-056'], ['SEP', 'UP-013'], ['KUF', 'UP-011'], ['UP-059', 'UP-059']]) {
    assert.ok(guides.searchUserGuides(term).some(g => g.code === code), term);
  }
  for (const code of restricted) {
    assert.equal(guides.findUserGuide(code), undefined);
    assert.deepEqual(guides.searchUserGuides(code), []);
    for (const q of ['', '?format=html', '?format=pdf&preuzmi=1']) {
      assert.equal((await get(code, q)).status, 404);
    }
  }
  assert.ok(!guides.searchUserGuides('GRATIS').some(g => restricted.includes(g.code)));
});

test('privatna stranica i datoteke provjeravaju trenutnu ulogu za svaki zahtjev', async () => {
  let role;
  const loader = sourceLoader({
    '@/lib/auth': {
      getCurrentUser: async () => role && { rola: role },
      requireAnyRole: async allowed => {
        if (!allowed.includes(role)) throw Error('redirect');
        return { rola: role };
      }
    },
    'next/navigation': { notFound() { throw Error('404'); } }
  });
  const list = loader('src/lib/admin-guides.ts').adminGuides;
  const page = loader('src/app/uputstva-administratora/page.tsx').default;
  const read = loader('src/app/uputstva-administratora/fajl/route.ts').GET;
  const show = oznaka => page({ searchParams: Promise.resolve({ oznaka }) });
  for (role of ['admin', 'admin_agencije', 'korisnik_agencije', 'klijent', null]) {
    const allowed = role === 'admin' ? restricted : role === 'admin_agencije' ? shared : [];
    assert.deepEqual(list(role).map(g => g.code).sort(), allowed);
    if (allowed.length) assert.ok(await show());
    else await assert.rejects(show(), /redirect/);
    for (const code of [...restricted, 'UP-001', 'UP-099', '../admin']) {
      if (allowed.includes(code)) assert.ok(await show(code));
      else await assert.rejects(show(code), /404|redirect/);
      for (const q of ['', '&format=html', '&format=pdf&preuzmi=1', '&format=txt']) {
        const r = await read(new Request('http://localhost/uputstva-administratora/fajl?oznaka=' + encodeURIComponent(code) + q));
        const ok = allowed.includes(code) && q !== '&format=txt';
        assert.equal(r.status, ok ? 200 : 404, [role, code, q].join('/'));
        assert.equal(r.headers.get('cache-control'), 'private, no-store');
        if (!ok) {
          assert.doesNotMatch(await r.text(), /UP-0|%PDF|<html/);
        } else if (q.includes('html')) {
          assert.match(r.headers.get('content-security-policy'), /sandbox/);
          assert.ok((await r.text()).includes(code));
        } else {
          assert.match(r.headers.get('content-disposition'), q ? /^attachment/ : /^inline/);
          assert.equal(Buffer.from(await r.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
        }
      }
    }
  }
});

test('nepoznato pravilo, pogrešna putanja i nacrt ne otvaraju privatni vodič', () => {
  const fixture = structuredClone(inventory);
  const items = fixture.cjeline.flatMap(c => c.items);
  items.find(i => i.oznaka === 'UP-052').pristup = 'nepoznato';
  items.find(i => i.oznaka === 'UP-053').pdf = 'upustva/admin/UP-051_Upravljanje_pretplatama.pdf';
  items.find(i => i.oznaka === 'UP-060').status = 'U izradi';
  delete items.find(i => i.oznaka === 'UP-050').pristup;
  const readFixture = sourceLoader({ '../../upustva/plan/evidencija.json': fixture });
  assert.deepEqual(readFixture('src/lib/admin-guides.ts').adminGuides('admin').map(g => g.code), ['UP-051']);
  assert.equal(readFixture('src/lib/user-guides.ts').userGuides.length, 55);
});

test('samo administrator agencije ima prečicu u podešavanjima', () => {
  const { getSubNavigation } = load('src/lib/navigation.ts');
  const visible = role => getSubNavigation('podesavanja', role).some(item => item.href === '/uputstva-administratora');
  assert.equal(visible('admin_agencije'), true);
  assert.equal(visible('korisnik_agencije'), false);
});
