import { useEffect, useMemo, useState } from 'react';
import Icon from './Icon.jsx';
import CatIcon from './CatIcon.jsx';
import { store } from '../lib/store.js';
import { category } from '../lib/categories.js';
import { dayLabel, money, todayISO } from '../lib/format.js';
import { PERIODS, findSubscriptions, getMarks, saveMarks, sortSubscriptions } from '../lib/subscriptions.js';

const shortDate = (iso) => dayLabel(iso).replace(/^(maandag|dinsdag|woensdag|donderdag|vrijdag|zaterdag|zondag) /, '');

// Abonnementen en vaste kosten: wat gaat er elke maand vast van de rekening, en wat kan weg?
export default function Subscriptions({ refresh, household, isOwner, book, setBook, onBack }) {
  const [all, setAll] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [showStopped, setShowStopped] = useState(false);
  const [marks, setMarksState] = useState(() => getMarks(household.id, book));
  useEffect(() => setMarksState(getMarks(household.id, book)), [household.id, book]);

  useEffect(() => {
    let live = true;
    store.listEntries(household.id, '2000-01-01', todayISO())
      .then((e) => { if (live) { setAll(e); setError(''); } })
      .catch((err) => live && setError(err.message));
    return () => { live = false; };
  }, [household.id, refresh]);

  const found = useMemo(() => findSubscriptions((all || []).filter((e) => e.book === book)), [all, book]);
  const g = useMemo(() => sortSubscriptions(found, marks), [found, marks]);
  const zaak = book === 'zaak';

  function mark(item, choice) {
    const next = { ...marks };
    if (choice) next[item.id] = { choice, at: todayISO() }; else delete next[item.id];
    saveMarks(household.id, book, next);
    setMarksState(next);
    setOpen(null);
  }

  const stoppedCount = g.gestopt.length + g.verborgen.length;
  const nothing = all && found.length === 0;

  return (
    <div className="stack subs">
      <div className="row">
        <button className="icon-btn" onClick={onBack} aria-label="Terug naar het overzicht"><Icon name="back" /></button>
        <div className="grow">
          <h1>Abonnementen</h1>
          <div className="tiny muted">{zaak ? 'Zaak (vennootschap)' : 'Gezin'} · wat elke maand vast van de rekening gaat</div>
        </div>
        <span className="tile-ico" style={{ width: 44, height: 44, background: '#EEE7FB', color: '#6A3DBA' }}><Icon name="repeat" size={22} /></span>
      </div>

      {isOwner && (
        <div className="seg" role="group" aria-label="Boekje">
          <button aria-pressed={!zaak} onClick={() => setBook('gezin')}>Gezin</button>
          <button aria-pressed={zaak} onClick={() => setBook('zaak')}>Zaak (vennootschap)</button>
        </div>
      )}

      {error && <div className="error">{error}</div>}
      {!all && !error && <div className="card small muted">Even zoeken…</div>}

      {nothing && (
        <div className="card empty">
          <b>Nog geen vaste betalingen gevonden</b>
          <span className="small muted">De app zoekt betalingen die elke week, maand, kwartaal of jaar terugkomen met hetzelfde bedrag. Importeer een paar maanden bankafschriften (onder Meer), dan verschijnen ze hier vanzelf.</span>
        </div>
      )}

      {all && found.length > 0 && (
        <>
          <section className={'hero' + (zaak ? ' zaak' : '')} aria-label="Elke maand vast">
            <span className="small bold" style={{ opacity: 0.92 }}>Elke maand vast</span>
            <span className="big">{money(g.perMonth)}</span>
            <span className="small" style={{ opacity: 0.92, marginTop: -6 }}>Dat is <b>{money(g.perYear, { round: true })}</b> per jaar</span>
            <div className="spread small">
              <span>Abonnementen: <b>{money(g.abonnementMonth)}</b></span>
              <span>Vaste lasten: <b>{money(g.vastMonth)}</b></span>
            </div>
          </section>

          {g.saved > 0 && (
            <div className="notice ok-notice"><Icon name="check" size={18} /><span>Goed bezig! Wat je opzegde, bespaart je <b>{money(g.saved, { round: true })} per jaar</b>.</span></div>
          )}

          {g.unchecked > 0 && (
            <div className="notice"><b>Gebruik je ze nog allemaal?</b> Tik op een abonnement en kies <i>Ik hou het</i> of <i>Opzeggen</i>. Zo vind je snel wat weg mag.</div>
          )}

          <div className="two-col">
            <div className="stack">
              {g.opzeggen.length > 0 && (
                <Group title="Nog op te zeggen" items={g.opzeggen} onOpen={setOpen} />
              )}
              <Group
                title="Abonnementen"
                hint="Wat je kan opzeggen"
                total={g.abonnementMonth - g.opzeggen.reduce((t, x) => t + x.per_month_cents, 0)}
                items={g.abonnement}
                onOpen={setOpen}
                empty="Geen abonnementen gevonden."
              />
            </div>
            <div className="stack">
              <Group title="Vaste lasten" hint="Krediet, huur, energie, verzekering" total={g.vastMonth} items={g.vast} onOpen={setOpen} empty="Geen vaste lasten gevonden." />
              {g.opgezegd.length > 0 && <Group title="Opgezegd" items={g.opgezegd} onOpen={setOpen} faded />}
              {stoppedCount > 0 && (
                <button className="link small" style={{ alignSelf: 'flex-start', minHeight: 44, border: 0, background: 'none', padding: '0 4px', fontWeight: 700, color: 'var(--muted)' }} onClick={() => setShowStopped((v) => !v)} aria-expanded={showStopped}>
                  {showStopped ? 'Verberg' : 'Toon'} gestopte en verborgen betalingen ({stoppedCount})
                </button>
              )}
              {showStopped && g.gestopt.length > 0 && <Group title="Gestopt" items={g.gestopt} onOpen={setOpen} faded />}
              {showStopped && g.verborgen.length > 0 && <Group title="Geen abonnement (verborgen)" items={g.verborgen} onOpen={setOpen} faded />}
            </div>
          </div>
          <span className="tiny muted">De app herkent vaste betalingen aan dezelfde omschrijving en (bijna) hetzelfde bedrag met een vast ritme. Je keuzes worden op dit toestel bewaard.</span>
        </>
      )}

      {open && <SubSheet item={open} zaak={zaak} onClose={() => setOpen(null)} onMark={(c) => mark(open, c)} />}
    </div>
  );
}

