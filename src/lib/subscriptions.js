// Abonnementen en vaste kosten opsporen in de boekingen.
//
// We zoeken uitgaven die met een vast ritme terugkomen (elke week, maand, kwartaal, half jaar of jaar)
// met (bijna) hetzelfde bedrag. Zo zie je in één oogopslag wat er elke maand vast van de rekening gaat,
// en vind je abonnementen terug die je vergeten was.
//
// Twee soorten:
//  - "abonnement": streaming, gsm, sportclub, software… Dingen die je kan opzeggen.
//  - "vast": woningkrediet, huur, energie, verzekering. Die blijven, maar tellen wel mee in het totaal.

import { recurringKey } from './recurring.js';
import { todayISO } from './format.js';

export const PERIODS = {
  week: { days: 7, min: 5, max: 9, perMonth: 52 / 12, label: 'elke week', word: 'week', need: 4 },
  maand: { days: 30.44, min: 25, max: 36, perMonth: 1, label: 'elke maand', word: 'maand', need: 2 },
  kwartaal: { days: 91.3, min: 80, max: 101, perMonth: 1 / 3, label: 'elk kwartaal', word: 'kwartaal', need: 2 },
  halfjaar: { days: 182.6, min: 168, max: 198, perMonth: 1 / 6, label: 'elk half jaar', word: 'half jaar', need: 2 },
  jaar: { days: 365.25, min: 340, max: 392, perMonth: 1 / 12, label: 'elk jaar', word: 'jaar', need: 2 },
};

// Vaste lasten: blijven nodig, je zegt ze niet zomaar op.
const VAST = /krediet|lening|afbetaling|hypothe|huur\b|verzekering|assur|ethias|ag insurance|axa|baloise|p&v|dvv|federale|energie|elektric|engie|luminus|totalenergies|eneco|mega\b|bolt\b|octa\+?|fluvius|farys|watergroep|pidpa|\bwater\b|aquafin|belasting|onroerende voorheffing|ziekenfonds|mutualiteit|\bcm\b|helan|solidaris|partena|vlaams ?\& ?neutraal|school|kinderopvang|creche|syndic|gemeente/;
// Een overschrijving naar een eigen spaarrekening is geen kost.
const GEEN_KOST = /spaar|eigen rekening|naar zichtrekening|savings|beleggingsplan|pensioensparen/;
const VAST_CATS = new Set(['wonen', 'verzekering', 'boekhouder']);
const NOOIT = new Set(['loon_prive']);

const DAY = 86400000;
const ts = (iso) => Date.parse(iso + 'T12:00:00');
const days = (a, b) => Math.round((ts(b) - ts(a)) / DAY);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const close = (a, b, pct) => Math.abs(a - b) <= Math.max(100, Math.round(Math.max(a, b) * pct));

