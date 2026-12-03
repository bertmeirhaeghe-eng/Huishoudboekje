// Prijzen en promo's van de supermarkten (via Prijsprofeet.be) voor de boodschappenlijst.
// Pure functies, zodat ze te testen zijn. Het ophalen gebeurt in de Supabase-functie "prijzen".
import { keysMatch, nameKeys, wordKey } from './kitchen.js';

// De Belgische ketens die Prijsprofeet volgt. id = de naam die Prijsprofeet gebruikt.
export const RETAILERS = [
  { id: 'colruyt', name: 'Colruyt', color: '#E35205' },
  { id: 'delhaize', name: 'Delhaize', color: '#C8102E' },
  { id: 'aldi_be', name: 'Aldi', color: '#00508F' },
  { id: 'lidl_be', name: 'Lidl', color: '#0050AA' },
  { id: 'carrefour', name: 'Carrefour', color: '#1E4A9A' },
  { id: 'albert_heijn_be', name: 'Albert Heijn', color: '#00A0E2' },
  { id: 'intermarche', name: 'Intermarché', color: '#D52B1E' },
  { id: 'spar_be', name: 'Spar', color: '#00843D' },
  { id: 'jumbo_be', name: 'Jumbo', color: '#B88A00' },
  { id: 'bioplanet', name: 'Bio-Planet', color: '#5B8C2A' },
];
export const RETAILER_IDS = RETAILERS.map((r) => r.id);
export const retailer = (id) => RETAILERS.find((r) => r.id === id) || { id, name: id, color: '#5B6672' };

// Wat als huismerk telt, per keten. Aldi en Lidl verkopen bijna alleen eigen merken.
const HOUSE = {
  colruyt: ['boni', 'boni selection', 'everyday', 'everyday selection', 'colruyt'],
  delhaize: ['delhaize', '365', 'delhaize bio', 'taste of inspirations'],
  carrefour: ['carrefour', 'carrefour classic', 'carrefour bio', 'carrefour extra', 'carrefour sensation', 'simpl'],
  albert_heijn_be: ['ah', 'ah basic', 'ah biologisch', 'ah excellent', 'ah terra', 'albert heijn'],
  intermarche: ['intermarche', 'top budget', 'paturages', 'chabrior', 'itineraire des saveurs'],
  spar_be: ['spar', 'spar natural'],
  jumbo_be: ['jumbo'],
  bioplanet: ['bio-planet', 'bioplanet'],
};
const SOFT_HOUSE = ['aldi_be', 'lidl_be'];

export const HUISMERK = 'huismerk';

const strip = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

// Is dit aanbod een huismerk van de winkel?
export function isHouse(o) {
  if (o.private_label === true) return true;
  if (o.private_label === false) return false;
  const b = strip(o.brand);
  if (b && (HOUSE[o.retailer] || []).some((h) => b === h || b.startsWith(h + ' '))) return true;
  // Aldi en Lidl geven geen merk mee voor hun eigen producten.
  return SOFT_HOUSE.includes(o.retailer) && !b;
}

// Past dit aanbod bij het gekozen merk? Geen merk: alles mag.
export function brandFits(o, brand) {
  if (!brand) return true;
  if (brand === HUISMERK) return o.house ?? isHouse(o);
  const want = strip(brand);
  return strip(o.brand).includes(want) || strip(o.name).includes(want);
}

