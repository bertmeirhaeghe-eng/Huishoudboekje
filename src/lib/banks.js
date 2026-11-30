// Banken kiezen voor de koppeling (lijst van Enable Banking). Geen React, zodat het te testen is.

// De gekendste Belgische banken eerst, in deze volgorde. De rest alfabetisch eronder.
export const POPULAR = ['KBC', 'Belfius', 'BNP Paribas Fortis', 'ING', 'Argenta', 'Crelan', 'AXA', 'Beobank', 'CBC', 'Keytrade', 'Hello bank!', 'vdk bank'];

const plain = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

// Op welke plaats staat deze bank in de lijst van gekende banken? (−1 = niet gekend)
export function popularRank(name) {
  const n = plain(name);
  return POPULAR.findIndex((p) => {
    const q = plain(p);
    return n === q || n.startsWith(q + ' ');
  });
}

// Dubbels weg, gekende banken bovenaan, de rest alfabetisch.
export function sortBanks(list) {
  const seen = new Set();
  const out = [];
  for (const b of list || []) {
    if (!b?.name) continue;
    const k = plain(b.name) + '|' + (b.country || '');
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(b);
  }
  return out.sort((a, b) => {
    const ra = popularRank(a.name);
    const rb = popularRank(b.name);
    if (ra !== rb) return (ra < 0 ? 99 : ra) - (rb < 0 ? 99 : rb);
    return a.name.localeCompare(b.name, 'nl');
  });
}

// Zoeken zonder op hoofdletters, accenten of leestekens te letten ("bnp" vindt "BNP Paribas Fortis").
export function filterBanks(list, query) {
  const q = plain(query);
  if (!q) return list;
  const words = q.split(' ');
  return list.filter((b) => {
    const n = plain(b.name);
    return words.every((w) => n.includes(w));
  });
}

// Twee letters voor als de bank geen logo heeft.
export function initials(name) {
  const words = plain(name).split(' ').filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}
