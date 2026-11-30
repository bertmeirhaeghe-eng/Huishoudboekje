import { useMemo, useState } from 'react';
import Icon from './Icon.jsx';
import { money, monthLabel, parseAmount, todayISO } from '../lib/format.js';
import { GOAL_EMOJIS, addSaved, checkGoal, goalProgress, sortGoals } from '../lib/goals.js';

const QUICK = [1000, 2500, 5000, 10000];

// Uitleg onder de balk: wat er nog moet, en hoeveel per maand als er een datum is.
function hint(p, goal) {
  if (p.done) return 'Doel bereikt! 🎉';
  const when = goal.deadline ? monthLabel(goal.deadline.slice(0, 7)) : '';
  if (p.late) return `Nog ${money(p.left, { round: true })}. De datum (${when}) is voorbij.`;
  if (p.perMonth) return `Nog ${money(p.left, { round: true })} · spaar ${money(p.perMonth, { round: true })} per maand tegen ${when}`;
  return `Nog ${money(p.left, { round: true })} te gaan`;
}

// Het blok op het overzicht: kort, met de balkjes. Tik om alles te zien.
export function GoalsTeaser({ goals, onOpen }) {
  const today = todayISO();
  const list = useMemo(() => sortGoals(goals, today), [goals, today]);
  if (!list.length) {
    return (
      <button className="card tile-wide" onClick={onOpen}>
        <span className="tile-ico green" aria-hidden="true" style={{ fontSize: 20 }}>🎯</span>
        <span className="grow"><b style={{ display: 'block' }}>Spaardoel maken</b><span className="tiny muted">Bv. voor de vakantie of een nieuwe fiets</span></span>
        <Icon name="next" size={18} />
      </button>
    );
  }
  return (
    <button className="card goal-teaser" onClick={onOpen} aria-label="Spaardoelen openen">
      <div className="spread" style={{ marginBottom: 10 }}>
        <h2>Spaardoelen</h2>
        <Icon name="next" size={18} />
      </div>
      <div className="stack" style={{ gap: 12 }}>
        {list.slice(0, 3).map((g) => {
          const p = goalProgress(g, today);
          return (
            <div key={g.id}>
              <div className="spread small" style={{ marginBottom: 6 }}>
                <span className="row" style={{ gap: 8, minWidth: 0 }}><span aria-hidden="true">{g.emoji}</span><span className="bold ellipsis">{g.name}</span></span>
                <span className="muted" style={{ whiteSpace: 'nowrap' }}>{p.done ? 'Bereikt 🎉' : `${p.pct}%`}</span>
              </div>
              <div className={'meter goal' + (p.done ? ' done' : '')}><span style={{ width: `${Math.round(p.ratio * 100)}%` }} /></div>
            </div>
          );
        })}
        {list.length > 3 && <span className="tiny muted">En nog {list.length - 3} {list.length - 3 === 1 ? 'doel' : 'doelen'}</span>}
      </div>
    </button>
  );
}

