import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand } from '../src/lib/commands.js';
import { answerQuestion, findPeriod, sayMoney } from '../src/lib/questions.js';

const T = '2026-11-30'; // een maandag
const ask = (s, o = {}) => parseCommand(s, { today: T, ...o });

test('vragen over uitgaven herkennen', () => {
  const q = ask('hoeveel gaf ik deze maand uit aan eten?');
  assert.equal(q.kind, 'vraag');
  assert.equal(q.topic, 'uit');
  assert.deepEqual(q.cats, ['boodschappen', 'uit_eten']);
  assert.equal(q.period.month, '2026-11');

  assert.deepEqual(ask('hoeveel hebben we uitgegeven op restaurant').cats, ['uit_eten']);
  assert.deepEqual(ask('hoeveel ging er vorige maand naar de auto').cats, ['auto']);
  assert.equal(ask('hoeveel ging er vorige maand naar de auto').period.month, '2026-10');
  assert.equal(ask('wat heb ik bij Colruyt uitgegeven').term, 'colruyt');
  assert.equal(ask('hoeveel gaf ik uit deze week').period.from, '2026-11-30');
  assert.equal(ask('hoeveel gaf ik uit vorige week').period.from, '2026-11-23');
  assert.equal(ask('hoeveel gaf ik dit jaar uit aan kleren').period.kind, 'jaar');
  assert.equal(ask('hoeveel gaf ik uit in oktober').period.month, '2026-10');
  assert.equal(ask('hoeveel gaf ik uit in december').period.month, '2025-12');
  assert.equal(ask('hoeveel heb ik op de zaak uitgegeven aan houtskool').book, 'zaak');
  assert.equal(ask('hoeveel heb ik op de zaak uitgegeven', { allowZaak: false }).book, 'gezin');
});

test('andere vragen herkennen', () => {
  const topic = (s) => ask(s)?.topic;
  assert.equal(topic('hoeveel budget heb ik nog voor boodschappen'), 'budget');
  assert.deepEqual(ask('hoeveel budget heb ik nog voor boodschappen').cats, ['boodschappen']);
  assert.equal(topic('hoeveel mag ik nog uitgeven'), 'budget');
  assert.equal(topic('hoeveel staat er op de rekening'), 'saldo');
  assert.equal(topic('wat is mijn saldo'), 'saldo');
  assert.equal(topic('wat moet er nog betaald worden'), 'komtnog');
  assert.equal(topic('welke vaste kosten komen nog'), 'komtnog');
  assert.equal(topic('wat was de grootste uitgave deze maand'), 'grootste');
  assert.equal(topic('waar ging het meeste geld naartoe'), 'grootste');
  assert.equal(topic('hoeveel kwam er binnen deze maand'), 'in');
  assert.equal(topic('wat staat er op de lijst'), 'lijst');
  assert.equal(topic('wat moeten we nog kopen'), 'lijst');
  assert.equal(topic('wat is er op'), 'voorraad');
  assert.equal(topic('welke klusjes moeten nog gebeuren'), 'klusjes');
  const m = ask('wat eten we morgen');
  assert.equal(m.topic, 'menu');
  assert.equal(m.date, '2026-12-01');
  assert.equal(ask('wat eten we vanavond').date, T);
});

test('gewone opdrachten blijven werken', () => {
  assert.equal(ask('25 euro tanken').kind, 'geld');
  assert.equal(ask('melk en eieren op de lijst').kind, 'lijst');
  assert.equal(ask('de koffie is op').kind, 'voorraad');
  assert.equal(ask('vrijdag eten we lasagne').kind, 'menu');
  assert.equal(ask('wat eten we vrijdag lasagne').kind, 'menu');
  assert.equal(ask('zaterdag om 10 uur zwemles').kind, 'agenda');
  assert.equal(ask('klusje: lamp vervangen in de gang').kind, 'klus');
  assert.equal(ask('zet melk op de lijst?').kind, 'lijst');
});

test('schermen openen met de stem', () => {
  const go = (s, o) => { const c = ask(s, o); return c?.kind === 'ga' ? [c.to, c.tab, c.book].filter(Boolean).join(':') : null; };
  assert.equal(go('open de budgetten'), 'budgetten');
  assert.equal(go('toon de grafiek'), 'grafiek');
  assert.equal(go('ga naar de klusjes'), 'lijst:klusjes');
  assert.equal(go('open de boodschappenlijst'), 'lijst:boodschappen');
  assert.equal(go('toon het weekmenu'), 'keuken:menu');
  assert.equal(go('open de recepten'), 'keuken:recepten');
  assert.equal(go('ga naar de zaak'), 'overzicht:zaak');
  assert.equal(go('ga naar de zaak', { allowZaak: false }), null);
  assert.equal(go('open de agenda'), 'agenda');
});

test('periode en bedragen uitspreken', () => {
  assert.equal(findPeriod('', T).label, 'deze maand');
  assert.equal(findPeriod('vandaag', T).from, T);
  assert.equal(findPeriod('gisteren', T).from, '2026-11-29');
  assert.equal(sayMoney(31240), '312 euro 40');
  assert.equal(sayMoney(500), '5 euro');
});

