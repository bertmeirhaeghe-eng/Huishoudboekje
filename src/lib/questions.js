// Vragen en snelle opdrachten met de stem: "hoeveel gaf ik deze maand uit aan eten?",
// "hoeveel budget heb ik nog?", "wat staat er op de lijst?", "open de grafiek".
// Alles wordt op het toestel begrepen en berekend, zonder AI en zonder kosten.

import { category, categoriesFor } from './categories.js';
import { monthLabel, money, shiftMonth, todayISO } from './format.js';
import { budgetMonth } from './stats.js';
import { expectedPayments } from './recurring.js';
import { findRule } from './voice.js';
import { mealFor } from './kitchen.js';

const W = (s) => `(?<![a-zà-ÿ])(?:${s})(?![a-zà-ÿ])`;
const has = (text, s) => new RegExp(W(s)).test(text);
const MONTHS = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const DAYS = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];

function addDays(iso, n) {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return todayISO(d);
}
const lastDay = (month) => { const [y, m] = month.split('-').map(Number); return `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`; };

// ───────────── Periode ─────────────

// "vandaag", "deze week", "vorige maand", "in oktober", "dit jaar"… Standaard: deze maand.
export function findPeriod(text, today = todayISO()) {
  const month = today.slice(0, 7);
  const year = Number(today.slice(0, 4));
  const monday = (iso) => { const d = new Date(iso + 'T12:00:00'); return addDays(iso, -((d.getDay() + 6) % 7)); };
  const asMonth = (m, label) => ({ kind: 'maand', month: m, from: `${m}-01`, to: lastDay(m), label });
  let m;
  if (has(text, 'vandaag')) return { kind: 'dag', from: today, to: today, label: 'vandaag' };
  if (has(text, 'eergisteren')) { const d = addDays(today, -2); return { kind: 'dag', from: d, to: d, label: 'eergisteren' }; }
  if (has(text, 'gisteren')) { const d = addDays(today, -1); return { kind: 'dag', from: d, to: d, label: 'gisteren' }; }
  if (has(text, '(?:vorige|verleden|afgelopen)\\s+week')) { const mo = addDays(monday(today), -7); return { kind: 'week', from: mo, to: addDays(mo, 6), label: 'vorige week' }; }
  if (has(text, 'deze week|die week|van de week|dees week')) return { kind: 'week', from: monday(today), to: today, label: 'deze week' };
  if (has(text, '(?:vorige|verleden|afgelopen)\\s+maand')) return asMonth(shiftMonth(month, -1), 'vorige maand');
  if (has(text, '(?:vorig|verleden|afgelopen)\\s+jaar')) return { kind: 'jaar', year: year - 1, from: `${year - 1}-01-01`, to: `${year - 1}-12-31`, label: `in ${year - 1}` };
  if (has(text, 'dit jaar|het jaar|heel het jaar|dat jaar|jaar')) return { kind: 'jaar', year, from: `${year}-01-01`, to: today, label: 'dit jaar' };
  if ((m = text.match(new RegExp(W('(' + MONTHS.join('|') + ')(?:\\s+(20\\d\\d))?'))))) {
    const idx = MONTHS.indexOf(m[1]);
    let y = m[2] ? Number(m[2]) : year;
    if (!m[2] && idx + 1 > Number(month.slice(5))) y -= 1; // "in december" in november = vorig jaar
    const key = `${y}-${String(idx + 1).padStart(2, '0')}`;
    return asMonth(key, key === month ? 'deze maand' : `in ${monthLabel(key).replace(' ' + year, '')}`);
  }
  return asMonth(month, 'deze maand');
}

// ───────────── Categorieën in een vraag ─────────────

