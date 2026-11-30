import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addSaved, checkGoal, goalProgress, monthsLeft, sortGoals } from '../src/lib/goals.js';

test('maanden om te sparen', () => {
  assert.equal(monthsLeft('2027-07-01', '2026-11-30'), 8); // nov t.e.m. juni
  assert.equal(monthsLeft('2026-12-01', '2026-11-30'), 1);
  assert.equal(monthsLeft('2026-11-01', '2026-11-30'), 1); // deze maand: minstens 1
  assert.equal(monthsLeft(null, '2026-11-30'), null);
});

test('voortgang van een doel', () => {
  const p = goalProgress({ target_cents: 150000, saved_cents: 30000, deadline: '2027-07-01' }, '2026-11-30');
  assert.equal(p.pct, 20);
  assert.equal(p.left, 120000);
  assert.equal(p.done, false);
  assert.equal(p.perMonth, 15000); // 1200 euro over 8 maanden
  const q = goalProgress({ target_cents: 100000, saved_cents: 10000, deadline: '2027-04-01' }, '2026-12-05');
  assert.equal(q.perMonth, 22500); // 900 / 4 = 225
  const r = goalProgress({ target_cents: 100000, saved_cents: 0, deadline: '2027-02-01' }, '2026-11-30');
  assert.equal(r.perMonth, 33400); // 333,33 naar boven afgerond
});

test('doel bereikt en te laat', () => {
  const done = goalProgress({ target_cents: 1000, saved_cents: 1500 }, '2026-11-30');
  assert.equal(done.done, true);
  assert.equal(done.ratio, 1);
  assert.equal(done.left, 0);
  const late = goalProgress({ target_cents: 1000, saved_cents: 500, deadline: '2026-10-01' }, '2026-11-30');
  assert.equal(late.late, true);
  assert.equal(late.perMonth, null);
  const free = goalProgress({ target_cents: 1000, saved_cents: 0 }, '2026-11-30');
  assert.equal(free.perMonth, null);
});

test('volgorde, geld erbij en controle', () => {
  const t = '2026-11-30';
  const list = sortGoals([
    { id: 'a', target_cents: 100, saved_cents: 100 },
    { id: 'b', target_cents: 100, saved_cents: 0 },
    { id: 'c', target_cents: 100, saved_cents: 0, deadline: '2027-03-01' },
  ], t);
  assert.deepEqual(list.map((g) => g.id), ['c', 'b', 'a']);
  assert.equal(addSaved({ saved_cents: 500 }, -800), 0);
  assert.equal(addSaved({ saved_cents: 500 }, 250), 750);
  assert.match(checkGoal({ name: ' ', target_cents: 100 }), /naam/);
  assert.match(checkGoal({ name: 'Vakantie', target_cents: 0 }), /Hoeveel/);
  assert.equal(checkGoal({ name: 'Vakantie', target_cents: 150000 }), '');
});
