import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanLink, cleanName, groupWishes, linkLabel, people, samePerson, wishLine } from '../src/lib/wishes.js';
import { money } from '../src/lib/format.js';

const W = [
  { id: 1, person: 'Jonas', title: 'Lego', bought: false, created_at: '2026-01-02' },
  { id: 2, person: 'jonas ', title: 'Voetbal', bought: false, created_at: '2026-03-01' },
  { id: 3, person: 'Oma', title: 'Sjaal', bought: true, bought_at: '2026-05-01', created_at: '2026-02-01' },
];

test('namen opkuisen en vergelijken', () => {
  assert.equal(cleanName('  tante   els '), 'Tante els');
  assert.equal(cleanName(''), '');
  assert.ok(samePerson('Jonas', 'jonas '));
  assert.ok(!samePerson('Jonas', 'Jona'));
});

test('iedereen: gezinsleden plus wie al een wens heeft, zonder dubbels', () => {
  assert.deepEqual(people(W, ['Bert', 'jonas']), ['Bert', 'Jonas', 'Oma']);
});

test('per persoon: open (nieuwste eerst) en gekocht apart', () => {
  const g = groupWishes(W, ['Bert', 'Jonas', 'Oma']);
  assert.deepEqual(g.map((x) => x.name), ['Jonas', 'Oma']); // Bert heeft nog niets
  assert.deepEqual(g[0].open.map((x) => x.title), ['Voetbal', 'Lego']);
  assert.deepEqual(g[1].bought.map((x) => x.title), ['Sjaal']);
  assert.deepEqual(groupWishes(W, ['Bert'], ['Bert']).map((x) => x.name), ['Bert']);
});

test('links', () => {
  assert.equal(cleanLink('bol.com/p/123'), 'https://bol.com/p/123');
  assert.equal(cleanLink('https://www.coolblue.be/nl/product/1'), 'https://www.coolblue.be/nl/product/1');
  assert.equal(cleanLink('maat 128'), null);
  assert.equal(cleanLink('javascript:alert(1)'), null);
  assert.equal(cleanLink(''), null);
  assert.equal(linkLabel('https://www.bol.com/nl/p/1'), 'bol.com');
});

test('regel onder een wens', () => {
  assert.equal(wishLine({ price_cents: 2500, link: 'https://www.bol.com/x', note: 'blauw' }, money).replace(/\s/g, ' '), '± € 25 · bol.com · blauw');
  assert.equal(wishLine({}, money), '');
});
