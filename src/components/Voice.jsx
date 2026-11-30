import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import CatIcon from './CatIcon.jsx';
import { category } from '../lib/categories.js';
import { dayLabel, money } from '../lib/format.js';
import { parseCommand } from '../lib/commands.js';

const SR = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

const EXAMPLES = ['25 euro tanken', 'Melk, eieren en brood op de lijst', 'Vrijdag eten we lasagne', 'Zaterdag om 10 uur zwemles', 'Klusje: lamp vervangen in de gang'];
const QUESTIONS = ['Hoeveel gaf ik deze maand uit aan eten?', 'Hoeveel budget heb ik nog?', 'Wat moet er nog betaald worden?', 'Wat staat er op de lijst?', 'Open de grafiek'];

// Lees een antwoord voor met de stem van het toestel (gratis, werkt ook zonder internet als de stem gedownload is).
const TTS = typeof window !== 'undefined' ? window.speechSynthesis : null;
function speak(text) {
  if (!TTS || !text) return false;
  try {
    TTS.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'nl-BE';
    const voices = TTS.getVoices();
    const v = voices.find((x) => x.lang === 'nl-BE') || voices.find((x) => /^nl/i.test(x.lang));
    if (v) u.voice = v;
    u.rate = 1.02;
    TTS.speak(u);
    return true;
  } catch { return false; }
}
const hush = () => { try { TTS?.cancel(); } catch {} };
const DAYS = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];

