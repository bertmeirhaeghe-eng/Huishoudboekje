// Automatisch importeren van de bank, drie keer per dag (7u, 12u en 19u, Belgische tijd).
//
// Dit draait niet in de app maar in de Supabase-functie "bank-koppeling", die door een geplande
// taak in de database (pg_cron) wordt opgeroepen. De functie gebruikt exact dezelfde regels als
// het importscherm: `npm run bank-delen` plakt dit bestand (met wat het nodig heeft uit
// bankimport.js) in supabase/functions/bank-koppeling/index.ts. Een test controleert dat dat
// stuk niet achterloopt.

import { apiClosing, markDuplicates, readBankApi, shiftDate, NEAR_BEFORE, NEAR_AFTER } from './bankimport.js';

export const AUTO_HOURS = [7, 12, 19];
export const AUTO_TZ = 'Europe/Brussels';

// Het uur in België (0-23) op een bepaald moment. Houdt rekening met zomer- en wintertijd.
export function localHour(when = new Date(), tz = AUTO_TZ) {
  const h = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: tz }).format(when);
  return Number(h) % 24;
}

// De datum in België (YYYY-MM-DD).
export function localDay(when = new Date(), tz = AUTO_TZ) {
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: tz }).format(when);
}

// Is het nu tijd om op te halen? De geplande taak loopt in UTC op de uren die in de zomer én in de
// winter op 7u, 12u en 19u Belgische tijd vallen; hier houden we alleen het juiste uur over.
export function isAutoHour(when = new Date(), hours = AUTO_HOURS, tz = AUTO_TZ) {
  return hours.includes(localHour(when, tz));
}

// Welke periode van boekingen moeten we bekijken om dubbels te vinden?
export function dupWindow(rows) {
  const dates = rows.map((r) => r.date).sort();
  if (!dates.length) return null;
  return { from: shiftDate(dates[0], -NEAR_BEFORE), to: shiftDate(dates[dates.length - 1], NEAR_AFTER) };
}

// Verrichtingen van de bank omzetten naar boekingen om te bewaren, zonder wat er al staat.
// Zelfde regels als het importscherm: wat er al staat (zelfde dag, bedrag en soort) en wat er
// misschien al staat (een paar dagen verschil, bv. zelf ingesproken) wordt overgeslagen.
// existing = boekingen van hetzelfde boekje in de periode van dupWindow().
// Geeft { rows, entries, skipped, closing } terug:
//   rows     alle verrichtingen zoals gelezen (voor de rekeningstand)
//   entries  wat bewaard moet worden: { book, type, amount_cents, category, date, note }
//   skipped  hoeveel er al stonden
//   closing  de echte stand volgens de bank, of null
export function autoImport(transactions, existing, { book = 'gezin', balances = [] } = {}) {
  const rows = readBankApi(transactions);
  const marked = markDuplicates(rows, (existing || []).filter((e) => (e.book || 'gezin') === book));
  const entries = marked
    .filter((r) => !r.dup && !r.maybe)
    .map((r) => ({
      book,
      type: r.type,
      amount_cents: r.amount_cents,
      category: book === 'zaak' ? (r.type === 'in' ? 'andere_zaak_in' : 'andere_zaak') : r.category,
      date: r.date,
      note: r.note || null,
    }));
  return { rows, entries, skipped: marked.length - entries.length, closing: apiClosing(rows, balances) };
}

// Mag de stand van de bank de huidige stand vervangen? Alleen als ze niet ouder is (zelfde regel als de app).
export function newerBalance(closing, current) {
  return Boolean(closing && (!current || closing.date >= String(current.as_of).slice(0, 10)));
}