function Group({ title, hint, total, items, onOpen, empty, faded = false }) {
  return (
    <section className="stack" style={{ gap: 8 }}>
      <div className="spread" style={{ alignItems: 'baseline' }}>
        <h2>{title}</h2>
        {total > 0 && <span className="small bold muted">{money(total)} / maand</span>}
      </div>
      {hint && <span className="tiny muted" style={{ marginTop: -6 }}>{hint}</span>}
      {items.length === 0 ? (
        <div className="card small muted">{empty}</div>
      ) : (
        <div className={'card list' + (faded ? ' faded' : '')}>
          {items.map((s) => <Row key={s.id} s={s} onClick={() => onOpen(s)} />)}
        </div>
      )}
    </section>
  );
}

function Row({ s, onClick }) {
  const p = PERIODS[s.period];
  const tags = [];
  if (s.cancelled) tags.push(<span key="g" className="sub-tag ok">Opgezegd · {money(s.per_year_cents, { round: true })} / jaar bespaard</span>);
  else if (s.stillPaid) tags.push(<span key="p" className="sub-tag warn">Nog betaald</span>);
  else if (s.choice === 'opzeggen') tags.push(<span key="o" className="sub-tag warn">Op te zeggen</span>);
  if (s.rise && s.active && !s.cancelled) tags.push(<span key="r" className="sub-tag warn">Duurder</span>);
  if (s.isNew && !s.choice) tags.push(<span key="n" className="sub-tag new">Nieuw</span>);
  if (s.choice === 'hou') tags.push(<span key="h" className="sub-tag ok">✓ nodig</span>);
  return (
    <button className="entry" onClick={onClick}>
      <CatIcon id={s.category} />
      <span className="grow" style={{ minWidth: 0 }}>
        <span className="ellipsis" style={{ display: 'block', fontWeight: 600 }}>{s.note}</span>
        <span className="tiny muted">
          {s.active && !s.cancelled ? `${p.label} · volgende rond ${shortDate(s.next)}` : `laatst ${shortDate(s.last)}`}
        </span>
        {tags.length > 0 && <span className="sub-tags">{tags}</span>}
      </span>
      <span style={{ textAlign: 'right' }}>
        <span className="amt" style={{ display: 'block' }}>{money(s.amount_cents)}</span>
        <span className="tiny muted">{s.period === 'jaar' ? `${money(s.per_month_cents)} / maand` : `${money(s.per_year_cents, { round: true })} / jaar`}</span>
      </span>
    </button>
  );
}

