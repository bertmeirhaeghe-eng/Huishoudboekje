import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { autoImport, dupWindow, isAutoHour, localDay, localHour, newerBalance } from '../src/lib/bankauto.js';
import { FUNCTION_FILE, sharedBlock } from '../scripts/bank-delen.mjs';

const TX = [
  { entry_reference: 'a1', status: 'BOOK', transaction_amount: { amount: '57.12', currency: 'EUR' }, credit_debit_indicator: 'DBIT', booking_date: '2026-12-01', remittance_information: ['CRF MKT GENT 01-12-2026 10:38 GENT BE 123456******837'], bank_transaction_code: { description: 'Betaling Bancontact contactless' }, balance_after_transaction: { amount: '851.54', currency: 'EUR' } },
  { entry_reference: 'a2', status: 'BOOK', transaction_amount: { amount: '1700.00', currency: 'EUR' }, credit_debit_indicator: 'CRDT', booking_date: '2026-12-01', debtor: { name: 'Werkgever NV' }, remittance_information: ['loon november'], balance_after_transaction: { amount: '2551.54', currency: 'EUR' } },
  { entry_reference: 'a3', status: 'BOOK', transaction_amount: { amount: '12.40', currency: 'EUR' }, credit_debit_indicator: 'DBIT', booking_date: '2026-12-02', creditor: { name: 'Bakkerij Lammens' }, balance_after_transaction: { amount: '2539.14', currency: 'EUR' } },
  { entry_reference: 'p1', status: 'PDNG', transaction_amount: { amount: '9.99', currency: 'EUR' }, credit_debit_indicator: 'DBIT', booking_date: '2026-12-02', creditor: { name: 'Spotify' } },
];

test('nieuwe verrichtingen worden boekingen, met dezelfde categorieën als het importscherm', () => {
  const { entries, skipped, closing } = autoImport(TX, []);
  assert.equal(entries.length, 3, 'nog niet geboekte verrichting wacht tot later');
  assert.equal(skipped, 0);
  const crf = entries.find((e) => e.amount_cents === 5712);
  assert.deepEqual(crf, { book: 'gezin', type: 'uit', amount_cents: 5712, category: 'boodschappen', date: '2026-12-01', note: 'CRF MKT GENT' });
  assert.equal(entries.find((e) => e.amount_cents === 170000).category, 'loon');
  assert.deepEqual(closing, { date: '2026-12-02', amount_cents: 253914 });
});

test('drie keer per dag ophalen geeft geen dubbels', () => {
  const morning = autoImport(TX.slice(0, 2), []).entries;
  // 's Middags komt dezelfde periode opnieuw mee (overlap), plus iets nieuws.
  const noon = autoImport(TX, morning);
  assert.equal(noon.entries.length, 1);
  assert.equal(noon.entries[0].amount_cents, 1240);
  assert.equal(noon.skipped, 2);
  // 's Avonds niets nieuws.
  assert.equal(autoImport(TX, [...morning, ...noon.entries]).entries.length, 0);
});

test('wat zelf ingesproken of in een ander boekje staat', () => {
  // Zaterdag zelf ingesproken, maandag door de bank geboekt: staat er misschien al, dus niet nog eens.
  const spoken = [{ book: 'gezin', type: 'uit', amount_cents: 1240, date: '2026-11-29', note: 'Brood' }];
  assert.equal(autoImport(TX, spoken).entries.some((e) => e.amount_cents === 1240), false);
  // Een boeking in het andere boekje telt niet.
  const other = [{ book: 'zaak', type: 'uit', amount_cents: 5712, date: '2026-12-01', note: 'CRF MKT GENT' }];
  assert.equal(autoImport(TX, other).entries.length, 3);
  // Rekening van de zaak: categorie van de zaak.
  const zaak = autoImport(TX, [], { book: 'zaak' }).entries;
  assert.ok(zaak.every((e) => e.book === 'zaak' && e.category.startsWith('andere_zaak')));
});

test('periode voor de dubbel-controle', () => {
  assert.deepEqual(dupWindow(autoImport(TX, []).rows), { from: '2026-11-26', to: '2026-12-04' });
  assert.equal(dupWindow([]), null);
});

test('7u, 12u en 19u Belgische tijd, in de winter en in de zomer', () => {
  // Winter (UTC+1)
  assert.equal(localHour(new Date('2026-12-02T06:00:00Z')), 7);
  assert.equal(isAutoHour(new Date('2026-12-02T06:00:00Z')), true);
  assert.equal(isAutoHour(new Date('2026-12-02T05:00:00Z')), false);
  assert.equal(isAutoHour(new Date('2026-12-02T11:00:00Z')), true);
  assert.equal(isAutoHour(new Date('2026-12-02T18:00:00Z')), true);
  assert.equal(isAutoHour(new Date('2026-12-02T17:00:00Z')), false);
  // Zomer (UTC+2)
  assert.equal(isAutoHour(new Date('2026-07-01T05:00:00Z')), true);
  assert.equal(isAutoHour(new Date('2026-07-01T06:00:00Z')), false);
  assert.equal(isAutoHour(new Date('2026-07-01T10:00:00Z')), true);
  assert.equal(isAutoHour(new Date('2026-07-01T17:00:00Z')), true);
  // Kort na middernacht UTC is het in België al de volgende dag.
  assert.equal(localDay(new Date('2026-12-02T23:30:00Z')), '2026-12-03');
});

test('de geplande taak in de database valt op 7u, 12u en 19u', () => {
  const sql = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  const cron = sql.match(/'bank-automatisch-importeren',\s*'([^']+)'/)[1];
  const utc = cron.split(' ')[1].split(',').map(Number);
  for (const day of ['2026-12-02', '2026-07-01']) {
    const hits = utc.filter((h) => isAutoHour(new Date(`${day}T${String(h).padStart(2, '0')}:00:00Z`)));
    assert.equal(hits.length, 3, day);
  }
});

test('rekeningstand alleen vervangen als ze niet ouder is', () => {
  const c = { date: '2026-12-02', amount_cents: 100 };
  assert.equal(newerBalance(c, null), true);
  assert.equal(newerBalance(c, { as_of: '2026-12-01' }), true);
  assert.equal(newerBalance(c, { as_of: '2026-12-02' }), true);
  assert.equal(newerBalance(c, { as_of: '2026-12-03' }), false);
  assert.equal(newerBalance(null, null), false);
});

test('de bankfunctie in Supabase gebruikt dezelfde regels als de app (npm run bank-delen)', async () => {
  const src = readFileSync(FUNCTION_FILE, 'utf8');
  assert.ok(src.includes(await sharedBlock()), 'Voer npm run bank-delen uit: de functie bank-koppeling loopt achter op src/lib/bankauto.js of bankimport.js.');
});

test('het gedeelde stuk werkt op zichzelf (zoals in de functie)', async () => {
  const block = await sharedBlock();
  const Gedeeld = new Function(`${block}\nreturn Gedeeld;`)();
  const { entries } = Gedeeld.autoImport(TX, []);
  assert.equal(entries.length, 3);
  assert.deepEqual(Gedeeld.AUTO_HOURS, [7, 12, 19]);
});
