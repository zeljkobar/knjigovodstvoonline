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