// Woorden die mensen gebruiken voor een hele categorie. "Eten" is boodschappen én uit eten.
const QCATS = [
  { words: '(?:aan|voor|met|op)\\s+uit\\s+eten|uit eten gaan|restaurant(?:s)?|resto(?:\'s)?|op restaurant|frituur|frietkot|take-?away|afhaal', gezin: ['uit_eten'], zaak: ['resto_klant'] },
  { words: 'eten|voeding|eten en drinken', gezin: ['boodschappen', 'uit_eten'], zaak: ['ingredienten', 'resto_klant'] },
  { words: 'boodschappen|supermarkt|winkel(?:en)?', gezin: ['boodschappen'], zaak: ['ingredienten'] },
  { words: 'auto|tanken|benzine|diesel|brandstof|de wagen|auto en tanken', gezin: ['auto'], zaak: ['auto_zaak'] },
  { words: 'wonen|energie|huis|elektriciteit|stroom|gas|verwarming', gezin: ['wonen'] },
  { words: 'kinderen|de kinderen|de kids|kids|school', gezin: ['kinderen'] },
  { words: 'vrije tijd|ontspanning|uitstappen|hobby(?:\'s)?|sport', gezin: ['vrije_tijd'] },
  { words: 'gezondheid|dokter|apotheek|medicijnen', gezin: ['gezondheid'] },
  { words: 'kleding|kleren|schoenen', gezin: ['kleding'] },
  { words: 'verzekering(?:en)?', gezin: ['verzekering'] },
  { words: 'abonnement(?:en)?|streaming', gezin: ['abonnement'], zaak: ['telefoon'] },
  { words: 'cadeau(?:s|tjes)?|geschenk(?:en)?|kado(?:\'s)?', gezin: ['cadeaus'] },
  { words: 'it|it-materiaal|computer(?:s)?|laptop(?:s)?', zaak: ['it_materiaal'] },
  { words: 'bbq|barbecue|bbq-materiaal|houtskool', zaak: ['bbq_materiaal'] },
  { words: 'opleiding(?:en)?|cursus(?:sen)?', zaak: ['opleiding'] },
  { words: 'telefoon|internet|gsm', zaak: ['telefoon'], gezin: ['abonnement'] },
  { words: 'boekhouder', zaak: ['boekhouder'] },
];

export function findCategories(text, book = 'gezin') {
  for (const q of QCATS) {
    const cats = q[book];
    if (cats && has(text, q.words)) return cats;
  }
  return null;
}

// Wat na "bij" of "aan" komt, voor als het geen categorie is: "bij Colruyt", "aan pampers".
const TERM_STOP = new Set(['de', 'het', 'een', 'ons', 'onze', 'mijn', 'deze', 'die', 'dit', 'vorige', 'verleden', 'afgelopen', 'in', 'op', 'uit', 'uitgegeven', 'betaald', 'gespendeerd', 'maand', 'week', 'jaar', 'vandaag', 'gisteren', 'eergisteren', 'zaak', 'gezin', 'al', 'nog', 'totaal', 'in totaal', 'en']);
function findTerm(text) {
  const m = text.match(new RegExp(W('(?:bij|aan|voor|in)\\s+(?:de\\s+|het\\s+)?([a-zà-ÿ0-9&\'-]+(?:\\s+[a-zà-ÿ0-9&\'-]+)?)')));
  if (!m) return null;
  const words = m[1].split(' ').filter((w) => !TERM_STOP.has(w) && !MONTHS.includes(w) && !DAYS.includes(w));
  const t = words[0] || '';
  return t.length >= 3 ? t : null;
}

// ───────────── Vraag herkennen ─────────────

const ASK = W('hoeveel|wat|welke|welk|waar|waaraan|waarvoor|hoe|staat|staan|is er|zijn er|heb ik|hebben we|heb je|mag ik|mogen we|kan ik|kunnen we|wanneer|zeg eens|vertel');
const OPEN = W('open|toon|toon me|laat\\s+(?:me\\s+)?(?:\\S+\\s+){0,4}zien|ga naar|ga|naar|breng me naar|navigeer naar|wissel naar|schakel naar');
const EURO = /(?:€|\beuro\b|\beur\b)\s*|\d+\s*(?:euro|eur|€)/;

