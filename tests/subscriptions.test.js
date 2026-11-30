import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSubscriptions, looseKey, sortSubscriptions } from '../src/lib/subscriptions.js';

let n = 0;
const uit = (date, cents, note, category = 'abonnement') => ({ id: ++n, type: 'uit', book: 'gezin', date, amount_cents: cents, note, category });
const monthly = (note, cents, months, day = 12, category) => months.map((m) => uit(`${m}-${String(day).padStart(2, '0')}`, cents, note, category));
const TODAY = '2026-11-30';
const M = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];

test('Netflix elke maand: abonnement met maand- en jaarbedrag', () => {
  const [s] = findSubscriptions(monthly('NETFLIX.COM', 1799, M), { today: TODAY });
  assert.equal(s.period, 'maand');
  assert.equal(s.kind, 'abonnement');
  assert.equal(s.per_month_cents, 1799);
  assert.equal(s.per_year_cents, 21588);
  assert.equal(s.next, '2026-12-12');
  assert.equal(s.active, true);
});

test('wisselende referentienummers in de omschrijving maken niet uit', () => {
  const list = M.map((m, i) => uit(`${m}-03`, 1099, `Spotify P${3000 + i * 17} Stockholm`));
  assert.equal(findSubscriptions(list, { today: TODAY }).length, 1);
  assert.equal(looseKey('Spotify P3017 Stockholm'), looseKey('Spotify P3122 Stockholm'));
});

test('twee leningen met elk een dossiernummer blijven apart, als vaste last', () => {
  const list = [...monthly('Afbetaling krediet: DOSSIERNUMMER : 103863433040', 62224, M, 30, 'wonen'), ...monthly('Afbetaling krediet: DOSSIERNUMMER : 103863432939', 117217, M, 30, 'wonen')];
  const r = findSubscriptions(list, { today: TODAY });
  assert.equal(r.length, 2);
  assert.deepEqual(r.map((s) => s.kind), ['vast', 'vast']);
  assert.deepEqual(r.map((s) => s.amount_cents), [117217, 62224]);
});

test('boodschappen met wisselende bedragen zijn geen abonnement', () => {
  const list = ['2026-10-03', '2026-10-10', '2026-10-17', '2026-10-24', '2026-10-31', '2026-11-07'].map((d, i) => uit(d, 4000 + i * 900, 'COLRUYT WAREGEM', 'boodschappen'));
  assert.equal(findSubscriptions(list, { today: TODAY }).length, 0);
});

test('twee keer ongeveer hetzelfde bedrag tanken is geen abonnement, twee keer exact wel', () => {
  assert.equal(findSubscriptions([uit('2026-10-04', 6020, 'Q8 Kortrijk', 'auto'), uit('2026-11-03', 6210, 'Q8 Kortrijk', 'auto')], { today: TODAY }).length, 0);
  assert.equal(findSubscriptions([uit('2026-10-04', 999, 'Disney Plus'), uit('2026-11-04', 999, 'Disney Plus')], { today: TODAY }).length, 1);
});

test('jaarabonnement: per maand een twaalfde', () => {
  const [s] = findSubscriptions([uit('2024-12-01', 6000, 'Pro League app'), uit('2025-12-01', 6000, 'Pro League app')], { today: '2026-11-15' });
  assert.equal(s.period, 'jaar');
  assert.equal(s.per_month_cents, 500);
  assert.equal(s.next, '2026-12-01');
  assert.equal(s.active, true);
});

test('prijsstijging en nieuw abonnement worden gemarkeerd', () => {
  const [s] = findSubscriptions([uit('2026-07-12', 1799, 'Netflix'), uit('2026-08-12', 1799, 'Netflix'), uit('2026-09-12', 1999, 'Netflix'), uit('2026-10-12', 1999, 'Netflix')], { today: TODAY });
  assert.deepEqual([s.rise.from, s.rise.to, s.rise.since], [1799, 1999, '2026-09-12']);
  const [nw] = findSubscriptions([uit('2026-10-20', 499, 'Apple.com/bill'), uit('2026-11-20', 499, 'Apple.com/bill')], { today: TODAY });
  assert.equal(nw.isNew, true);
});

test('lang niet meer betaald: gestopt; spaarrekening en loon naar privé tellen niet', () => {
  const [s] = findSubscriptions(monthly('Basic-Fit', 2499, ['2026-01', '2026-02', '2026-03']), { today: TODAY });
  assert.equal(s.active, false);
  assert.equal(findSubscriptions(monthly('Naar spaarrekening', 20000, M), { today: TODAY }).length, 0);
  assert.equal(findSubscriptions(monthly('Loon Bert', 300000, M, 25, 'loon_prive'), { today: TODAY }).length, 0);
});

test('groepen en totalen: opzeggen, houden, geen abonnement en opgezegd', () => {
  const list = findSubscriptions([
    ...monthly('Netflix', 1999, M),
    ...monthly('Telenet', 6500, M),
    ...monthly('Huur garage', 8000, M, 1),
    ...monthly('Disney Plus', 999, ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09']),
  ], { today: TODAY });
  const id = (note) => list.find((s) => s.note === note).id;
  const r = sortSubscriptions(list, {
    [id('Netflix')]: { choice: 'opzeggen', at: '2026-11-20' },
    [id('Telenet')]: { choice: 'geen', at: '2026-11-20' },
    [id('Disney Plus')]: { choice: 'opzeggen', at: '2026-09-15' },
  }, TODAY);
  assert.deepEqual(r.opzeggen.map((s) => s.note), ['Netflix']);
  assert.deepEqual(r.vast.map((s) => s.note), ['Huur garage']);
  assert.deepEqual(r.verborgen.map((s) => s.note), ['Telenet']);
  assert.deepEqual(r.opgezegd.map((s) => s.note), ['Disney Plus']);
  assert.equal(r.perMonth, 1999 + 8000);
  assert.equal(r.saved, 999 * 12);
});

test('jaarlijkse verzekering met indexering wordt ook met twee betalingen herkend', () => {
  const [s] = findSubscriptions([uit('2025-02-14', 42000, 'Ethias familiale', 'verzekering'), uit('2026-02-14', 44100, 'Ethias familiale', 'verzekering')], { today: TODAY });
  assert.equal(s.period, 'jaar');
  assert.equal(s.kind, 'vast');
  assert.equal(s.per_month_cents, 3675);
});
