import { useMemo, useState } from 'react';
import Icon from './Icon.jsx';
import { GiftIllustration } from './Illustrations.jsx';
import { money, parseAmount } from '../lib/format.js';
import { cleanLink, cleanName, groupWishes, linkLabel, people, samePerson, wishLine } from '../lib/wishes.js';

const COLORS = ['#0B7A5E', '#2856A6', '#C24E14', '#8A3FA0', '#B8860B', '#1F8A9E'];
const colorOf = (name) => COLORS[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % COLORS.length];

export function Avatar({ name, size = 34 }) {
  return <span className="wish-avatar" style={{ width: size, height: size, fontSize: size * 0.45, background: colorOf(name) }} aria-hidden="true">{name.charAt(0)}</span>;
}

export default function Wishes({ wishes: w, members = [], toast }) {
  const { wishes, act, error: loadError, ready } = w;
  const [who, setWho] = useState(''); // '' = iedereen
  const [extra, setExtra] = useState([]); // nieuwe namen die nog geen wens hebben
  const [text, setText] = useState('');
  const [open, setOpen] = useState(null); // null | wens | { nieuw, person, title }
  const [askName, setAskName] = useState(false);
  const [showBought, setShowBought] = useState(false);
  const [error, setError] = useState('');

  const names = useMemo(() => people(wishes, [...members, ...extra]), [wishes, members, extra]);
  const groups = useMemo(() => groupWishes(wishes, who ? [who] : names, who ? [who] : extra), [wishes, names, who, extra]);
  const openCount = (n) => wishes.filter((x) => !x.bought && samePerson(x.person, n)).length;
  const boughtCount = groups.reduce((s, g) => s + g.bought.length, 0);
  const nothing = !groups.some((g) => g.open.length || g.bought.length);

  async function quickAdd(e) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    if (!who) { setOpen({ nieuw: true, person: '', title: t }); setText(''); return; }
    setText(''); setError('');
    try { await act.add({ person: who, title: t }); toast(`Op de wenslijst van ${who}`); } catch (err) { setError(err.message); setText(t); }
  }

  function addPerson(name) {
    const n = cleanName(name);
    setAskName(false);
    if (!n) return;
    const known = names.find((x) => samePerson(x, n));
    if (!known) setExtra((x) => [...x, n]);
    setWho(known || n);
  }

  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="wish-people" role="group" aria-label="Voor wie?">
        <button className="pill" aria-pressed={!who} onClick={() => setWho('')}>Iedereen</button>
        {names.map((n) => (
          <button key={n} className="pill" aria-pressed={samePerson(who, n)} onClick={() => setWho(samePerson(who, n) ? '' : n)}>
            <Avatar name={n} size={24} /> {n}{openCount(n) ? <span className="wish-count">{openCount(n)}</span> : null}
          </button>
        ))}
        <button className="pill" onClick={() => setAskName(true)}><Icon name="plus" size={18} /> Iemand</button>
      </div>

      <form className="row" onSubmit={quickAdd}>
        <input className="input grow" value={text} onChange={(e) => setText(e.target.value)} placeholder={who ? `Wat zou ${who} leuk vinden?` : 'bv. Lego-brandweerwagen'} aria-label="Nieuw cadeau-idee" maxLength={120} enterKeyHint="done" />
        <button className="btn" disabled={!text.trim()} aria-label="Toevoegen" style={{ minHeight: 50, padding: '0 16px' }}><Icon name="plus" /></button>
      </form>

      {(error || loadError) && <div className="error">{error || loadError}</div>}

      {ready && nothing && !(who && extra.some((x) => samePerson(x, who))) && (
        <div className="card empty">
          <GiftIllustration />
          <b>{who ? `Nog niets voor ${who}` : 'Nog geen cadeau-ideeën'}</b>
          <span className="small muted">
            Hoor je iemand zeggen wat die graag zou hebben? Noteer het hier meteen. Zo heb je voor een verjaardag of Sinterklaas altijd ideeën bij de hand.
          </span>
        </div>
      )}

      <div className="stack stagger" style={{ gap: 14 }}>
        {groups.map((g) => (
          <section key={g.name} className="stack" style={{ gap: 6 }}>
            <div className="spread" style={{ paddingLeft: 4 }}>
              <span className="row" style={{ gap: 8 }}><Avatar name={g.name} size={28} /><b>{g.name}</b></span>
              <button className="tiny bold link" onClick={() => setOpen({ nieuw: true, person: g.name, title: '' })}><Icon name="plus" size={15} /> Idee</button>
            </div>
            <div className="card list">
              {g.open.map((x) => <WishRow key={x.id} w={x} onOpen={() => setOpen(x)} onTick={() => act.setBought(x.id, true).then(() => toast('Gekocht! Het staat nu bij "al gekocht"')).catch((e) => setError(e.message))} />)}
              {!g.open.length && <div className="small muted" style={{ padding: '14px 0' }}>{g.bought.length ? 'Alles gekocht. Nieuwe ideeën komen hier.' : `Nog niets. Wat zou ${g.name} leuk vinden?`}</div>}
              {showBought && g.bought.map((x) => <WishRow key={x.id} w={x} onOpen={() => setOpen(x)} onTick={() => act.setBought(x.id, false).catch((e) => setError(e.message))} />)}
            </div>
          </section>
        ))}
      </div>

      {boughtCount > 0 && (
        <button className="tiny bold link" style={{ alignSelf: 'center' }} onClick={() => setShowBought((s) => !s)}>
          {showBought ? 'Verberg wat al gekocht is' : `Toon wat al gekocht is (${boughtCount})`}
        </button>
      )}
      {boughtCount > 0 && !showBought && <span className="tiny muted" style={{ textAlign: 'center', marginTop: -8 }}>Verborgen, zodat niemand per ongeluk zijn verrassing ziet.</span>}

      {askName && <NameSheet onClose={() => setAskName(false)} onPick={addPerson} />}
      {open && (
        <WishSheet
          key={open.id || 'nieuw'}
          wish={open.nieuw ? null : open}
          initial={open.nieuw ? open : null}
          names={names}
          act={act}
          toast={toast}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

function WishRow({ w, onOpen, onTick }) {
  const line = wishLine(w, money);
  return (
    <div className={'check-row chore-row' + (w.bought ? ' done' : '')}>
      <button className="check" role="checkbox" aria-checked={Boolean(w.bought)} onClick={onTick} aria-label={`${w.title}: ${w.bought ? 'gekocht' : 'nog niet gekocht'}`} style={{ flex: 'none', paddingRight: 8 }}>
        <span className="box"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
      </button>
      <button className="chore-body" onClick={onOpen}>
        <span className="grow" style={{ minWidth: 0 }}>
          <span className="name">{w.title}</span>
          {(line || w.bought) && <span className="tiny muted chore-sub"><span className="note">{w.bought ? 'Gekocht' + (line ? ' · ' : '') : ''}{line}</span></span>}
        </span>
        {w.link && <Icon name="link" size={18} />}
      </button>
    </div>
  );
}

function NameSheet({ onClose, onPick }) {
  const [name, setName] = useState('');
  return (
    <div className="backdrop" onClick={onClose}>
      <form className="sheet" role="dialog" aria-modal="true" aria-label="Iemand toevoegen" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); onPick(name); }}>
        <div className="spread">
          <h2>Voor wie?</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Sluiten" style={{ background: 'var(--bg)' }}><Icon name="close" /></button>
        </div>
        <label className="field">Naam<input className="input" value={name} maxLength={40} placeholder="bv. Oma, Jonas, Tante Els" onChange={(e) => setName(e.target.value)} autoFocus /></label>
        <button className="btn" disabled={!name.trim()}><Icon name="check" /> Toevoegen</button>
      </form>
    </div>
  );
}