// Losser dan recurringKey: ook wisselende nummers (referenties, kaartnummers) tellen niet.
// Twee leningen met elk een eigen dossiernummer blijven toch apart, omdat hun bedrag verschilt.
export function looseKey(note) {
  return recurringKey(note).replace(/\d+/g, '#').replace(/[#\s:*/\-.,]+$/g, '').replace(/\s+/g, ' ').trim();
}

function addPeriod(iso, period) {
  const d = new Date(ts(iso));
  if (period === 'week') { d.setDate(d.getDate() + 7); return todayISO(d); }
  const months = { maand: 1, kwartaal: 3, halfjaar: 6, jaar: 12 }[period];
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return todayISO(d);
}

function pickPeriod(gaps) {
  const m = median(gaps);
  for (const [id, p] of Object.entries(PERIODS)) {
    if (m < p.min || m > p.max) continue;
    // Elke tussenpoos moet passen; een keer een maand overslaan (bv. gratis maand) mag.
    if (gaps.every((g) => g >= p.min * 0.8 && g <= p.max * 2.1)) return id;
  }
  return null;
}

// Dezelfde winkel/omschrijving kan meerdere vaste betalingen hebben (twee leningen, twee gsm's):
// splits op bedrag.
function splitByAmount(list) {
  const groups = [];
  for (const e of list) {
    const g = groups.find((x) => close(x[x.length - 1].amount_cents, e.amount_cents, 0.15));
    if (g) g.push(e); else groups.push([e]);
  }
  return groups;
}

// entries: alle boekingen (één boekje). Geeft een lijst vaste betalingen terug, de grootste eerst.
// Elk item: { id, note, category, kind: 'abonnement'|'vast', period, amount_cents, per_month_cents,
//   per_year_cents, first, last, next, count, active, isNew, rise: {from, to}|null, history: [{date, amount_cents}] }
export function findSubscriptions(entries, { today = todayISO() } = {}) {
  const from = todayISO(new Date(ts(today) - 800 * DAY));
  const byKey = new Map();
  for (const e of entries) {
    if (e.type === 'in' || !e.note || !e.amount_cents || NOOIT.has(e.category)) continue;
    if (e.date < from || e.date > today) continue;
    const key = looseKey(e.note);
    if (!key || GEEN_KOST.test(key)) continue;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(e);
  }

  const found = [];
  for (const [key, all] of byKey) {
    all.sort((a, b) => a.date.localeCompare(b.date));
    const groups = splitByAmount(all).sort((a, b) => b[b.length - 1].amount_cents - a[a.length - 1].amount_cents);
    groups.forEach((raw, gi) => {
      // Twee boekingen op dezelfde dag (bv. dubbel geïmporteerd) tellen als één.
      const list = raw.filter((e, i) => i === 0 || e.date !== raw[i - 1].date);
      if (list.length < 2) return;
      const gaps = list.slice(1).map((e, i) => days(list[i].date, e.date));
      const period = pickPeriod(gaps);
      if (!period || list.length < PERIODS[period].need) return;
      const last = list[list.length - 1];
      // Met maar twee betalingen moet het bedrag zo goed als gelijk zijn: anders is het toeval
      // (twee keer tanken voor ongeveer hetzelfde bedrag).
      const tol = period === 'week' ? 0.05 : list.length === 2 ? (period === 'maand' ? 0.02 : 0.1) : 0.15;
      if (!list.every((e) => close(e.amount_cents, last.amount_cents, tol))) return;

      const p = PERIODS[period];
      const since = days(last.date, today);
      const next = addPeriod(last.date, period);
      const active = since <= p.days * 1.5 + 7;
      const first = list[0];
      const firstPrice = list.find((e) => close(e.amount_cents, first.amount_cents, 0.005)) || first;
      const rise = last.amount_cents > firstPrice.amount_cents * 1.02 ? { from: firstPrice.amount_cents, to: last.amount_cents, since: (list.find((e) => e.amount_cents === last.amount_cents) || last).date } : null;
      const vast = VAST.test(key) || VAST_CATS.has(last.category);
      const perMonth = Math.round(last.amount_cents * p.perMonth);
      found.push({
        id: `${key}|${period}${gi ? '|' + gi : ''}`,
        note: last.note,
        category: last.category,
        kind: vast ? 'vast' : 'abonnement',
        period,
        amount_cents: last.amount_cents,
        per_month_cents: perMonth,
        per_year_cents: Math.round(last.amount_cents * p.perMonth * 12),
        first: first.date,
        last: last.date,
        next,
        count: list.length,
        active,
        isNew: active && days(first.date, today) <= 75,
        rise,
        history: list.slice(-12).reverse().map((e) => ({ date: e.date, amount_cents: e.amount_cents })),
      });
    });
  }
  return found.sort((a, b) => b.per_month_cents - a.per_month_cents);
}

// Wat je per abonnement koos: 'hou' (heb ik nodig), 'opzeggen' (wil ik opzeggen), 'geen' (is geen abonnement).
// marks: { [id]: { choice, at: 'YYYY-MM-DD' } }
// Geeft de lijst terug, verdeeld in groepen voor het scherm, met totalen.
export function sortSubscriptions(list, marks = {}, today = todayISO()) {
  const out = { opzeggen: [], abonnement: [], vast: [], opgezegd: [], gestopt: [], verborgen: [] };
  for (const s of list) {
    const m = marks[s.id];
    const item = { ...s, choice: m?.choice || null, markedAt: m?.at || null };
    if (item.choice === 'geen') { out.verborgen.push(item); continue; }
    if (item.choice === 'opzeggen') {
      // Opgezegd zodra er sinds je keuze geen betaling meer kwam en de volgende al voorbij is.
      if (!s.active || (s.last <= item.markedAt && s.next < today)) out.opgezegd.push({ ...item, cancelled: true });
      else { item.stillPaid = s.last > item.markedAt; out.opzeggen.push(item); }
      continue;
    }
    if (!s.active) { out.gestopt.push(item); continue; }
    out[s.kind].push(item);
  }
  const sum = (xs, f = 'per_month_cents') => xs.reduce((t, x) => t + x[f], 0);
  const running = [...out.opzeggen, ...out.abonnement, ...out.vast];
  return {
    ...out,
    perMonth: sum(running),
    perYear: sum(running, 'per_year_cents'),
    abonnementMonth: sum([...out.opzeggen, ...out.abonnement]),
    vastMonth: sum(out.vast),
    saved: sum(out.opgezegd, 'per_year_cents'),
    unchecked: out.abonnement.filter((x) => !x.choice).length,
  };
}

// Keuzes per boekje op dit toestel onthouden.
const MARK_KEY = (hid, book) => `boekje-abonnementen-${hid}-${book}`;
export function getMarks(hid, book) {
  try { return JSON.parse(localStorage.getItem(MARK_KEY(hid, book)) || '{}'); } catch { return {}; }
}
export function saveMarks(hid, book, marks) {
  try { localStorage.setItem(MARK_KEY(hid, book), JSON.stringify(marks)); } catch { /* niet erg */ }
}
