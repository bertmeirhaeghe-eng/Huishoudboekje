// Meldingen als een budget bijna op is of overschreden is.
// Pure functies: geen database, geen scherm. Zo zijn ze makkelijk te testen.

// Vanaf hoeveel procent van het budget waarschuwen we?
export const BIJNA = 0.8;

// Hoe staat één categorie ervoor? null = geen budget of nog ruim genoeg over.
export function budgetLevel(used, max) {
  if (!max || max <= 0) return null;
  if (used > max) return 'over';
  if (used >= max * BIJNA) return 'bijna';
  return null;
}

// Alle categorieën die bijna op of over budget zijn. Wie over budget zit, komt eerst.
// byCategory en budgets: { categorie: centen }.
export function budgetAlerts(byCategory = {}, budgets = {}) {
  const out = [];
  for (const [id, max] of Object.entries(budgets)) {
    const used = byCategory[id] || 0;
    const level = budgetLevel(used, max);
    if (level) out.push({ id, used, max, level, left: max - used, ratio: used / max });
  }
  return out.sort((a, b) => (a.level === b.level ? b.ratio - a.ratio : a.level === 'over' ? -1 : 1));
}

// Gaat een categorie door deze nieuwe uitgave(n) over een grens (80% of 100%)?
// Dan krijg je die categorie terug, anders null. Was de grens al eerder gehaald, dan
// zeuren we niet opnieuw bij elke kleine aankoop.
export function crossedAlerts(before = {}, after = {}, budgets = {}) {
  const rank = { bijna: 1, over: 2 };
  return budgetAlerts(after, budgets).filter((a) => (rank[budgetLevel(before[a.id] || 0, a.max)] || 0) < rank[a.level]);
}

// Korte zin voor een melding, in gewone taal.
// name = naam van de categorie, money = functie die centen mooi toont.
export function alertText(a, name, money) {
  if (a.level === 'over') return `${name}: ${money(-a.left, { round: true })} over het budget`;
  if (a.left === 0) return `${name}: budget is op`;
  return `${name}: nog ${money(a.left, { round: true })} van ${money(a.max, { round: true })}`;
}

// Een sleutel die verandert zodra er iets nieuws te melden is.
// Wie de melding wegklikt, ziet ze pas terug als er een categorie bijkomt of erger wordt.
export function alertKey(alerts) {
  return alerts.map((a) => `${a.id}:${a.level}`).sort().join(',');
}
