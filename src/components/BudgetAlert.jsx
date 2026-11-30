import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import CatIcon from './CatIcon.jsx';
import { category } from '../lib/categories.js';
import { money } from '../lib/format.js';
import { alertKey, alertText } from '../lib/budgetalert.js';

// Bovenaan het overzicht: welke budgetten zijn deze maand bijna op of overschreden?
// "Oké, gezien" verbergt de melding tot er iets nieuws bijkomt (een andere categorie, of van bijna op naar over).
const KEY = 'boekje-budgetmelding';

function seen(id) {
  try { return (localStorage.getItem(`${KEY}-${id}`) || '').split(',').filter(Boolean); } catch { return []; }
}
function markSeen(id, key) {
  try { localStorage.setItem(`${KEY}-${id}`, key); } catch { /* niet erg */ }
}

export default function BudgetAlert({ alerts, storeId, onPick, onOpenBudgets }) {
  const [done, setDone] = useState(() => seen(storeId));
  useEffect(() => setDone(seen(storeId)), [storeId]);
  if (!alerts.length) return null;
  const nieuw = alerts.some((a) => !done.includes(`${a.id}:${a.level}`));
  if (!nieuw) return null;

  const over = alerts.filter((a) => a.level === 'over').length;
  const title = over === alerts.length
    ? (over === 1 ? 'Een budget is overschreden' : `${over} budgetten zijn overschreden`)
    : over > 0 ? 'Let op je budgetten'
    : alerts.length === 1 ? 'Een budget is bijna op' : `${alerts.length} budgetten zijn bijna op`;

  return (
    <section className={'budget-alert' + (over ? ' over' : '')} role="status" aria-label="Melding budget">
      <div className="row" style={{ gap: 10 }}>
        <span className="tile-ico"><Icon name="alert" size={20} /></span>
        <b className="grow">{title}</b>
      </div>
      <div className="stack" style={{ gap: 6 }}>
        {alerts.slice(0, 4).map((a) => (
          <button key={a.id} className="budget-alert-row" onClick={() => onPick?.(a.id)} aria-label={`${alertText(a, category(a.id).name, money)}. Tik om de uitgaven te zien.`}>
            <CatIcon id={a.id} size={18} />
            <span className="grow">
              <span className="small" style={{ display: 'block' }}>{alertText(a, category(a.id).name, money)}</span>
              <span className={'meter' + (a.level === 'over' ? ' over' : ' warn')}><span style={{ width: `${Math.min(100, Math.round(a.ratio * 100))}%` }} /></span>
            </span>
          </button>
        ))}
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn ghost grow" onClick={onOpenBudgets}>Budgetten bekijken</button>
        <button className="btn ghost grow" onClick={() => { const k = alertKey(alerts); markSeen(storeId, k); setDone(k.split(',')); }}>Oké, gezien</button>
      </div>
    </section>
  );
}