// Schermen waar je met "open …" naartoe kan.
const SCREENS = [
  { words: 'budget(?:ten)?', to: 'budgetten', label: 'Budgetten' },
  { words: 'grafiek(?:en)?', to: 'grafiek', label: 'Grafiek' },
  { words: 'inzicht(?:en)?|analyse', to: 'inzichten', label: 'Inzichten' },
  { words: 'klus(?:je|jes|sen)?(?:lijst)?', to: 'lijst', tab: 'klusjes', label: 'Klusjes' },
  { words: 'voorraad(?:kast)?|de kast', to: 'lijst', tab: 'voorraad', label: 'Voorraad' },
  { words: '(?:boodschappen)?lijst(?:je)?|boodschappen|winkellijst(?:je)?', to: 'lijst', tab: 'boodschappen', label: 'Boodschappenlijst' },
  { words: 'recept(?:en)?', to: 'keuken', tab: 'recepten', label: 'Recepten' },
  { words: '(?:week)?menu|keuken', to: 'keuken', tab: 'menu', label: 'Weekmenu' },
  { words: 'weekbord|bord', to: 'bord', label: 'Weekbord' },
  { words: 'agenda|kalender', to: 'agenda', label: 'Agenda' },
  { words: 'bank(?:bestand)?|importeren|import', to: 'import', label: 'Bank importeren' },
  { words: 'privé of zaak|prive of zaak', to: 'privezaak', label: 'Privé of zaak?' },
  { words: 'instellingen|meer', to: 'meer', label: 'Meer' },
  { words: 'het boekje van de zaak|de zaak|zaak(?:boekje)?', to: 'overzicht', book: 'zaak', label: 'Zaak' },
  { words: 'het boekje van het gezin|het gezin|gezin(?:sboekje)?', to: 'overzicht', book: 'gezin', label: 'Gezin' },
  { words: 'overzicht|geld|uitgaven|startscherm|begin', to: 'overzicht', label: 'Overzicht' },
];