function SubSheet({ item, zaak, onClose, onMark }) {
  const c = category(item.category);
  const p = PERIODS[item.period];
  return (
    <div className="backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={item.note} onClick={(e) => e.stopPropagation()}>
        <div className="spread">
          <div className="row" style={{ minWidth: 0 }}>
            <CatIcon id={item.category} selected />
            <div style={{ minWidth: 0 }}>
              <div className="bold ellipsis">{item.note}</div>
              <div className="tiny muted">{c.name} · {item.kind === 'vast' ? 'vaste last' : 'abonnement'}</div>
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Sluiten" style={{ background: 'var(--bg)' }}><Icon name="close" /></button>
        </div>

        <div className="amount-display" style={{ fontSize: 36 }}>{money(item.amount_cents)}</div>
        <div className="small muted" style={{ textAlign: 'center', marginTop: -6 }}>
          {p.label} · <b>{money(item.per_year_cents, { round: true })} per jaar</b>
        </div>

        {item.cancelled && <div className="notice ok-notice"><Icon name="check" size={18} /><span>Opgezegd: sinds je keuze kwam er geen betaling meer. Je bespaart {money(item.per_year_cents, { round: true })} per jaar.</span></div>}
        {item.active && !item.cancelled && <span className="small">Volgende betaling verwacht rond <b>{shortDate(item.next)}</b>.</span>}
        {!item.active && <span className="small">Sinds {shortDate(item.last)} niet meer betaald.</span>}
        {item.rise && <div className="notice">Duurder geworden: van {money(item.rise.from)} naar <b>{money(item.rise.to)}</b> (sinds {shortDate(item.rise.since)}).</div>}
        {item.choice === 'opzeggen' && item.stillPaid && <div className="notice">Je wou dit opzeggen, maar op {shortDate(item.last)} werd het nog betaald. Kijk even na of het opzeggen gelukt is.</div>}
        {item.choice === 'opzeggen' && !item.stillPaid && !item.cancelled && <div className="notice">Nog niet opgezegd? Doe het bij de aanbieder (website of app). Een domiciliëring kan je ook stopzetten in je bankapp. Komt er geen nieuwe betaling meer, dan zet de app het vanzelf bij <b>Opgezegd</b>.</div>}

        <details className="small">
          <summary className="bold" style={{ minHeight: 40, display: 'flex', alignItems: 'center', cursor: 'pointer' }}>Betalingen ({item.count})</summary>
          <div className="stack" style={{ gap: 4, marginTop: 4 }}>
            {item.history.map((h) => (
              <div key={h.date} className="spread"><span className="muted">{shortDate(h.date)} {h.date.slice(0, 4)}</span><span>{money(h.amount_cents)}</span></div>
            ))}
          </div>
        </details>

        <div className="stack" style={{ gap: 8 }}>
          {item.choice !== 'opzeggen' && item.active && item.kind === 'abonnement' && (
            <button className={'btn' + (zaak ? ' blue' : '')} onClick={() => onMark('opzeggen')}><Icon name="close" /> Ik wil dit opzeggen</button>
          )}
          {item.choice !== 'hou' && item.active && !item.cancelled && (
            <button className={'btn ' + (item.kind === 'abonnement' && item.choice !== 'opzeggen' ? 'ghost' : zaak ? 'blue' : '')} onClick={() => onMark('hou')}><Icon name="check" /> {item.choice === 'opzeggen' ? 'Toch houden' : 'Ik hou het, heb het nodig'}</button>
          )}
          {item.choice && (item.choice !== 'opzeggen' || item.cancelled) && (
            <button className="btn ghost" onClick={() => onMark(null)}><Icon name="repeat" /> Keuze wissen</button>
          )}
          {item.choice !== 'geen' && (
            <button className="btn ghost" onClick={() => onMark('geen')}>Is geen vaste betaling, verbergen</button>
          )}
        </div>
      </div>
    </div>
  );
}
