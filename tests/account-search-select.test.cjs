/* eslint-disable @typescript-eslint/no-require-imports -- Source-loader UI regression. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { sourceLoader } = require('./helpers/source-loader.cjs');
const { AccountSearchSelect, itemMatches, indexItemLabels, accountChoices } = sourceLoader()('src/components/AccountSearchSelect.tsx');
const option = (value, label) => React.createElement('option', { value, key: value }, label);

test('Konta zadržavaju redosljed, grupe, složene nazive i onemogućene opcije', () => {
  const options = [option('', '-'), null, [option('2020', '2020  - Kupci')], React.createElement('optgroup', {},
    React.createElement('option', { value: 4330, disabled: true }, '4330', ' - ', 'Dobavljači'),
    React.createElement('option', { label: 'Banka' }, '2410'))];
  assert.deepEqual(accountChoices(options), [
    {value:'', label:'-', disabled:false},
    {value:'2020', label:'2020 - Kupci', disabled:false},
    {value:'4330', label:'4330 - Dobavljači', disabled:true},
    {value:'Banka', label:'Banka', disabled:false}
  ]);
});

test('Artikal se traži po šifri i dijelovima više riječi, nezavisno od redosljeda i kvačica', () => {
  const choices = [
    { value: '', label: 'Izaberi po šifri ili nazivu' },
    { value: 'a', label: '000001 · Polucrni hljeb' },
    { value: 'b', label: '000002 · LUK CRNI HOLANDSKI' },
    { value: 'c', label: '000003 · Čaj od đumbira' },
    { value: 'd', label: '000004 · LUK CRNI', disabled: true }
  ];
  const index = indexItemLabels(choices);
  const ids = filter => {
    const matches = itemMatches(choices, filter, '', index);
    assert.deepEqual(matches, itemMatches(choices, filter, ''));
    return matches.map(item => item.value);
  };
  assert.deepEqual(ids('Crn'), ['b', 'a']);
  assert.deepEqual(ids('  hol   LUK '), ['b']);
  assert.deepEqual(ids('000002'), ['b']);
  assert.deepEqual(ids('2'), ['b']);
  assert.deepEqual(ids('andsk'), ['b']);
  assert.deepEqual(ids('caj djum'), ['c']);
  assert.deepEqual(ids('šifri'), []);
  assert.deepEqual(ids('luk hljeb'), []);
});

test('Tačna šifra i postojeći izbor imaju prednost i poslije prvih 80 rezultata', () => {
  const choices = Array.from({ length: 100 }, (_, i) => ({ value: String(i), label: 'A' + i + ' · Roba 2 kg' }));
  choices.push({ value: 'padded', label: '000002 · Papir' }, { value: 'exact', label: '2 · Olovka' });
  const result = itemMatches(choices, '2', '');
  assert.equal(result.length, 80);
  assert.deepEqual(result.slice(0, 2).map(item => item.value), ['exact', 'padded']);
  assert.equal(itemMatches(choices, '', '99')[0].value, '99');
});

test('account search displays code/name and retains original ID/code form contract', () => {
  for (const key of ['2710', 'company:fixture-id']) {
    const html = renderToStaticMarkup(React.createElement(AccountSearchSelect, {
      name: 'konto', defaultValue: key, required: true
    }, option('', 'Izaberite konto'), React.createElement(React.Fragment, {}, option(key, '2710 — Ulazni PDV'))));
    assert.match(html, /role="combobox"/);
    assert.match(html, /value="2710 — Ulazni PDV"/);
    assert.match(html, new RegExp(`<option value="${key}" selected=""`));
    assert.match(html, /<select[^>]*name="konto"/);
    assert.doesNotMatch(html, /<input[^>]*name="konto"/);
    assert.match(html, /<input[^>]*required=""/);
  }
});
test('optional filters and disabled account selectors retain their existing semantics', () => {
  const filter = renderToStaticMarkup(React.createElement(AccountSearchSelect, { name: 'konto', defaultValue: 'ALL' }, option('ALL', 'Sva konta'), option('2710', '2710 — PDV')));
  assert.match(filter, /value="Sva konta"/);
  assert.match(filter, /<option value="ALL" selected=""/);
  const disabled = renderToStaticMarkup(React.createElement(AccountSearchSelect, { name: 'konto', disabled: true }, option('', '-')));
  assert.match(disabled, /<input[^>]*disabled=""/);
  assert.match(disabled, /<select[^>]*disabled=""/);
});
