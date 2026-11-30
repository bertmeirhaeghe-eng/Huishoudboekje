// Spaardoelen: waarvoor spaar je (bv. vakantie), hoeveel heb je nodig en hoeveel staat er al opzij.
// Alles in centen. Het opzijgezette geld is een eigen teller: het telt niet mee als uitgave.

import { monthKey } from './format.js';

export const GOAL_EMOJIS = ['✈️', '🏖️', '🚗', '🏠', '🎁', '🎄', '🚲', '🎓', '💻', '🛟', '💍', '🐶'];

// Aantal maanden waarin je nog kan sparen: de maand van vandaag telt mee, de maand van de datum niet
// (spaar je voor een vakantie in juli, dan moet het geld er eind juni zijn). Minstens 1.
export function monthsLeft(deadline, today) {
  if (!deadline) return null;
  const [y1, m1] = monthKey(new Date(today + 'T12:00:00')).split('-').map(Number);
  const [y2, m2] = deadline.slice(0, 7).split('-').map(Number);
  return Math.max(1, (y2 - y1) * 12 + (m2 - m1));
}

export function goalProgress(goal, today) {
  const target = Math.max(0, goal.target_cents || 0);
  const saved = Math.max(0, goal.saved_cents || 0);
  const left = Math.max(0, target - saved);
  const done = target > 0 && saved >= target;
  const ratio = target > 0 ? Math.min(1, saved / target) : 0;
  const late = Boolean(goal.deadline && !done && goal.deadline < today);
  const months = done || late ? null : monthsLeft(goal.deadline, today);
  // Afgerond naar boven op hele euro's: dan haal je het zeker.
  const perMonth = months ? Math.ceil(left / months / 100) * 100 : null;
  return { target, saved, left, done, ratio, pct: Math.floor(ratio * 100), late, months, perMonth };
}

// Eerst wat nog loopt (vroegste datum eerst, zonder datum daarna), dan wat al bereikt is.
export function sortGoals(goals, today) {
  return [...goals].sort((a, b) => {
    const da = goalProgress(a, today).done;
    const db = goalProgress(b, today).done;
    if (da !== db) return da ? 1 : -1;
    if ((a.deadline || '9999') !== (b.deadline || '9999')) return (a.deadline || '9999') < (b.deadline || '9999') ? -1 : 1;
    return String(a.created_at || '').localeCompare(String(b.created_at || ''));
  });
}

// Geld erbij (+) of eraf (−). Nooit onder nul.
export function addSaved(goal, deltaCents) {
  return Math.max(0, (goal.saved_cents || 0) + deltaCents);
}

// Controle voor een nieuw of gewijzigd doel. Geeft een foutzin terug, of '' als alles klopt.
export function checkGoal({ name, target_cents }) {
  if (!String(name || '').trim()) return 'Geef je spaardoel een naam, bv. Vakantie.';
  if (!target_cents || target_cents <= 0) return 'Hoeveel heb je nodig? Typ een bedrag, bv. 1500.';
  if (target_cents >= 100000000) return 'Dat bedrag is te groot.';
  return '';
}
