import { test } from 'node:test';
import assert from 'node:assert/strict';
import { budgetLevel, budgetAlerts, crossedAlerts, alertText, alertKey } from '../src/lib/budgetalert.js';
import { money } from '../src/lib/format.js';

test('budgetLevel: vanaf 80% bijna, boven 100% over', () => {
  assert.equal(budgetLevel(0, 0), null);
  assert.equal(budgetLevel(5000, 0), null);
  assert.equal(budgetLevel(7900, 10000), null);
  assert.equal(budgetLevel(8000, 10000), 'bijna');
  assert.equal(budgetLevel(10000, 10000), 'bijna');
  assert.equal(budgetLevel(10001, 10000), 'over');
});

test('budgetAlerts: over eerst, dan bijna; zonder budget geen melding', () => {
  const a = budgetAlerts({ voeding: 45000, resto: 12000, kledij: 9000, auto: 99999 }, { voeding: 50000, resto: 10000, kledij: 20000 });
  assert.deepEqual(a.map((x) => [x.id, x.level]), [['resto', 'over'], ['voeding', 'bijna']]);
  assert.equal(a[1].left, 5000);
});

test('crossedAlerts: alleen als een grens nu pas gehaald wordt', () => {
  const b = { voeding: 50000 };
  assert.deepEqual(crossedAlerts({ voeding: 30000 }, { voeding: 35000 }, b), []);
  assert.deepEqual(crossedAlerts({ voeding: 35000 }, { voeding: 41000 }, b).map((x) => x.level), ['bijna']);
  assert.deepEqual(crossedAlerts({ voeding: 41000 }, { voeding: 42000 }, b), []);
  assert.deepEqual(crossedAlerts({ voeding: 42000 }, { voeding: 52000 }, b).map((x) => x.level), ['over']);
  assert.deepEqual(crossedAlerts({ voeding: 52000 }, { voeding: 53000 }, b), []);
  assert.deepEqual(crossedAlerts({}, { voeding: 60000 }, b).map((x) => x.level), ['over']);
});

test('alertText en alertKey', () => {
  const [over, bijna] = budgetAlerts({ voeding: 45000, resto: 12000 }, { voeding: 50000, resto: 10000 });
  assert.match(alertText(bijna, 'Boodschappen', money), /^Boodschappen: nog €\s?50 van €\s?500$/);
  assert.match(alertText(over, 'Restaurant', money), /^Restaurant: €\s?20 over het budget$/);
  assert.equal(alertText({ level: 'bijna', left: 0, max: 100 }, 'X', money), 'X: budget is op');
  assert.equal(alertKey([bijna, over]), 'resto:over,voeding:bijna');
});