export default function Goals({ household, book, goals, onSave, onDelete, onBack, toast }) {
  const today = todayISO();
  const list = useMemo(() => sortGoals(goals, today), [goals, today]);
  const [openId, setOpenId] = useState(null);
  const [creating, setCreating] = useState(false);
  const open = list.find((g) => g.id === openId) || null;
  const zaak = book === 'zaak';
  const totalSaved = list.reduce((s, g) => s + (g.saved_cents || 0), 0);

  return (
    <div className="stack">
      <div className="row">
        <button className="icon-btn" onClick={onBack} aria-label="Terug"><Icon name="back" /></button>
        <h1 className="grow">Spaardoelen {zaak ? '(zaak)' : ''}</h1>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Waarvoor spaar je? Zet geld opzij en zie de balk vollopen. {list.length > 0 && <>Samen al <b>{money(totalSaved, { round: true })}</b> opzij.</>}
      </p>

      {list.length === 0 && (
        <div className="card empty">
          <span style={{ fontSize: 48 }} aria-hidden="true">🐷</span>
          <b>Nog geen spaardoelen</b>
          <span className="small muted">Bv. "Vakantie", € 1.500, tegen juli. De app rekent uit hoeveel je per maand opzij moet zetten.</span>
        </div>
      )}

      <div className="stack stagger" style={{ gap: 10 }}>
        {list.map((g) => {
          const p = goalProgress(g, today);
          return (
            <button key={g.id} className={'card goal-card' + (p.done ? ' done' : '')} onClick={() => setOpenId(g.id)}>
              <span className="goal-emoji" aria-hidden="true">{g.emoji}</span>
              <span className="grow stack" style={{ gap: 6, minWidth: 0 }}>
                <span className="spread">
                  <b className="ellipsis">{g.name}</b>
                  <span className="small bold" style={{ whiteSpace: 'nowrap' }}>{p.pct}%</span>
                </span>
                <span className={'meter goal' + (p.done ? ' done' : '')}><span style={{ width: `${Math.round(p.ratio * 100)}%` }} /></span>
                <span className="tiny muted">{money(p.saved, { round: true })} van {money(p.target, { round: true })}</span>
                <span className="tiny" style={{ color: p.late ? 'var(--orange)' : p.done ? 'var(--green)' : undefined }}>{hint(p, g)}</span>
              </span>
            </button>
          );
        })}
      </div>

      <button className={'btn' + (zaak ? ' blue' : '')} onClick={() => setCreating(true)}><Icon name="plus" /> Nieuw spaardoel</button>

      {creating && (
        <GoalForm
          zaak={zaak}
          onClose={() => setCreating(false)}
          onSave={async (data) => {
            await onSave({ ...data, household_id: household.id, book, saved_cents: 0 });
            setCreating(false);
            toast(`${data.emoji} Spaardoel ${data.name} gemaakt`);
          }}
        />
      )}

      {open && (
        <GoalSheet
          goal={open}
          zaak={zaak}
          onClose={() => setOpenId(null)}
          onSave={onSave}
          onDelete={async () => { await onDelete(open.id); setOpenId(null); toast('Spaardoel verwijderd'); }}
          toast={toast}
        />
      )}
    </div>
  );
}