// Hoe goed past de naam van een product bij wat op de lijst staat?
// 2 = elk woord staat er letterlijk in ("melk" in "Halfvolle melk"),
// 1 = als deel van een samengesteld woord ("melk" in "chocolademelk"), 0 = past niet.
export function relevance(item, productName, brand) {
  const skip = (k) => brand && brand !== HUISMERK && strip(brand).includes(k);
  const words = strip(item).replace(/\(.*?\)/g, ' ').split(/[^a-z]+/).filter((w) => w.length >= 2);
  const want = nameKeys(item).filter((k) => !skip(k));
  const have = nameKeys(productName);
  const flat = strip(productName).replace(/[^a-z]/g, '');
  if (!want.length) return have.length ? 1 : 0;
  let score = 2;
  for (const w of want) {
    if (have.includes(w)) continue;
    const raw = words.find((x) => wordKey(x) === w);
    if (have.some((h) => keysMatch(h, w) || (w.length >= 4 && h.includes(w))) || (raw && raw.length >= 3 && flat.includes(raw))) { score = 1; continue; }
    return 0;
  }
  return score;
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

// Promo-tekst zoals op het rek: "1+1 gratis", "2de aan -50%", "-25%".
export function promoLabel(r) {
  const kw = (r.promotional_keywords || []).map((k) => String(k).trim()).find((k) => k && k.length <= 28);
  if (kw) return kw;
  if (r.multi_buy_quantity && r.multi_buy_price) return `${r.multi_buy_quantity} voor ${euro(r.multi_buy_price)}`;
  const pct = num(r.savings_percentage);
  if (pct) return `-${Math.round(pct)}%`;
  return 'Promo';
}

// Een rij van Prijsprofeet omzetten naar één "aanbod".
export function toOffer(r, promo) {
  return {
    store: r.retailer,
    name: r.name || '',
    brand: r.brand || null,
    house: isHouse(r),
    image: typeof r.image_url === 'string' && /^(https:\/\/|data:image\/)/.test(r.image_url) ? r.image_url : null,
    price: num(r.price),
    was: promo ? num(r.original_price) : null,
    qty: r.quantity || null,
    unit: r.unit || null,
    unitPrice: num(r.unit_price),
    promo,
    label: promo ? promoLabel(r) : null,
    until: promo ? r.valid_until || null : null,
    untilApprox: Boolean(promo && r.valid_until_estimated),
    loyalty: num(r.loyalty_price),
    loyaltyProgram: r.loyalty_program || null,
    url: typeof r.product_url === 'string' && /^https:\/\//.test(r.product_url) ? r.product_url : null,
  };
}

// Vergelijken: per kilo/liter/stuk als dat kan, anders gewoon de prijs.
function cheaper(a, b, sameUnit) {
  if (sameUnit && a.unitPrice && b.unitPrice) return a.unitPrice - b.unitPrice;
  return a.price - b.price;
}

// Alles wat we over één product op de lijst weten.
//   item:   { name, brand }
//   raw:    { promos: [...], shelf: [...] | null } zoals de functie "prijzen" ze geeft
//   stores: de winkels die je volgt
// Geeft per winkel het voordeligste aanbod, het beste over alle winkels, een foto en de merken.
export function pricesFor(item, raw, stores) {
  const brand = item.brand || null;
  const offers = [
    ...(raw?.promos || []).map((r) => ({ ...toOffer(r, true), rel: relevance(item.name, r.name, brand) })),
    ...(raw?.shelf || []).map((r) => ({ ...toOffer(r, false), rel: relevance(item.name, r.name, brand) })),
  ].filter((o) => o.price && o.rel > 0);

  // De merken die bij dit product horen, om uit te kiezen.
  // Passen sommige namen letterlijk ("halfvolle melk"), dan tellen de losse ("chocolademelk") niet mee.
  const topRel = offers.length ? Math.max(...offers.map((o) => o.rel)) : 0;
  const seen = new Map();
  for (const o of offers) {
    if (o.rel < topRel) continue;
    if (o.house || !o.brand) continue;
    const k = strip(o.brand);
    if (k.length < 2) continue;
    seen.set(k, { name: o.brand.trim(), n: (seen.get(k)?.n || 0) + 1 });
  }
  const brands = [...seen.values()].sort((a, b) => b.n - a.n).slice(0, 10).map((b) => b.name);
  const hasHouse = offers.some((o) => o.house);

  const fit = offers.filter((o) => brandFits(o, brand) && stores.includes(o.store));
  const perStore = [];
  for (const s of stores) {
    const mine = fit.filter((o) => o.store === s);
    if (!mine.length) continue;
    const top = Math.max(...mine.map((o) => o.rel));
    const pool = mine.filter((o) => o.rel === top);
    const units = new Set(pool.map((o) => o.unit).filter(Boolean));
    pool.sort((a, b) => cheaper(a, b, units.size === 1) || Number(b.promo) - Number(a.promo));
    perStore.push({ ...pool[0], others: pool.length - 1 });
  }

  // Het beste over de winkels heen: eerst de best passende naam, dan de laagste prijs.
  let best = null;
  if (perStore.length) {
    const top = Math.max(...perStore.map((o) => o.rel));
    const pool = perStore.filter((o) => o.rel === top);
    const units = new Set(pool.map((o) => o.unit).filter(Boolean));
    best = [...pool].sort((a, b) => cheaper(a, b, units.size === 1))[0];
  }
  perStore.sort((a, b) => (a === best ? -1 : b === best ? 1 : cheaper(a, b, false)));

  // Een foto: liefst van het beste aanbod, anders van iets dat goed past,
  // anders een foto die de functie elders vond (andere winkels, oude promo's of Open Food Facts).
  const pics = [best, ...perStore, ...offers.filter((o) => brandFits(o, brand)).sort((a, b) => b.rel - a.rel)].filter((o) => o?.image);
  return {
    perStore,
    best,
    image: pics[0]?.image || otherPic(item, raw?.pics) || null,
    brands,
    hasHouse,
    promos: perStore.filter((o) => o.promo).length,
    shelf: Array.isArray(raw?.shelf),
  };
}

// Een foto uit de extra zoektocht: de best passende naam (en merk), anders gewoon de eerste.
export function otherPic(item, pics) {
  const list = (Array.isArray(pics) ? pics : [])
    .map((r, i) => ({ i, image: toOffer(r, false).image, brand: r.brand || null, house: isHouse(r), rel: relevance(item.name, r.name, item.brand || null) }))
    .filter((p) => p.image);
  if (!list.length) return null;
  const score = (p) => p.rel * 2 + (brandFits(p, item.brand || null) ? 1 : 0);
  return [...list].sort((a, b) => score(b) - score(a) || a.i - b.i)[0].image;
}

// Waar ga je het best naartoe? Telt per winkel hoeveel producten daar het goedkoopst zijn.
export function bestStores(list) {
  const count = new Map();
  for (const p of list) if (p?.best) count.set(p.best.store, (count.get(p.best.store) || 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([store, n]) => ({ store, n }));
}

// Sleutel voor de cache: zelfde naam en merk = zelfde vraag.
export const priceKey = (item) => `${nameKeys(item.name).join(' ') || strip(item.name)}|${strip(item.brand || '')}`;

// Wat we aan de functie vragen. Bij een A-merk zoeken we met het merk erbij.
export function searchFor(item) {
  const brand = item.brand && item.brand !== HUISMERK ? String(item.brand).trim() : '';
  const name = String(item.name || '').replace(/\s+/g, ' ').trim();
  return {
    key: priceKey(item),
    q: (brand && !strip(name).includes(strip(brand)) ? `${brand} ${name}` : name).slice(0, 60),
    name: name.slice(0, 60),
    huismerk: item.brand === HUISMERK,
    // Heeft het product al een foto, dan hoeft de functie er geen extra te zoeken.
    foto: !item.image_url,
  };
}

// Volgde winkels netjes maken: alleen bekende, elk maar één keer, in vaste volgorde.
export function cleanStores(list) {
  if (!Array.isArray(list)) return null;
  const set = new Set(list.map(String));
  return RETAILER_IDS.filter((id) => set.has(id));
}

export function euro(v) {
  if (v == null) return '';
  return new Intl.NumberFormat('nl-BE', { style: 'currency', currency: 'EUR' }).format(v);
}

export function unitText(o) {
  if (!o?.unitPrice || !o.unit) return '';
  const u = { kg: 'kg', l: 'liter', L: 'liter', stuk: 'stuk' }[o.unit] || o.unit;
  return `${euro(o.unitPrice)} per ${u}`;
}

// "t.e.m. 2/12" (of "t.e.m. ± 2/12" als de einddatum geschat is).
export function untilText(o, today = new Date()) {
  if (!o?.until) return '';
  const d = new Date(o.until.length <= 10 ? o.until + 'T12:00:00' : o.until);
  if (Number.isNaN(d.getTime())) return '';
  const t = new Date(today); t.setHours(12, 0, 0, 0);
  const days = Math.round((new Date(d).setHours(12, 0, 0, 0) - t) / 86400000);
  const when = days === 0 ? 'vandaag' : days === 1 ? 'morgen' : `${d.getDate()}/${d.getMonth() + 1}`;
  return `t.e.m. ${o.untilApprox ? '± ' : ''}${when}`;
}