function WishSheet({ wish, initial, names, act, toast, onClose }) {
  const src = wish || initial || {};
  const [person, setPerson] = useState(src.person || '');
  const [other, setOther] = useState(false);
  const [title, setTitle] = useState(src.title || '');
  const [price, setPrice] = useState(src.price_cents ? String(src.price_cents / 100).replace('.', ',') : '');
  const [link, setLink] = useState(src.link || '');
  const [note, setNote] = useState(src.note || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);

  const priceCents = price.trim() ? parseAmount(price) : null;
  const url = cleanLink(link);
  const priceBad = price.trim() && priceCents == null;
  const linkBad = link.trim() && !url;
  const name = cleanName(person);
  const ok = name && title.trim() && !priceBad && !linkBad && !busy;

  async function save() {
    setBusy(true); setError('');
    const data = { person: name, title, note, link: url, price_cents: priceCents };
    try {
      if (wish) await act.update(wish.id, data); else await act.add(data);
      onClose();
      toast(wish ? 'Bewaard' : `Op de wenslijst van ${name}`);
    } catch (e) { setError(e.message); setBusy(false); }
  }

  async function run(fn, msg) {
    setBusy(true);
    try { await fn(); onClose(); if (msg) toast(msg); } catch (e) { setError(e.message); setBusy(false); }
  }

  const choices = names.filter((n) => n);
  return (
    <div className="backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Cadeau-idee" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '92dvh', overflowY: 'auto' }}>
        <div className="spread">
          <h2>{wish ? 'Cadeau-idee' : 'Nieuw cadeau-idee'}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Sluiten" style={{ background: 'var(--bg)' }}><Icon name="close" /></button>
        </div>

        <div className="stack" style={{ gap: 8 }}>
          <span className="small bold">Voor wie?</span>
          <div className="chips-wrap">
            {choices.map((n) => <button key={n} className="pill" aria-pressed={!other && samePerson(person, n)} onClick={() => { setOther(false); setPerson(n); }}><Avatar name={n} size={22} /> {n}</button>)}
            <button className="pill" aria-pressed={other || (person && !choices.some((n) => samePerson(n, person)))} onClick={() => { setOther(true); setPerson(''); }}><Icon name="plus" size={18} /> Iemand anders</button>
          </div>
          {(other || !choices.length) && <input className="input" value={person} maxLength={40} placeholder="Naam, bv. Oma" aria-label="Naam" onChange={(e) => setPerson(e.target.value)} autoFocus />}
        </div>

        <label className="field">Wat vindt {name || 'die persoon'} leuk?<input className="input" value={title} maxLength={120} placeholder="bv. Puzzel van 1000 stukjes" onChange={(e) => setTitle(e.target.value)} autoFocus={Boolean(name) && !title} /></label>
        <label className="field">Ongeveer hoeveel? (mag leeg)<input className="input" value={price} inputMode="decimal" placeholder="bv. 25" onChange={(e) => setPrice(e.target.value)} /></label>
        {priceBad && <span className="tiny" style={{ color: 'var(--orange)', marginTop: -8 }}>Typ alleen een bedrag, bv. 25 of 19,99.</span>}
        <label className="field">Link naar de winkel (mag leeg)<input className="input" value={link} inputMode="url" placeholder="bv. plak hier een link van bol.com" onChange={(e) => setLink(e.target.value)} /></label>
        {linkBad && <span className="tiny" style={{ color: 'var(--orange)', marginTop: -8 }}>Dat lijkt geen webadres. Zet uitleg liever hieronder.</span>}
        <label className="field">Extra uitleg (mag leeg)<textarea className="input textarea" value={note} maxLength={1000} rows={2} placeholder="bv. maat 128, liefst in het blauw" onChange={(e) => setNote(e.target.value)} /></label>

        {error && <div className="error">{error}</div>}
        <button className="btn" disabled={!ok} onClick={save}><Icon name="check" /> {busy ? 'Bewaren…' : 'Bewaren'}</button>

        {wish && (
          <>
            {wish.link && <a className="btn ghost" href={wish.link} target="_blank" rel="noopener noreferrer"><Icon name="link" /> Open {linkLabel(wish.link)}</a>}
            <button className="btn ghost" disabled={busy} onClick={() => run(() => act.setBought(wish.id, !wish.bought), wish.bought ? 'Terug op de wenslijst' : 'Gekocht!')}>
              <Icon name={wish.bought ? 'repeat' : 'gift'} /> {wish.bought ? 'Toch nog niet gekocht' : 'Gekocht'}
            </button>
            {!confirm
              ? <button className="btn danger" disabled={busy} onClick={() => setConfirm(true)}><Icon name="trash" /> Verwijderen</button>
              : (
                <div className="row">
                  <button className="btn ghost grow" onClick={() => setConfirm(false)}>Nee</button>
                  <button className="btn danger grow" disabled={busy} onClick={() => run(() => act.remove(wish.id), 'Verwijderd')}>Ja, verwijderen</button>
                </div>
              )}
          </>
        )}
      </div>
    </div>
  );
}
