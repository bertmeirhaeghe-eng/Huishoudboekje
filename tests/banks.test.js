import test from 'node:test';
import assert from 'node:assert/strict';
import { sortBanks, filterBanks, initials, popularRank } from '../src/lib/banks.js';

const LIST = [
  { name: 'Aion', country: 'BE' },
  { name: 'Crelan', country: 'BE' },
  { name: 'KBC', country: 'BE' },
  { name: 'BNP Paribas Fortis', country: 'BE' },
  { name: 'Belfius', country: 'BE' },
  { name: 'Crelan', country: 'BE' },
  { name: 'Triodos', country: 'BE' },
  { name: 'KBC Brussels', country: 'BE' },
  { name: 'ING', country: 'BE' },
];

test('gekende banken eerst, dubbels weg, rest alfabetisch', () => {
  const names = sortBanks(LIST).map((b) => b.name);
  assert.deepEqual(names, ['KBC', 'KBC Brussels', 'Belfius', 'BNP Paribas Fortis', 'ING', 'Crelan', 'Aion', 'Triodos']);
});

test('zoeken zonder hoofdletters of leestekens', () => {
  const s = sortBanks(LIST);
  assert.deepEqual(filterBanks(s, 'bnp').map((b) => b.name), ['BNP Paribas Fortis']);
  assert.deepEqual(filterBanks(s, '  crélan ').map((b) => b.name), ['Crelan']);
  assert.deepEqual(filterBanks(s, 'kbc bru').map((b) => b.name), ['KBC Brussels']);
  assert.equal(filterBanks(s, '').length, s.length);
  assert.equal(filterBanks(s, 'xyz').length, 0);
});

test('twee letters als er geen logo is', () => {
  assert.equal(initials('BNP Paribas Fortis'), 'BP');
  assert.equal(initials('Argenta'), 'AR');
  assert.equal(initials(''), '?');
  assert.equal(popularRank('Hello bank!'), popularRank('hello bank'));
  assert.equal(popularRank('Ingenieursbank'), -1);
});