// Een nepdatabase voor de antwoorden.
function fakeStore({ entries = [], budgets = [], balances = [] } = {}) {
  return {
    async listEntries(_hid, from, to) { return entries.filter((e) => e.date >= from && e.date <= to); },
    async listBudgets() { return budgets; },
    async listBalances() { return balances; },
  };
}
const E = (date, amount, category, note = null, type = 'uit', book = 'gezin') => ({ id: date + note + amount, date, amount_cents: amount * 100, category, note, type, book });
const entries = [
  E('2026-11-03', 120, 'boodschappen', 'Colruyt'),
  E('2026-11-10', 80, 'boodschappen', 'Delhaize'),
  E('2026-11-12', 45, 'uit_eten', 'Pizza'),
  E('2026-11-20', 60, 'auto', 'Tanken'),
  E('2026-11-25', 3000, 'loon', 'Loon', 'in'),
  E('2026-10-05', 150, 'boodschappen', 'Colruyt'),
  E('2026-10-15', 900, 'wonen', 'Woonkrediet'),
  E('2026-09-15', 900, 'wonen', 'Woonkrediet'),
  E('2026-11-15', 200, 'bbq_materiaal', 'Houtskool', 'uit', 'zaak'),
];
const ctx = (extra = {}) => ({ store: fakeStore({ entries, ...extra }), hid: 'h', today: T, ...extra });

test('antwoord: uitgaven aan eten deze maand', async () => {
  const a = await answerQuestion(ask('hoeveel gaf ik deze maand uit aan eten?'), ctx());
  assert.equal(a.big, sayMoneyFmt(24500));
  assert.match(a.say, /245 euro uit aan boodschappen en uit eten/);
  assert.match(a.say, /Dat is al meer dan vorige maand, toen was het 150 euro/);
});

test('antwoord: bij een winkel', async () => {
  const a = await answerQuestion(ask('hoeveel gaf ik uit bij colruyt'), ctx());
  assert.match(a.say, /120 euro uit bij Colruyt/);
  const none = await answerQuestion(ask('hoeveel gaf ik uit bij ikea'), ctx());
  assert.match(none.say, /deze maand gaf je nog niets uit aan wonen/i);
});

test('antwoord: budget', async () => {
  const a = await answerQuestion(ask('hoeveel budget heb ik nog voor boodschappen'), ctx({ budgets: [{ book: 'gezin', category: 'boodschappen', amount_cents: 40000 }] }));
  assert.match(a.say, /nog 200 euro over, van 400 euro/);
  const all = await answerQuestion(ask('hoeveel mag ik nog uitgeven'), ctx({ budgets: [{ book: 'gezin', category: 'boodschappen', amount_cents: 15000 }, { book: 'gezin', category: 'auto', amount_cents: 10000 }] }));
  assert.match(all.say, /Over budget: boodschappen met 50 euro/);
  const none = await answerQuestion(ask('hoeveel mag ik nog uitgeven'), ctx());
  assert.match(none.say, /nog 2695 euro te besteden/);
});

test('antwoord: rekening, komt nog, grootste, inkomsten, zaak', async () => {
  const s = await answerQuestion(ask('hoeveel staat er op de rekening'), ctx({ balances: [{ book: 'gezin', as_of: '2026-11-19', amount_cents: 100000 }] }));
  assert.match(s.say, /3940 euro/); // 1000 - 60 + 3000
  const k = await answerQuestion(ask('wat moet er nog betaald worden'), ctx());
  assert.match(k.say, /woonkrediet 900 euro/);
  const g = await answerQuestion(ask('waar ging het meeste geld naartoe'), ctx());
  assert.match(g.say, /naar boodschappen: 200 euro/);
  const i = await answerQuestion(ask('hoeveel kwam er binnen deze maand'), ctx());
  assert.match(i.say, /3000 euro binnen/);
  const z = await answerQuestion(ask('hoeveel gaf ik uit op de zaak'), ctx());
  assert.match(z.say, /200 euro/);
});

test('antwoord: huishouden', async () => {
  const home = {
    shopping: [{ name: 'Melk', done: false }, { name: 'Eieren', qty: '6', done: false }, { name: 'Brood', done: true }],
    pantry: [{ name: 'Koffie', status: 'op' }, { name: 'Rijst', status: 'bijna' }, { name: 'Pasta', status: 'ok' }],
    menu: [{ date: '2026-12-01', meal: 'Lasagne', slot: 'avond' }],
    chores: [{ title: 'Lamp vervangen', done: false, planned_date: '2026-11-28' }, { title: 'Dakgoot', done: true }],
  };
  assert.match((await answerQuestion(ask('wat staat er op de lijst'), ctx({ home }))).say, /melk en 6 eieren/);
  assert.match((await answerQuestion(ask('wat is er op'), ctx({ home }))).say, /Op: koffie\. Bijna op: rijst/);
  assert.match((await answerQuestion(ask('wat eten we morgen'), ctx({ home }))).say, /lasagne/);
  assert.match((await answerQuestion(ask('wat eten we vanavond'), ctx({ home }))).say, /nog niets/);
  assert.match((await answerQuestion(ask('welke klusjes moeten nog gebeuren'), ctx({ home }))).say, /1 klusje open: lamp vervangen\. Eén is te laat/);
});

function sayMoneyFmt(c) { return new Intl.NumberFormat('nl-BE', { style: 'currency', currency: 'EUR' }).format(c / 100); }
