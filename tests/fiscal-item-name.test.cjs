/* eslint-disable @typescript-eslint/no-require-imports -- Application module regression tests. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sourceLoader } = require('./helpers/source-loader.cjs');
const { fiscalItemName, fiscalInvoicePayload } = sourceLoader()('src/lib/fiscal-item-name.ts');
const fullName = 'AUTOCAD lisp routine for automatic creation of TROP table contours';

test('PU names keep whole words at the boundary and preserve valid short names', () => {
  for (const length of [49, 50]) assert.equal(fiscalItemName('a'.repeat(length)), 'a'.repeat(length));
  assert.equal(fiscalItemName('a'.repeat(51)), 'a'.repeat(50));
  assert.equal(fiscalItemName(fullName), 'AUTOCAD lisp routine for automatic creation of');
  assert.equal(fiscalItemName('a'.repeat(50) + ' next'), 'a'.repeat(50));
  assert.equal(fiscalItemName('a'.repeat(49) + ' next'), 'a'.repeat(49));
  assert.equal(fiscalItemName('  čćšđž & usluga  '), 'čćšđž & usluga');
  for (const name of ['', '  \t\n']) assert.throws(() => fiscalItemName(name), /prazan/);
});

test('Unicode counts code points, not bytes, XML escapes or UTF-16 code units', () => {
  for (const character of ['č', '😀', '&']) {
    assert.equal(fiscalItemName(character.repeat(51)), character.repeat(50));
  }
  assert.equal([...fiscalItemName('e\u0301'.repeat(26))].length, 50);
});

test('outbound copy preserves full local names, amounts, tax, payment and correction signs', () => {
  const payload = { items: [{ name: fullName, quantity: -1, unitPrice: 500, vatRate: 0 }], payments: [{ amount: -500 }] };
  const result = fiscalInvoicePayload(payload);
  assert.equal(payload.items[0].name, fullName);
  assert.deepEqual(result, { ...payload, items: [{ ...payload.items[0], name: fiscalItemName(fullName) }] });
  assert.throws(() => fiscalInvoicePayload({ items: [{ name: 'valid' }, { name: ' ' }] }), /Stavka 2/);
});

test('invoice, correction and advance API requests send shortened names without mutating source', async (t) => {
  const previous = Object.fromEntries(['FISCAL_API_BASE_URL', 'FISCAL_API_CLIENT_ID', 'FISCAL_API_KEY'].map(key => [key, process.env[key]]));
  const originalFetch = global.fetch;
  t.after(() => {
    global.fetch = originalFetch;
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });
  Object.assign(process.env, { FISCAL_API_BASE_URL: 'https://fiscal.example.test', FISCAL_API_CLIENT_ID: 'test', FISCAL_API_KEY: 'test' });
  const requests = [];
  global.fetch = async (url, options) => {
    requests.push({ url, body: JSON.parse(options.body), key: options.headers.get('Idempotency-Key') });
    return new Response(JSON.stringify({ success: true, data: { id: 'mock' } }));
  };
  const { fiscalAdminApi } = sourceLoader()('src/lib/fiscal-admin-api.ts');
  const payload = { items: [{ name: fullName, quantity: 1, unitPrice: 500, vatRate: 0 }] };
  const actor = { id: 'test', name: 'Test' };
  await fiscalAdminApi.createInvoice(payload, 'stable-key', actor);
  await fiscalAdminApi.createInvoiceStorno('original', payload, 'stable-key', actor);
  await fiscalAdminApi.createAdvanceSettlement('original', payload, 'stable-key', actor);
  assert.equal(requests.length, 3);
  for (const request of requests) {
    assert.equal(request.body.items[0].name, fiscalItemName(fullName));
    assert.equal(request.key, 'stable-key');
  }
  assert.equal(payload.items[0].name, fullName);
  assert.throws(() => fiscalAdminApi.createInvoice({ items: [{ name: ' ' }] }, 'key', actor), /Stavka 1/);
  assert.equal(requests.length, 3);
});
