// Verzonnen prijzen voor de proefmodus. Geen echte gegevens van Prijsprofeet.

const KINDS = [
  { re: /melk/, name: 'Halfvolle melk', qty: '1 l', unit: 'L', base: 1.19, brands: ['Inza', 'Campina'], color: '#5AA9E6' },
  { re: /^ei|eieren/, name: 'Scharreleieren', qty: '10 st', unit: 'stuk', base: 3.29, brands: ['Kwalitei'], color: '#F4C26B' },
  { re: /brood/, name: 'Volkorenbrood gesneden', qty: '800 g', unit: 'kg', base: 2.49, brands: [], color: '#C88A4A' },
  { re: /koffie/, name: 'Koffie bonen', qty: '1 kg', unit: 'kg', base: 11.99, brands: ['Douwe Egberts', 'Lavazza'], color: '#6B4226' },
  { re: /kaas/, name: 'Jonge Gouda kaas sneden', qty: '400 g', unit: 'kg', base: 4.19, brands: ['Leerdammer', 'Président'], color: '#F2D16B' },
  { re: /jupiler|bier|pils/, name: 'Pils 24 x 25 cl', qty: '6 l', unit: 'L', base: 14.99, brands: ['Jupiler', 'Stella Artois', 'Maes'], color: '#D9A21B' },
  { re: /choco|chocolade/, name: 'Melkchocolade', qty: '200 g', unit: 'kg', base: 2.39, brands: ["Côte d'Or", 'Milka'], color: '#7B3F1D' },
  { re: /wc|toilet/, name: 'Wc-papier 3-laags', qty: '12 rollen', unit: 'stuk', base: 6.49, brands: ['Page', 'Edet'], color: '#B8C7D6' },
  { re: /pasta|spaghetti/, name: 'Spaghetti', qty: '500 g', unit: 'kg', base: 1.29, brands: ['Barilla', 'Soubry'], color: '#E8C170' },
  { re: /banaan|bananen/, name: 'Bananen', qty: '1 kg', unit: 'kg', base: 1.79, brands: ['Chiquita'], color: '#F1D447' },
];
const HOUSE = { colruyt: 'Boni', delhaize: 'Delhaize', aldi_be: null, lidl_be: null, carrefour: 'Carrefour', albert_heijn_be: 'AH', intermarche: 'Top Budget', spar_be: 'Spar', jumbo_be: 'Jumbo', bioplanet: 'Bio-Planet' };
const BUMP = { colruyt: -0.04, aldi_be: -0.1, lidl_be: -0.08, delhaize: 0.06, carrefour: 0.02, albert_heijn_be: 0.04, intermarche: 0.03, spar_be: 0.12, jumbo_be: 0.01, bioplanet: 0.2 };

function hash(s) { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
const r2 = (v) => Math.round(v * 100) / 100;
const pic = (color, letter) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${color}"/><text x="32" y="42" font-family="sans-serif" font-size="28" font-weight="700" text-anchor="middle" fill="#fff">${letter}</text></svg>`);
const until = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); };

export function demoPrices(items, stores) {
  const out = {};
  for (const it of items) {
    const q = String(it.name || it.q || '').toLowerCase();
    const h = hash(q);
    const kind = KINDS.find((k) => k.re.test(q)) || { name: q.charAt(0).toUpperCase() + q.slice(1), qty: '1 st', unit: 'stuk', base: 1 + (h % 600) / 100, brands: [], color: `hsl(${h % 360} 45% 55%)` };
    const name = kind.name;
    const label = q.replace(/[^a-z]/g, '').charAt(0).toUpperCase() || '?';
    const promos = [];
    const shelf = [];
    stores.forEach((s, i) => {
      const n = (h >> i) & 7;
      if (n === 7) return; // niet in deze winkel
      const house = HOUSE[s];
      const price = r2(kind.base * (1 + (BUMP[s] || 0) + ((n % 3) - 1) * 0.03));
      shelf.push({ retailer: s, name: `${house ? house + ' ' : ''}${name}`, brand: house, image_url: pic(kind.color, label), price, quantity: kind.qty, unit: kind.unit });
      for (const b of kind.brands.slice(0, 2)) shelf.push({ retailer: s, name: `${b} ${name}`, brand: b, image_url: pic(kind.color, b.charAt(0)), price: r2(price * 1.35), quantity: kind.qty, unit: kind.unit });
      if (n % 3 === 2 || (h >> (i + 3)) % 4 === 0) {
        const b = kind.brands[n % Math.max(1, kind.brands.length)] || house;
        promos.push({ retailer: s, name: `${b ? b + ' ' : ''}${name}`, brand: b, private_label: b === house, image_url: pic(kind.color, (b || label).charAt(0)), price: r2(price * (b === house ? 0.75 : 1.0)), original_price: r2(price * (b === house ? 1 : 1.35)), quantity: kind.qty, unit: kind.unit, promotional_keywords: [n === 2 ? '-25%' : n === 5 ? '2de aan halve prijs' : '1+1 gratis'], valid_until: until(2 + (n % 4)), promotion_status: 'active' });
      }
    });
    out[it.key] = { promos, shelf };
  }
  return out;
}