// Geeft { kind: 'ga', … } of { kind: 'vraag', … } terug, of null als het geen vraag of opdracht is.
export function parseQuestion(lower, { today = todayISO(), book = 'gezin', allowZaak = true } = {}) {
  const t = lower.replace(/[?!.,]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return null;

  // "Open de grafiek", "toon de klusjes", "ga naar het boekje van de zaak"
  const open = t.match(new RegExp('^(?:(?:wil je|kan je|kun je|mag ik)\\s+)?(?:eens\\s+)?' + OPEN));
  if (open && !EURO.test(t)) {
    const rest = t.slice(open[0].length);
    for (const s of SCREENS) {
      if (has(rest, s.words)) {
        if (s.book === 'zaak' && !allowZaak) continue;
        return { kind: 'ga', to: s.to, tab: s.tab || null, book: s.book || null, label: s.label, text: lower };
      }
    }
  }

  if (/^(?:zet|voeg|noteer|plan|schrijf|klusje)\b/.test(t)) return null;
  const question = /\?\s*$/.test(lower) || new RegExp('^(?:en\\s+|zeg\\s+(?:me\\s+)?(?:eens\\s+)?|vertel\\s+(?:me\\s+)?(?:eens\\s+)?|weet je\\s+|ik wil weten\\s+)?' + ASK).test(t);
  if (!question) return null;
  // Een bedrag in de zin is een boeking, geen vraag ("wat? 25 euro tanken").
  if (EURO.test(t) && !has(t, 'hoeveel')) return null;

  const zaak = allowZaak && (has(t, 'zaak|vennootschap|bedrijf|firma|zakelijk') || (book === 'zaak' && !has(t, 'gezin|privé|prive|thuis')));
  const b = zaak ? 'zaak' : 'gezin';
  const base = { kind: 'vraag', book: b, text: lower };

  // Huishouden
  if (has(t, 'klus(?:je|jes|sen)?')) return { ...base, topic: 'klusjes' };
  if (has(t, 'lijst(?:je)?|boodschappenlijst(?:je)?|winkellijst(?:je)?') || has(t, '(?:moeten|moet)\\s+(?:we|ik)\\s+(?:nog\\s+)?(?:\\S+\\s+)?kopen|nog\\s+kopen|nog\\s+halen')) return { ...base, topic: 'lijst' };
  if (has(t, 'eten we|koken we|op het menu|(?:week)?menu|avondeten|middageten|wat eten')) {
    // "Wat eten we vrijdag? Lasagne" is geen vraag maar een maaltijd voor het menu.
    const rest = t.replace(new RegExp(W("wat|eten|koken|we|wij|er|staat|is|op|het|de|(?:week)?menu|voor|vandaag|vanavond|vanmiddag|morgen(?:avond|middag)?|overmorgen|deze|volgende|komende|week|avond|middag|'s|s|avonds|middags|avondeten|middageten|lunch|en|nu|dan|zeg|eens|me|vertel|" + DAYS.join('|')), 'g'), ' ').trim();
    if (rest) return null;
    const p = findDayAhead(t, today);
    return { ...base, topic: 'menu', date: p.date, dayLabel: p.label, slot: has(t, "middag|'s middags|s middags|lunch|middageten") ? 'middag' : 'avond' };
  }

  // Geld
  const period = findPeriod(t, today);
  if (has(t, 'rekening|saldo|rekeningstand|op de bank|in kas') || has(t, 'hoeveel\\s+geld\\s+(?:heb|hebben|hebt|is er|staat er)')) return { ...base, topic: 'saldo' };
  if (has(t, 'komt nog|komen nog|nog (?:af|afgeschreven|betaald worden|betalen|te betalen)|vaste (?:kosten|betalingen|lasten)|wat moet(?:en)? er nog (?:af|betaald)|nog van de rekening')) return { ...base, topic: 'komtnog' };
  if (has(t, 'budget(?:ten)?|mag ik nog|mogen we nog|kan ik nog|kunnen we nog|nog (?:uitgeven|besteden|te besteden|over)|overschot|blijft er (?:nog )?over')) {
    return { ...base, topic: 'budget', cats: findCategories(t, b), period: findPeriod('', today) };
  }
  if (has(t, 'grootste|duurste|meeste geld|meest|waaraan|waar ging|waar is .* naartoe|waar gaat|waarvoor')) return { ...base, topic: 'grootste', period };
  if (has(t, 'binnen(?:gekomen|gekregen)?|verdiend|verdienden|verdien|inkomsten|inkomen|ontvangen|gekregen|loon')) return { ...base, topic: 'in', period };
  if (has(t, '(?:is|zijn)\\s+(?:er\\s+)?(?:bijna\\s+)?op|raakt op|raken op|bijna op|op aan het raken|voorraad')) return { ...base, topic: 'voorraad' };
  if (has(t, 'uitgegeven|uitgaven|uitgave|gaf|gaven|geef|geven|gespendeerd|betaald|kost(?:te|ten|en)?|opgedaan|gekost') || has(t, 'hoeveel')) {
    const cats = findCategories(t, b);
    return { ...base, topic: 'uit', period, cats, term: cats ? null : findTerm(t) };
  }
  return null;
}

// "Wat eten we morgen / vrijdag / vanavond?"
function findDayAhead(text, today) {
  if (has(text, 'overmorgen')) return { date: addDays(today, 2), label: 'overmorgen' };
  if (has(text, 'morgen(?:avond|middag)?')) return { date: addDays(today, 1), label: 'morgen' };
  const m = text.match(new RegExp(W('(' + DAYS.join('|') + ')')));
  if (m) {
    const now = new Date(today + 'T12:00:00').getDay();
    const diff = (DAYS.indexOf(m[1]) - now + 7) % 7;
    return { date: addDays(today, diff), label: diff === 0 ? 'vandaag' : m[1] };
  }
  return { date: today, label: 'vandaag' };
}

// ───────────── Antwoord ─────────────

// Bedragen zoals je ze uitspreekt: "25 euro 50".
export function sayMoney(cents) {
  const c = Math.round(Math.abs(cents || 0));
  const e = Math.floor(c / 100);
  const r = c % 100;
  return `${cents < 0 ? 'min ' : ''}${e} euro${r ? ` ${r}` : ''}`;
}

const catNames = (ids) => ids.map((id) => category(id).name.toLowerCase());
const joinNl = (list) => (list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} en ${list[list.length - 1]}`);
const inPer = (e, p, earlyDays) => (p.kind === 'maand' ? budgetMonth(e, earlyDays) === p.month : p.kind === 'jaar' ? budgetMonth(e, earlyDays).slice(0, 4) === String(p.year) : e.date >= p.from && e.date <= p.to);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

async function entriesFor(ctx, from, to, book) {
  const list = await ctx.store.listEntries(ctx.hid, addDays(from, -10), to);
  return list.filter((e) => e.book === book);
}

// Berekent het antwoord. ctx: { store, hid, today, earlyDays, home: { shopping, pantry, menu, chores }, hidden }
// Geeft { title, big, say, lines: [{ label, value, cat }], go: { to, tab, book, label } } terug.
export async function answerQuestion(q, ctx) {
  const today = ctx.today || todayISO();
  const earlyDays = ctx.earlyDays || 0;
  const home = ctx.home || {};
  const zaakTxt = q.book === 'zaak' ? ' op de zaak' : '';

  if (q.topic === 'lijst') {
    const open = (home.shopping || []).filter((s) => !s.done);
    if (!open.length) return { title: 'Boodschappenlijst', big: 'Leeg', say: 'De boodschappenlijst is leeg.', lines: [], go: { to: 'lijst', tab: 'boodschappen', label: 'Lijst openen' } };
    const names = open.map((s) => (s.qty ? `${s.qty} ${s.name}` : s.name));
    return {
      title: 'Boodschappenlijst',
      big: `${open.length} ${open.length === 1 ? 'ding' : 'dingen'}`,
      say: `Op de lijst ${open.length === 1 ? 'staat' : 'staan'}: ${joinNl(names.slice(0, 8).map((n) => n.toLowerCase()))}${open.length > 8 ? `, en nog ${open.length - 8} andere` : ''}.`,
      lines: names.slice(0, 12).map((n) => ({ label: n })),
      more: open.length > 12 ? open.length - 12 : 0,
      go: { to: 'lijst', tab: 'boodschappen', label: 'Lijst openen' },
    };
  }

  if (q.topic === 'voorraad') {
    const low = (home.pantry || []).filter((p) => p.status && p.status !== 'ok');
    if (!low.length) return { title: 'Voorraad', big: 'Alles in huis', say: 'Er is niets op of bijna op.', lines: [], go: { to: 'lijst', tab: 'voorraad', label: 'Voorraad openen' } };
    const op = low.filter((p) => p.status === 'op');
    const bijna = low.filter((p) => p.status !== 'op');
    const parts = [];
    if (op.length) parts.push(`op: ${joinNl(op.map((p) => p.name.toLowerCase()))}`);
    if (bijna.length) parts.push(`bijna op: ${joinNl(bijna.map((p) => p.name.toLowerCase()))}`);
    return {
      title: 'Voorraad',
      big: `${low.length} ${low.length === 1 ? 'ding' : 'dingen'}`,
      say: parts.map(cap).join('. ') + '.',
      lines: low.slice(0, 12).map((p) => ({ label: p.name, value: p.status === 'op' ? 'op' : 'bijna op' })),
      go: { to: 'lijst', tab: 'voorraad', label: 'Voorraad openen' },
    };
  }

  if (q.topic === 'menu') {
    const m = mealFor(home.menu || [], q.date, q.slot);
    const when = `${q.dayLabel === 'vandaag' ? (q.slot === 'middag' ? 'deze middag' : 'vanavond') : `${q.dayLabel} ${q.slot === 'middag' ? "'s middags" : "'s avonds"}`}`;
    const go = { to: 'keuken', tab: 'menu', date: q.date, label: 'Weekmenu openen' };
    if (!m) return { title: 'Weekmenu', big: 'Nog niets', say: `Voor ${when} staat er nog niets op het menu.`, lines: [], go };
    return { title: 'Weekmenu', big: m.meal, say: `${cap(when)} eten jullie ${m.meal.toLowerCase()}.`, lines: [], go };
  }

  if (q.topic === 'klusjes') {
    const open = (home.chores || []).filter((c) => !c.done);
    const go = { to: 'lijst', tab: 'klusjes', label: 'Klusjes openen' };
    if (!open.length) return { title: 'Klusjes', big: 'Niets', say: 'Er staan geen klusjes meer open. Goed bezig!', lines: [], go };
    const sorted = [...open].sort((a, b) => String(a.planned_date || '9999').localeCompare(String(b.planned_date || '9999')));
    const late = open.filter((c) => c.planned_date && c.planned_date < today).length;
    return {
      title: 'Klusjes',
      big: `${open.length} open`,
      say: `Er ${open.length === 1 ? 'staat 1 klusje' : `staan ${open.length} klusjes`} open: ${joinNl(sorted.slice(0, 5).map((c) => c.title.toLowerCase()))}${open.length > 5 ? ', en nog andere' : ''}.${late ? ` ${late === 1 ? 'Eén is' : `${late} zijn`} te laat.` : ''}`,
      lines: sorted.slice(0, 10).map((c) => ({ label: c.title, value: c.planned_date ? shortDate(c.planned_date, today) : '' })),
      go,
    };
  }

  if (q.topic === 'saldo') {
    const balances = await ctx.store.listBalances(ctx.hid).catch(() => []);
    const anchor = balances.find((b) => b.book === q.book);
    const go = { to: 'overzicht', book: q.book, label: 'Overzicht openen' };
    if (anchor) {
      const since = (await ctx.store.listEntries(ctx.hid, addDays(anchor.as_of, 1), today)).filter((e) => e.book === q.book);
      const bal = anchor.amount_cents + since.reduce((s, e) => s + (e.type === 'in' ? e.amount_cents : -e.amount_cents), 0);
      return { title: `Rekening${zaakTxt}`, big: money(bal), say: `Op de rekening${zaakTxt} staat nu ongeveer ${sayMoney(bal)}.`, lines: [{ label: `Echte stand op ${shortDate(anchor.as_of, today)}`, value: money(anchor.amount_cents) }, { label: 'Daarna geboekt', value: `${since.length} ${since.length === 1 ? 'boeking' : 'boekingen'}` }], go };
    }
    const p = findPeriod('', today);
    const list = (await entriesFor(ctx, p.from, p.to, q.book)).filter((e) => inPer(e, p, earlyDays));
    const inc = list.filter((e) => e.type === 'in').reduce((s, e) => s + e.amount_cents, 0);
    const out = list.filter((e) => e.type !== 'in').reduce((s, e) => s + e.amount_cents, 0);
    return { title: `Saldo deze maand${zaakTxt}`, big: money(inc - out), say: `Ik ken de echte rekeningstand nog niet. Deze maand kwam er ${sayMoney(inc)} binnen en ging er ${sayMoney(out)} uit, dus je staat ${inc - out >= 0 ? 'op plus' : 'op min'} ${sayMoney(Math.abs(inc - out))}.`, lines: [{ label: 'Binnen', value: money(inc) }, { label: 'Uit', value: money(out) }], note: 'Geef op het overzicht de echte rekeningstand in, dan weet ik ook wat er op de rekening staat.', go };
  }

  if (q.topic === 'komtnog') {
    const month = today.slice(0, 7);
    const list = await entriesFor(ctx, `${shiftMonth(month, -3)}-01`, lastDay(month), q.book);
    const due = expectedPayments(list, month, { hidden: ctx.hidden || [] });
    const go = { to: 'overzicht', book: q.book, label: 'Overzicht openen' };
    if (!due.pending.length) return { title: 'Komt nog deze maand', big: money(0), say: `Er komen deze maand geen vaste betalingen${zaakTxt} meer.`, lines: [], go };
    return {
      title: 'Komt nog deze maand',
      big: money(due.total),
      say: `Er ${due.pending.length === 1 ? 'komt' : 'komen'} deze maand nog ${due.pending.length} vaste ${due.pending.length === 1 ? 'betaling' : 'betalingen'}${zaakTxt}, samen ${sayMoney(due.total)}: ${joinNl(due.pending.slice(0, 4).map((v) => `${v.note.toLowerCase()} ${sayMoney(v.amount_cents)}`))}.`,
      lines: due.pending.map((v) => ({ label: v.note, value: money(v.amount_cents), cat: v.category, sub: `rond ${shortDate(v.date, today)}` })),
      go,
    };
  }

  if (q.topic === 'budget') {
    const p = q.period || findPeriod('', today);
    const [all, budgetsAll] = await Promise.all([entriesFor(ctx, p.from, p.to, q.book), ctx.store.listBudgets(ctx.hid)]);
    const list = all.filter((e) => inPer(e, p, earlyDays));
    const budgets = Object.fromEntries(budgetsAll.filter((b) => b.book === q.book && b.amount_cents > 0).map((b) => [b.category, b.amount_cents]));
    const spent = (ids) => list.filter((e) => e.type !== 'in' && ids.includes(e.category)).reduce((s, e) => s + e.amount_cents, 0);
    const go = { to: 'budgetten', book: q.book, label: 'Budgetten openen' };
    if (q.cats) {
      const withB = q.cats.filter((id) => budgets[id]);
      const names = joinNl(catNames(q.cats));
      if (!withB.length) return { title: 'Budget', big: 'Geen budget', say: `Voor ${names} heb je nog geen budget ingesteld. Deze maand gaf je er ${sayMoney(spent(q.cats))} aan uit.`, lines: [], go };
      const max = withB.reduce((s, id) => s + budgets[id], 0);
      const used = spent(withB);
      const left = max - used;
      return {
        title: `Budget ${joinNl(withB.map((id) => category(id).name))}`,
        big: money(left),
        say: left >= 0 ? `Voor ${joinNl(catNames(withB))} heb je deze maand nog ${sayMoney(left)} over, van ${sayMoney(max)}.` : `Opgelet: voor ${joinNl(catNames(withB))} zit je deze maand ${sayMoney(-left)} over je budget van ${sayMoney(max)}.`,
        lines: withB.map((id) => ({ label: category(id).name, cat: id, value: `${money(spent([id]))} van ${money(budgets[id])}` })),
        bar: { used, max },
        go,
      };
    }
    const ids = Object.keys(budgets);
    if (!ids.length) {
      const inc = list.filter((e) => e.type === 'in').reduce((s, e) => s + e.amount_cents, 0);
      const out = list.filter((e) => e.type !== 'in').reduce((s, e) => s + e.amount_cents, 0);
      return { title: 'Nog te besteden', big: money(inc - out), say: `Deze maand is er nog ${sayMoney(inc - out)} te besteden: ${sayMoney(inc)} kwam binnen en ${sayMoney(out)} ging uit.`, lines: [{ label: 'Binnen', value: money(inc) }, { label: 'Uit', value: money(out) }], note: 'Tip: stel een budget per categorie in, dan zeg ik ook hoeveel je per categorie nog mag.', go };
    }
    const rows = ids.map((id) => ({ id, used: spent([id]), max: budgets[id] })).map((r) => ({ ...r, left: r.max - r.used, ratio: r.used / r.max })).sort((a, b) => b.ratio - a.ratio);
    const left = rows.reduce((s, r) => s + Math.max(0, r.left), 0);
    const over = rows.filter((r) => r.left < 0);
    const near = rows.filter((r) => r.left >= 0 && r.ratio >= 0.8);
    let say = `Van je budgetten heb je deze maand nog ${sayMoney(left)} over.`;
    if (over.length) say += ` Over budget: ${joinNl(over.map((r) => `${category(r.id).name.toLowerCase()} met ${sayMoney(-r.left)}`))}.`;
    if (near.length) say += ` Bijna op: ${joinNl(near.map((r) => category(r.id).name.toLowerCase()))}.`;
    return { title: 'Budgetten deze maand', big: money(left), say, lines: rows.map((r) => ({ label: category(r.id).name, cat: r.id, value: r.left >= 0 ? `nog ${money(r.left)}` : `${money(-r.left)} te veel`, warn: r.left < 0 ? 'over' : r.ratio >= 0.8 ? 'bijna' : null })), go };
  }

  // Uitgaven, inkomsten, grootste uitgave: allemaal over een periode.
  const p = q.period || findPeriod('', today);
  const list = (await entriesFor(ctx, p.from, p.to, q.book)).filter((e) => inPer(e, p, earlyDays));
  const go = { to: p.kind === 'jaar' ? 'grafiek' : 'overzicht', book: q.book, month: p.month || null, label: p.kind === 'jaar' ? 'Grafiek openen' : 'Overzicht openen' };

  if (q.topic === 'in') {
    const ins = list.filter((e) => e.type === 'in');
    const total = ins.reduce((s, e) => s + e.amount_cents, 0);
    const byCat = groupCats(ins);
    return { title: `Inkomsten ${p.label}${zaakTxt}`, big: money(total), say: total ? `${cap(p.label)} kwam er${zaakTxt} ${sayMoney(total)} binnen.` : `${cap(p.label)} kwam er${zaakTxt} nog niets binnen.`, lines: byCat.slice(0, 6).map(([id, c]) => ({ label: category(id).name, cat: id, value: money(c) })), go };
  }

  const outs = list.filter((e) => e.type !== 'in');

  if (q.topic === 'grootste') {
    if (!outs.length) return { title: `Uitgaven ${p.label}`, big: money(0), say: `${cap(p.label)} is er${zaakTxt} nog niets uitgegeven.`, lines: [], go };
    const byCat = groupCats(outs);
    const top = [...outs].sort((a, b) => b.amount_cents - a.amount_cents)[0];
    const [cid, ccents] = byCat[0];
    const total = outs.reduce((s, e) => s + e.amount_cents, 0);
    return {
      title: `Waar ging het geld naartoe? ${cap(p.label)}`,
      big: category(cid).name,
      say: `${cap(p.label)} ging het meeste geld${zaakTxt} naar ${category(cid).name.toLowerCase()}: ${sayMoney(ccents)}, dat is ${Math.round((ccents / total) * 100)} procent. De grootste uitgave was ${top.note || category(top.category).name} op ${shortDate(top.date, today)}, ${sayMoney(top.amount_cents)}.`,
      lines: byCat.slice(0, 5).map(([id, c]) => ({ label: category(id).name, cat: id, value: money(c), sub: `${Math.round((c / total) * 100)}%` })),
      go,
    };
  }

  // q.topic === 'uit': kies eerst welke boekingen bij de vraag horen.
  let sel = () => true;
  let what = '';
  let bij = false;
  if (q.cats) {
    sel = (e) => q.cats.includes(e.category);
    what = joinNl(catNames(q.cats));
  } else if (q.term) {
    const inNote = (e) => String(e.note || '').toLowerCase().includes(q.term);
    if (outs.some(inNote)) { sel = inNote; what = cap(q.term); bij = true; }
    else {
      const hit = findRule(q.term);
      const cat = hit && (q.book === 'zaak' ? (hit.rule.book === 'zaak' ? hit.rule.cat : hit.rule.zaak) : hit.rule.book === 'zaak' ? null : hit.rule.cat);
      if (cat && categoriesFor(q.book, 'uit').some((c) => c.id === cat)) { sel = (e) => e.category === cat; what = category(cat).name.toLowerCase(); }
      else return { title: `Uitgaven ${p.label}`, big: money(0), say: `Ik vond ${p.label}${zaakTxt} niets voor “${q.term}”.`, lines: [], go };
    }
  }
  const pick = outs.filter(sel);
  const total = pick.reduce((s, e) => s + e.amount_cents, 0);
  const aan = what ? `${bij ? ' bij' : ' aan'} ${what}` : '';
  let say = total ? `${cap(p.label)} gaf je${zaakTxt} ${sayMoney(total)} uit${aan}.` : `${cap(p.label)} gaf je${zaakTxt} nog niets uit${aan}.`;
  const lines = [];
  if (bij) {
    lines.push(...[...pick].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5).map((e) => ({ label: e.note || category(e.category).name, cat: e.category, value: money(e.amount_cents), sub: shortDate(e.date, today) })));
  } else {
    const byCat = groupCats(pick);
    if (byCat.length > 1) lines.push(...byCat.slice(0, 6).map(([id, c]) => ({ label: category(id).name, cat: id, value: money(c) })));
  }
  // Ter vergelijking: dezelfde vraag voor de maand ervoor.
  if (p.kind === 'maand') {
    const prevM = shiftMonth(p.month, -1);
    const prev = (await entriesFor(ctx, `${prevM}-01`, lastDay(prevM), q.book))
      .filter((e) => e.type !== 'in' && budgetMonth(e, earlyDays) === prevM && sel(e))
      .reduce((s, e) => s + e.amount_cents, 0);
    if (prev) {
      lines.push({ label: cap(monthLabel(prevM).split(' ')[0]), value: money(prev), sub: 'ter vergelijking' });
      if (p.month !== today.slice(0, 7)) say += ` De maand ervoor was dat ${sayMoney(prev)}.`;
      else say += total <= prev ? ` Vorige maand was dat ${sayMoney(prev)}.` : ` Dat is al meer dan vorige maand, toen was het ${sayMoney(prev)}.`;
    }
  }
  return { title: `Uitgaven ${p.label}${what ? ` · ${what}` : ''}`, big: money(total), say, lines, go };
}

function groupCats(list) {
  const out = {};
  for (const e of list) out[e.category] = (out[e.category] || 0) + e.amount_cents;
  return Object.entries(out).sort((a, b) => b[1] - a[1]);
}

function shortDate(iso, today) {
  if (iso === today) return 'vandaag';
  if (iso === addDays(today, -1)) return 'gisteren';
  if (iso === addDays(today, 1)) return 'morgen';
  const d = new Date(iso + 'T12:00:00');
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
