// Wenslijst: per persoon bijhouden wat die leuk vindt als cadeau.
// Hier alleen rekenwerk zonder scherm, zodat het makkelijk te testen is.

// "jonas " -> "Jonas". Lege naam -> ''.
export function cleanName(name) {
  const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return n ? n.charAt(0).toUpperCase() + n.slice(1) : '';
}

const key = (n) => cleanName(n).toLocaleLowerCase('nl');
export const samePerson = (a, b) => key(a) === key(b);

// Alle namen: gezinsleden plus iedereen die al een wens heeft. Zonder dubbels, alfabetisch.
export function people(wishes, members = []) {
  const seen = new Map();
  for (const n of [...members, ...wishes.map((w) => w.person)]) {
    const c = cleanName(n);
    if (c && !seen.has(key(c))) seen.set(key(c), c);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'nl'));
}

// Per persoon: wat nog open staat (nieuwste eerst) en wat al gekocht is.
// Personen zonder wensen laten we weg, behalve als je ze zelf meegeeft in "keep".
export function groupWishes(wishes, names, keep = []) {
  return names
    .map((name) => {
      const mine = wishes.filter((w) => samePerson(w.person, name));
      const newest = (a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''));
      return {
        name,
        open: mine.filter((w) => !w.bought).sort(newest),
        bought: mine.filter((w) => w.bought).sort((a, b) => String(b.bought_at || '').localeCompare(String(a.bought_at || ''))),
      };
    })
    .filter((g) => g.open.length || g.bought.length || keep.some((k) => samePerson(k, g.name)));
}

// "bol.com/p/123" -> "https://bol.com/p/123". Geen webadres -> null.
export function cleanLink(text) {
  let t = String(text || '').trim();
  if (!t) return null;
  if (!/^https?:\/\//i.test(t)) {
    if (!/^[\w-]+(\.[\w-]+)+(\/|$|\?)/.test(t)) return null;
    t = 'https://' + t;
  }
  try {
    const u = new URL(t);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) return null;
    return u.href.slice(0, 500);
  } catch { return null; }
}

// Kort, leesbaar: "https://www.bol.com/nl/p/..." -> "bol.com".
export function linkLabel(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

// Wat er in de rij onder de naam van een wens staat.
export function wishLine(w, money) {
  const bits = [];
  if (w.price_cents) bits.push('± ' + money(w.price_cents, { round: w.price_cents % 100 === 0 }));
  if (w.link) bits.push(linkLabel(w.link));
  if (w.note) bits.push(w.note);
  return bits.join(' · ');
}
