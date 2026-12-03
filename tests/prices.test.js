import test from 'node:test';
import assert from 'node:assert/strict';
import { bestStores, brandFits, cleanStores, HUISMERK, isHouse, otherPic, pricesFor, priceKey, promoLabel, relevance, searchFor, untilText } from '../src/lib/prices.js';

const stores = ['colruyt', 'delhaize', 'aldi_be'];
const raw = {
  promos: [
    { retailer: 'delhaize', name: 'Inza halfvolle melk 1 l', brand: 'Inza', price: 0.99, original_price: 1.39, unit: 'L', unit_price: 0.99, promotional_keywords: ['-29%'], valid_until: '2026-12-02', image_url: 'https://img.example/inza.jpg', private_label: false },
    { retailer: 'carrefour', name: 'Halfvolle melk', brand: 'Carrefour', price: 0.5, unit: 'L', unit_price: 0.5, promotional_keywords: ['1+1 gratis'] },
  ],
  shelf: [
    { retailer: 'colruyt', name: 'Boni halfvolle melk 1 l', brand: 'Boni', price: 1.09, unit: 'L', unit_price: 1.09, image_url: 'https://img.example/boni.jpg' },
    { retailer: 'colruyt', name: 'Chocolademelk', brand: 'Cecemel', price: 0.89, unit: 'L', unit_price: 0.89 },
    { retailer: 'colruyt', name: 'Inza halfvolle melk', brand: 'Inza', price: 1.45, unit: 'L', unit_price: 1.45 },
    { retailer: 'aldi_be', name: 'Halfvolle melk', brand: null, price: 1.05, unit: 'L', unit_price: 1.05 },
    { retailer: 'aldi_be', name: 'Gouda kaas', brand: null, price: 0.5 },
  ],
};

test('naam past bij product', () => {
  assert.equal(relevance('melk', 'Halfvolle melk'), 2);
  assert.equal(relevance('melk', 'Chocolademelk'), 1);
  assert.equal(relevance('eieren', 'Scharreleieren 10 st'), 1);
  assert.equal(relevance('tomaten', 'Tomaat los'), 2);
  assert.equal(relevance('melk', 'Gouda kaas'), 0);
});

test('huismerk herkennen', () => {
  assert.equal(isHouse({ retailer: 'colruyt', brand: 'Boni' }), true);
  assert.equal(isHouse({ retailer: 'colruyt', brand: 'Inza' }), false);
  assert.equal(isHouse({ retailer: 'aldi_be', brand: null }), true);
  assert.equal(isHouse({ retailer: 'delhaize', brand: 'Delhaize', private_label: false }), false);
  assert.equal(brandFits({ retailer: 'colruyt', brand: 'Inza', name: 'x' }, 'inza'), true);
  assert.equal(brandFits({ retailer: 'colruyt', brand: 'Boni', name: 'x' }, HUISMERK), true);
});

test('beste prijs over de gevolgde winkels', () => {
  const p = pricesFor({ name: 'Melk' }, raw, stores);
  // Chocolademelk is goedkoper, maar past minder goed; Carrefour volgen we niet.
  assert.equal(p.best.store, 'delhaize');
  assert.equal(p.best.promo, true);
  assert.equal(p.best.label, '-29%');
  assert.deepEqual(p.perStore.map((o) => o.store), ['delhaize', 'aldi_be', 'colruyt']);
  assert.equal(p.perStore.find((o) => o.store === 'colruyt').price, 1.09);
  assert.equal(p.image, 'https://img.example/inza.jpg');
  assert.deepEqual(p.brands, ['Inza']);
  assert.equal(p.promos, 1);
});

test('merk kiezen', () => {
  const huis = pricesFor({ name: 'Melk', brand: HUISMERK }, raw, stores);
  assert.deepEqual(huis.perStore.map((o) => [o.store, o.price]), [['aldi_be', 1.05], ['colruyt', 1.09]]);
  const inza = pricesFor({ name: 'Melk', brand: 'Inza' }, raw, stores);
  assert.deepEqual(inza.perStore.map((o) => [o.store, o.price]), [['delhaize', 0.99], ['colruyt', 1.45]]);
});

test('niets gevonden', () => {
  const p = pricesFor({ name: 'Wc-papier' }, { promos: [], shelf: null }, stores);
  assert.equal(p.best, null);
  assert.equal(p.image, null);
  assert.equal(p.shelf, false);
});

test('foto van elders als er in de gevolgde winkels niets is', () => {
  const pics = [
    { retailer: 'jumbo_be', name: 'Wc-eend', image_url: 'https://img.example/eend.jpg' },
    { retailer: 'lidl_be', name: 'Floralys wc-papier 3-laags', image_url: 'https://img.example/wc.jpg' },
    { name: 'Wc-papier', image_url: 'http://onveilig.example/wc.jpg' },
  ];
  const p = pricesFor({ name: 'Wc-papier' }, { promos: [], shelf: null, pics }, stores);
  assert.equal(p.best, null);
  assert.equal(p.image, 'https://img.example/wc.jpg');
  // Past niets, dan toch een foto: de eerste.
  assert.equal(otherPic({ name: 'Picnicjes' }, pics), 'https://img.example/eend.jpg');
  assert.equal(otherPic({ name: 'Picnicjes' }, []), null);
  // Een foto van de gevolgde winkels gaat altijd voor.
  assert.equal(pricesFor({ name: 'Melk' }, { ...raw, pics }, stores).image, 'https://img.example/inza.jpg');
});

test('waar het best naartoe', () => {
  const a = { best: { store: 'colruyt' } };
  const b = { best: { store: 'aldi_be' } };
  assert.deepEqual(bestStores([a, b, a, null]), [{ store: 'colruyt', n: 2 }, { store: 'aldi_be', n: 1 }]);
});

test('zoekvraag en cache-sleutel', () => {
  assert.deepEqual(searchFor({ name: 'Melk', brand: 'Inza' }), { key: priceKey({ name: 'Melk', brand: 'Inza' }), q: 'Inza Melk', name: 'Melk', huismerk: false, foto: true });
  assert.equal(searchFor({ name: 'Melk', image_url: 'https://img.example/x.jpg' }).foto, false);
  assert.equal(searchFor({ name: 'Jupiler', brand: 'Jupiler' }).q, 'Jupiler');
  assert.equal(searchFor({ name: 'Melk', brand: HUISMERK }).huismerk, true);
  assert.notEqual(priceKey({ name: 'melk' }), priceKey({ name: 'melk', brand: 'Inza' }));
  assert.equal(priceKey({ name: 'Tomaten' }), priceKey({ name: 'tomaat' }));
});

test('winkels en teksten', () => {
  assert.deepEqual(cleanStores(['lidl_be', 'colruyt', 'onbekend', 'colruyt']), ['colruyt', 'lidl_be']);
  assert.equal(cleanStores(null), null);
  assert.equal(promoLabel({ multi_buy_quantity: 2, multi_buy_price: 5 }).replace(/\s/g, ' '), '2 voor € 5,00');
  assert.equal(promoLabel({ savings_percentage: 24.6 }), '-25%');
  const today = new Date('2026-11-30T09:00:00');
  assert.equal(untilText({ until: '2026-12-01' }, today), 't.e.m. morgen');
  assert.equal(untilText({ until: '2026-12-05', untilApprox: true }, today), 't.e.m. ± 5/12');
});