// Een doel openen: geld erbij of eraf, aanpassen of verwijderen.
function GoalSheet({ goal, zaak, onClose, onSave, onDelete, toast }) {
  const today = todayISO();
  const p = goalProgress(goal, today);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);

  async function change(sign) {
    const cents = parseAmount(text);
    if (!cents) { setError('Typ een bedrag of tik op een knop hierboven.'); return; }
    if (sign < 0 && cents > p.saved) { setError(`Er staat maar ${money(p.saved)} opzij.`); return; }
    setBusy(true);
    setError('');
    try {
      const saved = addSaved(goal, sign * cents);
      await onSave({ ...goal, saved_cents: saved });
      setText('');
      const reached = !p.done && goalProgress({ ...goal, saved_cents: saved }, today).done;
      toast(reached ? `🎉 Doel bereikt: ${goal.name}!` : sign > 0 ? `+ ${money(cents)} voor ${goal.name}` : `− ${money(cents)} van ${goal.name}`);
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  }

  if (editing) {
    return (
      <GoalForm
        goal={goal}
        zaak={zaak}
        onClose={() => setEditing(false)}
        onSave={async (data) => { await onSave({ ...goal, ...data }); setEditing(false); }}
      />
    );
  }

  return (
    <div className="backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={goal.name} onClick={(e) => e.stopPropagation()}>
        <div className="spread">
          <div className="row" style={{ minWidth: 0 }}>
            <span className="goal-emoji" aria-hidden="true">{goal.emoji}</span>
            <div style={{ minWidth: 0 }}>
              <div className="bold ellipsis">{goal.name}</div>
              <div className="tiny muted">Doel: {money(p.target)}{goal.deadline ? ` · tegen ${monthLabel(goal.deadline.slice(0, 7))}` : ''}</div>
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Sluiten" style={{ background: 'var(--bg)' }}><Icon name="close" /></button>
        </div>

        <div className="amount-display in" style={{ fontSize: 36 }}>{money(p.saved)}</div>
        <div className={'meter goal big' + (p.done ? ' done' : '')}><span style={{ width: `${Math.round(p.ratio * 100)}%` }} /></div>
        <div className="small" style={{ textAlign: 'center' }}>{hint(p, goal)}</div>

        <div className="stack" style={{ gap: 8 }}>
          <span className="tiny bold muted">Hoeveel?</span>
          <div className="chips-wrap">
            {QUICK.map((c) => (
              <button key={c} className="pill" aria-pressed={parseAmount(text) === c} onClick={() => { setText(String(c / 100)); setError(''); }}>{money(c, { round: true })}</button>
            ))}
            {p.left > 0 && !QUICK.includes(p.left) && (
              <button className="pill" aria-pressed={parseAmount(text) === p.left} onClick={() => { setText((p.left / 100).toFixed(2).replace('.', ',')); setError(''); }}>Alles: {money(p.left, { round: p.left % 100 === 0 })}</button>
            )}
          </div>
          <div style={{ position: 'relative' }}>
            <span className="muted" style={{ position: 'absolute', left: 14, top: 14 }}>€</span>
            <input className="input" inputMode="decimal" aria-label="Bedrag" style={{ paddingLeft: 30, fontSize: 20 }} value={text} placeholder="ander bedrag" onChange={(e) => { setText(e.target.value); setError(''); }} onKeyDown={(e) => e.key === 'Enter' && change(1)} />
          </div>
        </div>
        {error && <div className="error">{error}</div>}
        <div className="row">
          <button className="btn ghost grow" disabled={busy || p.saved === 0} onClick={() => change(-1)}><Icon name="minus" /> Eraf</button>
          <button className={'btn grow' + (zaak ? ' blue' : '')} disabled={busy} onClick={() => change(1)}><Icon name="plus" /> Erbij</button>
        </div>
        <span className="tiny muted">Dit is je eigen spaarteller: het telt niet mee bij de uitgaven.</span>

        <button className="btn ghost" onClick={() => setEditing(true)}><Icon name="edit" /> Naam, bedrag of datum aanpassen</button>
        {!confirm ? (
          <button className="btn danger" onClick={() => setConfirm(true)}><Icon name="trash" /> Verwijderen</button>
        ) : (
          <div className="stack" style={{ gap: 8 }}>
            <span className="small" style={{ textAlign: 'center' }}>Zeker? Het doel en de teller verdwijnen.</span>
            <div className="row">
              <button className="btn ghost grow" onClick={() => setConfirm(false)}>Nee</button>
              <button className="btn danger grow" onClick={onDelete}>Ja, verwijderen</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// Nieuw doel maken of een bestaand aanpassen.
function GoalForm({ goal, zaak, onClose, onSave }) {
  const [name, setName] = useState(goal?.name || '');
  const [emoji, setEmoji] = useState(goal?.emoji || GOAL_EMOJIS[0]);
  const [amount, setAmount] = useState(goal ? String(goal.target_cents / 100).replace('.', ',') : '');
  const [deadline, setDeadline] = useState(goal?.deadline ? goal.deadline.slice(0, 7) : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const thisMonth = todayISO().slice(0, 7);

  async function save() {
    const data = { name: name.trim().slice(0, 60), emoji, target_cents: parseAmount(amount) || 0, deadline: deadline ? `${deadline}-01` : null };
    const problem = checkGoal(data);
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError('');
    try { await onSave(data); } catch (e) { setError(e.message); setBusy(false); }
  }

  return (
    <div className="backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={goal ? 'Spaardoel aanpassen' : 'Nieuw spaardoel'} onClick={(e) => e.stopPropagation()}>
        <div className="spread">
          <h2>{goal ? 'Spaardoel aanpassen' : 'Nieuw spaardoel'}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Sluiten" style={{ background: 'var(--bg)' }}><Icon name="close" /></button>
        </div>
        <label className="field">
          Waarvoor spaar je?
          <input className="input" autoFocus={!goal} maxLength={60} value={name} placeholder="bv. Vakantie" onChange={(e) => { setName(e.target.value); setError(''); }} />
        </label>
        <div className="stack" style={{ gap: 6 }}>
          <span className="small bold">Prentje</span>
          <div className="emoji-pick" role="group" aria-label="Prentje">
            {GOAL_EMOJIS.map((e) => (
              <button key={e} aria-pressed={emoji === e} onClick={() => setEmoji(e)}>{e}</button>
            ))}
          </div>
        </div>
        <label className="field">
          Hoeveel heb je nodig?
          <div style={{ position: 'relative' }}>
            <span className="muted" style={{ position: 'absolute', left: 14, top: 14 }}>€</span>
            <input className="input" inputMode="decimal" style={{ paddingLeft: 30, fontSize: 20 }} value={amount} placeholder="bv. 1500" onChange={(e) => { setAmount(e.target.value); setError(''); }} />
          </div>
        </label>
        <label className="field">
          Tegen wanneer? <span className="tiny muted" style={{ fontWeight: 400 }}>Mag leeg blijven. Met een datum rekent de app uit hoeveel je per maand opzij moet zetten.</span>
          <input className="input" type="month" min={thisMonth} value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </label>
        {error && <div className="error">{error}</div>}
        <button className={'btn' + (zaak ? ' blue' : '')} disabled={busy} onClick={save}><Icon name="check" /> {busy ? 'Bewaren…' : goal ? 'Bewaren' : 'Spaardoel maken'}</button>
      </div>
    </div>
  );
}