export default function Voice({ isOwner, book = 'gezin', recipes = [], members = [], choreNames = [], onCancel, onSave, onEdit, onHome, onAsk, onGo }) {
  const [phase, setPhase] = useState(SR ? 'luisteren' : 'typen'); // luisteren | begrepen | denken | antwoord | typen | fout
  const [answer, setAnswer] = useState(null);
  const [talking, setTalking] = useState(false);
  const [heard, setHeard] = useState('');
  const [items, setItems] = useState([]);
  const [cmd, setCmd] = useState(null);
  const [error, setError] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const recRef = useRef(null);

  function stopListening() {
    const rec = recRef.current;
    recRef.current = null;
    if (rec) { rec.onresult = rec.onend = rec.onerror = null; try { rec.abort(); } catch {} }
  }

  async function understand(text, spoken = false) {
    const c = parseCommand(text, { allowZaak: isOwner, recipes, members, names: choreNames, book });
    setHeard(text);
    setError('');
    if (c?.kind === 'ga' && onGo) { hush(); onGo(c); return; }
    if (c?.kind === 'vraag' && onAsk) {
      setCmd(c);
      setAnswer(null);
      setPhase('denken');
      try {
        const a = await onAsk(c);
        setAnswer(a);
        setPhase('antwoord');
        if (spoken && speak(a.say)) setTalking(true);
      } catch (e) {
        setError(`Dat kon ik niet opzoeken: ${e.message}`);
        setPhase('fout');
      }
      return;
    }
    setCmd(c);
    setItems(c?.kind === 'geld' ? c.items : []);
    setPhase('begrepen');
  }

  function listen() {
    hush(); setTalking(false);
    if (!SR) { setPhase('typen'); return; }
    setError('');
    setHeard('');
    setPhase('luisteren');
    stopListening();
    const rec = new SR();
    rec.lang = 'nl-BE';
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.continuous = false;
    let finalText = '';
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText += t; else interim += t;
      }
      setHeard((finalText + ' ' + interim).trim());
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setError('De app mag de microfoon niet gebruiken. Sta de microfoon toe in Chrome (slotje naast het adres) of typ hieronder.');
      else if (e.error === 'no-speech') setError('Ik hoorde niets. Tik op de microfoon en probeer opnieuw.');
      else if (e.error === 'network') setError('Spraakherkenning heeft internet nodig. Typ het anders hieronder.');
      else if (e.error !== 'aborted') setError('Dat lukte niet. Probeer opnieuw of typ het hieronder.');
      setPhase('fout');
    };
    rec.onend = () => {
      if (finalText.trim()) understand(finalText.trim(), true);
      else setPhase((p) => (p === 'luisteren' ? 'fout' : p));
    };
    recRef.current = rec;
    try { rec.start(); } catch { setPhase('fout'); }
  }

  useEffect(() => {
    if (SR) listen();
    return () => { stopListening(); hush(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isMoney = !cmd || cmd.kind === 'geld';
  const ok = cmd?.kind === 'vraag' || cmd?.kind === 'ga' ? false : isMoney
    ? items.length > 0 && items.every((i) => i.amount_cents > 0)
    : cmd.kind === 'menu' ? Boolean(cmd.meal?.trim()) : (cmd.kind === 'agenda' || cmd.kind === 'klus') ? Boolean(cmd.title?.trim()) : cmd.items.length > 0;

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      if (!isMoney) { await onHome(cmd); return; }
      await onSave(items.map(({ type, book, amount_cents, category, date, note }) => ({ type, book, amount_cents, category, date, note })));
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <div className="voice">
      <div className="spread">
        <button className="icon-btn dark" onClick={() => { hush(); onCancel(); }} aria-label="Sluiten"><Icon name="close" /></button>
        <span className="small bold" style={{ color: '#C9D1D9' }}>Nederlands (België)</span>
        <span style={{ width: 44 }} />
      </div>

      {(phase === 'luisteren' || phase === 'fout' || phase === 'typen') && (
        <div className="voice-center">
          {phase !== 'typen' && (
            <>
              <h2 className="voice-title">{phase === 'luisteren' ? 'Ik luister…' : 'Tik om te spreken'}</h2>
              <button className={'mic' + (phase === 'luisteren' ? ' live' : '')} onClick={() => (phase === 'luisteren' ? recRef.current?.stop() : listen())} aria-label={phase === 'luisteren' ? 'Stoppen met luisteren' : 'Opnieuw spreken'}>
                <span className="ring" /><span className="ring r2" />
                <Icon name="mic" size={52} stroke={2} />
              </button>
              <p className="voice-heard" aria-live="polite">{heard ? `“${heard}”` : 'Zeg het gewoon zoals je het zou zeggen.'}</p>
            </>
          )}
          {phase === 'typen' && (
            <>
              <h2 className="voice-title">Typ het gewoon</h2>
              <p className="voice-heard">Spraak werkt niet in deze browser. Gebruik Chrome op Android, of typ hieronder.</p>
            </>
          )}
          {error && <div className="error">{error}</div>}
          <form className="row" style={{ width: '100%' }} onSubmit={(e) => { e.preventDefault(); if (!typed.trim()) return; stopListening(); understand(typed.trim()); }}>
            <input className="input dark grow" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="bv. 25 euro tanken" aria-label="Of typ het hier" />
            <button className="btn" disabled={!typed.trim()} style={{ minHeight: 50 }}>OK</button>
          </form>
          <div className="examples">
            <span className="tiny" style={{ color: '#C9D1D9' }}>Iets noteren</span>
            {EXAMPLES.map((x) => (
              <button key={x} className="chip" onClick={() => { stopListening(); understand(x); }}>“{x}”</button>
            ))}
            <span className="tiny" style={{ color: '#C9D1D9', marginTop: 8 }}>Of iets vragen</span>
            {QUESTIONS.map((x) => (
              <button key={x} className="chip ask" onClick={() => { stopListening(); understand(x); }}><Icon name="bulb" size={16} /> “{x}”</button>
            ))}
          </div>
        </div>
      )}

      {(phase === 'denken' || phase === 'antwoord') && (
        <div className="stack screen" style={{ gap: 14, flex: 1 }}>
          <span className="small" style={{ color: '#C9D1D9' }}>Je vroeg:</span>
          <p className="voice-said">“{heard}”</p>
          {phase === 'denken'
            ? <div className="understood"><span className="small muted">Even opzoeken…</span><div className="meter thin"><span className="busy" style={{ width: '40%' }} /></div></div>
            : <Answer a={answer} talking={talking} onSpeak={() => { if (talking) { hush(); setTalking(false); } else if (speak(answer.say)) setTalking(true); }} />}
          <div className="grow" />
          {phase === 'antwoord' && answer?.go && onGo && (
            <button className="btn" onClick={() => { hush(); onGo({ kind: 'ga', ...answer.go }); }}><Icon name="next" /> {answer.go.label}</button>
          )}
          <div className="row">
            <button className="btn dark grow" onClick={() => { hush(); onCancel(); }}>Klaar</button>
            <button className="btn dark grow" onClick={listen}><Icon name="mic" size={20} /> Nog een vraag</button>
          </div>
        </div>
      )}

      {phase === 'begrepen' && (
        <div className="stack screen" style={{ gap: 14, flex: 1 }}>
          <span className="small" style={{ color: '#C9D1D9' }}>Je zei:</span>
          <p className="voice-said">“{heard}”</p>
          <div className="stack stagger" style={{ gap: 10 }}>
            {isMoney
              ? items.map((it, i) => <Understood key={i} item={it} onEdit={() => onEdit(it)} />)
              : <HomeCard cmd={cmd} setCmd={setCmd} recipes={recipes} names={choreNames} />}
          </div>
          {error && <div className="error">{error}</div>}
          <div className="grow" />
          <button className="btn" disabled={!ok || busy} onClick={confirm}>
            <Icon name="check" /> {busy ? 'Bewaren…' : !isMoney ? CONFIRM[cmd.kind] : items.length > 1 ? `Klopt, bewaar alle ${items.length}` : 'Klopt, bewaren'}
          </button>
          <div className="row">
            {isMoney && <button className="btn dark grow" onClick={() => onEdit(items[0])}>Aanpassen</button>}
            <button className="btn dark grow" onClick={listen}><Icon name="mic" size={20} /> Opnieuw</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Answer({ a, talking, onSpeak }) {
  if (!a) return null;
  return (
    <div className="understood answer" aria-live="polite">
      <div className="spread">
        <span className="tiny bold row" style={{ gap: 6, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--blue)' }}><Icon name="bulb" size={16} /> {a.title}</span>
        {TTS && <button className="tiny bold link" onClick={onSpeak} aria-label={talking ? 'Stoppen met voorlezen' : 'Voorlezen'}>{talking ? 'Stil' : 'Voorlezen'}</button>}
      </div>
      <div className="answer-big">{a.big}</div>
      {a.bar && a.bar.max > 0 && (
        <div className={'meter' + (a.bar.used > a.bar.max ? ' over' : a.bar.used >= a.bar.max * 0.8 ? ' warn' : '')}><span style={{ width: `${Math.min(100, (a.bar.used / a.bar.max) * 100)}%` }} /></div>
      )}
      <p className="answer-say">{a.say}</p>
      {a.lines?.length > 0 && (
        <ul className="answer-lines">
          {a.lines.map((l, i) => (
            <li key={i} className={l.warn ? `warn-${l.warn}` : ''}>
              {l.cat ? <CatIcon id={l.cat} size={18} /> : <span className="dot" />}
              <span className="grow"><span className="bold">{l.label}</span>{l.sub ? <span className="tiny muted"> · {l.sub}</span> : null}</span>
              {l.value ? <span className="bold nowrap">{l.value}</span> : null}
            </li>
          ))}
          {a.more > 0 && <li className="tiny muted">en nog {a.more} andere</li>}
        </ul>
      )}
      {a.note && <div className="notice">{a.note}</div>}
    </div>
  );
}

function Understood({ item, onEdit }) {
  const c = category(item.category);
  const noAmount = item.amount_cents <= 0;
  return (
    <div className="understood">
      <div className="spread">
        <span className="tiny bold" style={{ textTransform: 'uppercase', letterSpacing: '0.06em', color: item.book === 'zaak' ? 'var(--blue)' : 'var(--green)' }}>
          {item.type === 'in' ? 'Inkomst' : 'Uitgave'} · {item.book === 'zaak' ? 'Zaak' : 'Gezin'}
        </span>
        <button className="tiny bold link" onClick={onEdit}>Aanpassen</button>
      </div>
      <div className="row">
        <CatIcon id={item.category} selected />
        <div className="grow">
          <div className="bold">{c.name}</div>
          <div className="tiny muted">{dayLabel(item.date)}{item.note && item.note.toLowerCase() !== c.name.toLowerCase() ? ` · ${item.note}` : ''}</div>
        </div>
        <span className={'amt' + (item.type === 'in' ? ' in' : '')} style={{ fontSize: 20 }}>
          {noAmount ? '?' : `${item.type === 'in' ? '+' : '−'} ${money(item.amount_cents)}`}
        </span>
      </div>
      {noAmount && <div className="notice">Ik hoorde geen bedrag. Zeg het opnieuw met een bedrag, of tik op Aanpassen.</div>}
      {!noAmount && item.missing.includes('categorie') && <div className="notice">Ik weet niet goed waarvoor. Het staat bij Andere; tik op Aanpassen om te kiezen.</div>}
    </div>
  );
}

const CONFIRM = { lijst: 'Klopt, op de lijst', voorraad: 'Klopt, op de lijst', menu: 'Klopt, op het menu', agenda: 'Klopt, in de agenda', klus: 'Klopt, op de klusjeslijst' };

const KIND = {
  lijst: { label: 'Boodschappenlijst', icon: 'list', color: 'var(--green)' },
  voorraad: { label: 'Voorraad', icon: 'box', color: 'var(--orange)' },
  menu: { label: 'Weekmenu', icon: 'pot', color: 'var(--orange)' },
  agenda: { label: 'Agenda', icon: 'calendar', color: 'var(--blue)' },
  klus: { label: 'Klusjes', icon: 'tool', color: 'var(--orange)' },
};

function HomeCard({ cmd, setCmd, recipes, names = [] }) {
  const k = KIND[cmd.kind];
  const set = (patch) => setCmd({ ...cmd, ...patch });
  return (
    <div className="understood">
      <span className="tiny bold row" style={{ gap: 6, textTransform: 'uppercase', letterSpacing: '0.06em', color: k.color }}><Icon name={k.icon} size={16} /> {k.label}</span>
      {(cmd.kind === 'lijst' || cmd.kind === 'voorraad') && (
        <>
          {cmd.kind === 'voorraad' && <span className="small">{cmd.status === 'bijna' ? 'Bijna op' : 'Op'}, dus ik zet het op de boodschappenlijst:</span>}
          <div className="chips-wrap">
            {cmd.items.map((it, i) => (
              <span key={i} className="pill on">
                {it.qty ? `${it.qty} ` : ''}{it.name}
                <button aria-label={`${it.name} weghalen`} onClick={() => set({ items: cmd.items.filter((_, j) => j !== i) })}><Icon name="close" size={14} /></button>
              </span>
            ))}
          </div>
        </>
      )}
      {cmd.kind === 'menu' && (
        <div className="stack" style={{ gap: 8 }}>
          <input className="input" value={cmd.meal} maxLength={120} onChange={(e) => set({ meal: e.target.value, recipe_id: null })} aria-label="Maaltijd" />
          <div className="seg small-seg" role="group" aria-label="Wanneer">
            <button aria-pressed={cmd.slot === 'middag'} onClick={() => set({ slot: 'middag' })}>'s Middags</button>
            <button aria-pressed={cmd.slot !== 'middag'} onClick={() => set({ slot: 'avond' })}>'s Avonds</button>
          </div>
          <div className="row">
            <input className="input grow" type="date" value={cmd.date} onChange={(e) => e.target.value && set({ date: e.target.value })} aria-label="Dag" />
            <span className="small bold" style={{ minWidth: 80 }}>{DAYS[new Date(cmd.date + 'T12:00:00').getDay()]}</span>
          </div>
          {cmd.recipe_id && <span className="tiny muted">Recept gevonden: {recipes.find((r) => r.id === cmd.recipe_id)?.title}</span>}
        </div>
      )}
      {cmd.kind === 'klus' && (
        <div className="stack" style={{ gap: 8 }}>
          <input className="input" value={cmd.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} aria-label="Klusje" />
          <div className="row">
            <input className="input grow" type="date" value={cmd.date || ''} onChange={(e) => set({ date: e.target.value || null, ...(e.target.value ? {} : { time: null }) })} aria-label="Dag (mag leeg)" />
            {cmd.date && <input className="input" style={{ width: 120 }} type="time" value={cmd.time || ''} onChange={(e) => set({ time: e.target.value || null })} aria-label="Uur" />}
          </div>
          {names.length > 0 && (
            <div className="chips-wrap" role="group" aria-label="Voor wie?">
              <button className="pill" aria-pressed={!cmd.who} onClick={() => set({ who: null })}>Iedereen</button>
              {names.map((n) => <button key={n} className="pill" aria-pressed={cmd.who === n} onClick={() => set({ who: cmd.who === n ? null : n })}>{n}</button>)}
            </div>
          )}
          <span className="tiny muted">{cmd.date ? `Ingepland op ${DAYS[new Date(cmd.date + 'T12:00:00').getDay()]}${cmd.time ? ` om ${cmd.time}` : ''}, dan komt het ook in de agenda` : 'Nog zonder datum: je kan het later inplannen'}</span>
        </div>
      )}
      {cmd.kind === 'agenda' && (
        <div className="stack" style={{ gap: 8 }}>
          <input className="input" value={cmd.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} aria-label="Afspraak" />
          <div className="row">
            <input className="input grow" type="date" value={cmd.date} onChange={(e) => e.target.value && set({ date: e.target.value })} aria-label="Dag" />
            <input className="input" style={{ width: 120 }} type="time" value={cmd.time || ''} onChange={(e) => set({ time: e.target.value || null })} aria-label="Uur" />
          </div>
          <span className="tiny muted">{DAYS[new Date(cmd.date + 'T12:00:00').getDay()]}{cmd.time ? ` om ${cmd.time}` : ', hele dag'}{cmd.who ? ` · ${cmd.who}` : ''}</span>
        </div>
      )}
    </div>
  );
}
