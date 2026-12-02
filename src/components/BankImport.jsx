import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import CatIcon from './CatIcon.jsx';
import { categoriesFor } from '../lib/categories.js';
import { apiClosing, closingBalance, markDuplicates, readBankApi, readBankCSV, shiftDate, NEAR_BEFORE, NEAR_AFTER } from '../lib/bankimport.js';
import { dayLabel, money, todayISO } from '../lib/format.js';
import { store } from '../lib/store.js';
import { filterBanks, initials, sortBanks } from '../lib/banks.js';
import { aiCategoryRequest, applyAiCategories, chunks, rowsForAi } from '../lib/ai.js';

const NAMES_KEY = 'boekje-eigen-namen';
const PAGE = 80;

function loadNames(fallback) {
  try { const v = localStorage.getItem(NAMES_KEY); if (v != null) return v; } catch {}
  return fallback;
}

// Welk boekje hoort bij welke bankrekening? Onthouden op het toestel.
const BOOK_KEY = 'boekje-bank-boek-';
function bookFor(iban) {
  try { return localStorage.getItem(BOOK_KEY + iban) || 'gezin'; } catch { return 'gezin'; }
}

export default function BankImport({ household, isOwner, onBack, onDone, bankReturn = null }) {
  const [book, setBook] = useState('gezin');
  const [names, setNames] = useState(() => loadNames(household.members.map((m) => m.display_name).filter(Boolean).join(', ')));
  const [file, setFile] = useState(null); // { name, text } of, rechtstreeks van de bank, { name, bank: { uid, iban, transactions, balances } }
  const [rows, setRows] = useState(null);
  const [bank, setBank] = useState('');
  const [closing, setClosing] = useState(null); // echte stand volgens de bank, als het bestand die heeft
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(PAGE);
  const [tab, setTab] = useState('nieuw');
  const input = useRef(null);
  const saving = useRef(false); // twee keer snel tikken mag niet twee keer importeren
  const run = useRef(0); // een nieuw bestand of ander boekje: oude AI-antwoorden negeren
  const [aiCat, setAiCat] = useState(null); // { state: 'bezig' | 'klaar' | 'fout', n, reden }

  // Wat de vaste regels niet herkennen (categorie "Andere"), laten we de AI (Gemini) voorstellen.
  async function askAi(list, b, me) {
    const todo = rowsForAi(list, b);
    if (!todo.length || store.mode === 'demo' || !store.ai) return;
    setAiCat({ state: 'bezig', n: todo.length });
    try {
      for (const part of chunks(todo, 100)) {
        const res = await store.ai('categorie', aiCategoryRequest(part, b));
        if (run.current !== me) return;
        setRows((rs) => applyAiCategories(rs, res?.items, b));
      }
      if (run.current === me) setAiCat({ state: 'klaar' });
    } catch (e) {
      if (run.current === me) setAiCat({ state: 'fout', reden: e.reden || e.message });
    }
  }

  async function read(f, b = book, n = names) {
    setError('');
    setRows(null);
    setAiCat(null);
    const me = ++run.current;
    try {
      const own = n.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
      const r = f.bank
        ? { bank: f.bank.bankName || 'Bank', rows: readBankApi(f.bank.transactions, { ownNames: own }) }
        : readBankCSV(f.text, { ownNames: own });
      const dates = r.rows.map((x) => x.date).sort();
      const existing = dates.length ? (await store.listEntries(household.id, shiftDate(dates[0], -NEAR_BEFORE), shiftDate(dates[dates.length - 1], NEAR_AFTER))).filter((e) => e.book === b) : [];
      const marked = markDuplicates(r.rows, existing).map((x, i) => ({ ...x, i, on: !x.dup && !x.maybe, category: b === 'zaak' ? (x.type === 'in' ? 'andere_zaak_in' : 'andere_zaak') : x.category }));
      setBank(r.bank);
      setClosing(f.bank ? apiClosing(r.rows, f.bank.balances) : closingBalance(r.rows));
      setRows(marked);
      setShow(PAGE);
      askAi(marked, b, me);
    } catch (e) {
      setError(e.message);
    }
  }

  const [justLinked, setJustLinked] = useState('');

  function fromBank(acc, linked = '') {
    setJustLinked(linked);
    const b = bookFor(acc.iban || acc.uid);
    const useBook = isOwner ? b : 'gezin';
    setBook(useBook);
    const ff = { name: acc.name || acc.iban || 'rekening', bank: acc };
    setFile(ff);
    read(ff, useBook);
  }

  async function pick(f) {
    if (!f) return;
    // Crelan bewaart in UTF-8; oudere exports soms in Windows-1252.
    const buf = await f.arrayBuffer();
    let text = new TextDecoder('utf-8').decode(buf);
    if (text.includes('�')) text = new TextDecoder('windows-1252').decode(buf);
    const ff = { name: f.name, text };
    setFile(ff);
    read(ff);
  }

  const set = (i, patch) => setRows((rs) => rs.map((r) => (r.i === i ? { ...r, ...patch } : r)));
  const chosen = rows ? rows.filter((r) => r.on) : [];
  const skipped = rows ? rows.filter((r) => !r.on) : [];
  const list = tab === 'nieuw' ? chosen : skipped;
  const aiCount = rows ? rows.filter((r) => r.catBy === 'ai').length : 0;
  const sumIn = chosen.filter((r) => r.type === 'in').reduce((a, r) => a + r.amount_cents, 0);
  const sumOut = chosen.filter((r) => r.type === 'uit').reduce((a, r) => a + r.amount_cents, 0);

  async function save() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const n = chosen.length ? await store.addEntries(chosen.map((r) => ({ household_id: household.id, book, type: r.type, amount_cents: r.amount_cents, category: r.category, date: r.date, note: r.note || null }))) : 0;
      if (file?.bank) {
        // Onthouden tot waar we zijn, en welk boekje bij deze rekening hoort.
        try { localStorage.setItem(BOOK_KEY + (file.bank.iban || file.bank.uid), book); } catch {}
        try { await store.bank('saved', { account: file.bank.uid, date: todayISO(), book }); } catch { /* volgende keer gewoon wat meer overlap */ }
      }
      onDone(n, chosen[0]?.date, closing ? { ...closing, book } : null);
    } catch (e) {
      setError(e.message);
      setBusy(false);
      saving.current = false;
    }
  }

  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <div className="row">
        <button className="icon-btn" onClick={onBack} aria-label="Terug"><Icon name="back" /></button>
        <h1>Bankafschrift importeren</h1>
      </div>

      {!rows && isOwner && <BankLink bankReturn={bankReturn} onFetched={fromBank} />}

      {!rows && (
        <section className="card stack" style={{ gap: 12 }}>
          {isOwner && store.mode !== 'demo' && <b>Of met een bestand</b>}
          <span className="small muted">Download je verrichtingen als CSV-bestand op de website of in de app van je bank en kies het hier. Je ziet eerst alles en beslist zelf wat erin komt. Wat al in het boekje staat, slaat de app over, ook als je het zelf of met je stem al had ingegeven.</span>
          <button className="btn" onClick={() => input.current?.click()}><Icon name="download" /> CSV-bestand kiezen</button>
          <input ref={input} type="file" accept=".csv,text/csv,text/plain" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
          <details className="small">
            <summary className="bold">Zo vind je het bestand bij je bank</summary>
            <ol style={{ margin: '8px 0 0', paddingLeft: 20, lineHeight: 1.5 }}>
              <li>Log in op de website van je bank, liefst op de computer (bv. myCrelan, KBC Touch, Belfius Direct Net).</li>
              <li>Open je rekening en kies de periode.</li>
              <li>Klik op exporteren of downloaden en kies CSV.</li>
            </ol>
          </details>
        </section>
      )}

      {isOwner && (
        <div className="seg" role="group" aria-label="Boekje">
          <button aria-pressed={book === 'gezin'} onClick={() => { setBook('gezin'); if (file) read(file, 'gezin'); }}>In het gezinsboekje</button>
          <button aria-pressed={book === 'zaak'} onClick={() => { setBook('zaak'); if (file) read(file, 'zaak'); }}>In het zaakboekje</button>
        </div>
      )}

      <label className="field">
        Overschrijvingen tussen jullie eigen rekeningen herkennen <span className="tiny muted" style={{ fontWeight: 400 }}>namen, gescheiden door een komma</span>
        <input className="input" value={names} onChange={(e) => setNames(e.target.value)} onBlur={() => { try { localStorage.setItem(NAMES_KEY, names); } catch {} if (file) read(file, book, names); }} placeholder="bv. Jan Peeters, An Janssens" />
      </label>

      {error && <div className="error">{error}</div>}

      {rows && (
        <>
          {justLinked && <div className="notice ok-notice"><Icon name="check" size={16} /> Gelukt, {justLinked} is gekoppeld! Kijk de verrichtingen hieronder even na en tik onderaan op importeren.</div>}
          <section className="card stack" style={{ gap: 8 }}>
            <div className="spread"><b>{bank} · {file?.bank ? `opgehaald, ${file.name}` : file?.name}</b><button className="tiny bold link" onClick={() => { setRows(null); setFile(null); setJustLinked(''); }}>{file?.bank ? 'Terug' : 'Ander bestand'}</button></div>
            <div className="spread small"><span>Nieuwe boekingen</span><b>{chosen.length}</b></div>
            <div className="spread small"><span>In / uit</span><b><span style={{ color: 'var(--green)' }}>+ {money(sumIn)}</span> / − {money(sumOut)}</b></div>
            <div className="spread small muted"><span>Overgeslagen (staat er al of misschien al)</span><span>{skipped.length}</span></div>
            {closing && <div className="spread small"><span>Op de rekening volgens de bank, {dayLabel(closing.date).toLowerCase()} 's avonds</span><b>{money(closing.amount_cents)}</b></div>}
            {closing && <span className="tiny muted">Na het importeren rekent de app vanaf deze stand verder.</span>}
          </section>

          {aiCat?.state === 'bezig' && <div className="notice ai-notice"><Icon name="sparkle" size={16} /> Gemini zoekt een categorie voor {aiCat.n} {aiCat.n === 1 ? 'boeking' : 'boekingen'} die de app niet herkende…</div>}
          {aiCat?.state === 'klaar' && aiCount > 0 && <div className="notice ai-notice"><Icon name="sparkle" size={16} /> Gemini koos een categorie voor {aiCount} {aiCount === 1 ? 'boeking' : 'boekingen'} (met een ✨). Kijk ze even na.</div>}
          {aiCat?.state === 'fout' && <div className="small muted">Categorieën voorstellen met AI lukte nu niet{aiCat.reden ? `: ${aiCat.reden}` : '.'} Je kan ze gewoon zelf kiezen.</div>}

          <div className="seg" role="group" aria-label="Tonen">
            <button aria-pressed={tab === 'nieuw'} onClick={() => { setTab('nieuw'); setShow(PAGE); }}>Importeren ({chosen.length})</button>
            <button aria-pressed={tab === 'over'} onClick={() => { setTab('over'); setShow(PAGE); }}>Overgeslagen ({skipped.length})</button>
          </div>

          <div className="card list">
            {list.slice(0, show).map((r) => (
              <ImportRow key={r.i} r={r} book={book} onToggle={() => set(r.i, { on: !r.on })} onCat={(c) => set(r.i, { category: c, catBy: 'jij' })} />
            ))}
            {!list.length && <div className="entry small muted">Niets hier.</div>}
          </div>
          {list.length > show && <button className="btn ghost" onClick={() => setShow((s) => s + PAGE)}>Toon meer ({list.length - show})</button>}

          <button className={'btn' + (book === 'zaak' ? ' blue' : '')} disabled={(!chosen.length && !(file?.bank && closing)) || busy} onClick={save} style={{ position: 'sticky', bottom: 'calc(var(--nav-h) + 12px + env(safe-area-inset-bottom))' }}>
            <Icon name="check" /> {busy ? 'Importeren…' : chosen.length ? `${chosen.length} boekingen importeren` : 'Alles staat er al · rekeningstand bijwerken'}
          </button>
        </>
      )}
    </div>
  );
}

function ImportRow({ r, book, onToggle, onCat }) {
  const cats = categoriesFor(book, r.type);
  const why = r.dup ? `staat er al${r.dupNote && r.dupNote !== r.note ? `: "${r.dupNote}"` : ''}` : r.maybe ? `staat er misschien al: ${r.maybe.note ? `"${r.maybe.note}" ` : ''}op ${dayLabel(r.maybe.date)}` : r.own ? 'eigen overschrijving' : r.cash ? 'cash' : null;
  return (
    <div className="import-row">
      <button className="check" role="checkbox" aria-checked={r.on} onClick={onToggle} aria-label={r.note} style={{ flex: '0 0 auto', minHeight: 44, padding: 0 }}>
        <span className="box"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
      </button>
      <CatIcon id={r.category} size={18} />
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="spread" style={{ gap: 8 }}>
          <span className="bold ellipsis">{r.note}</span>
          <span className={'amt' + (r.type === 'in' ? ' in' : '')}>{r.type === 'in' ? '+ ' : '− '}{money(r.amount_cents)}</span>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <span className="tiny muted" style={{ whiteSpace: r.maybe || r.dup ? 'normal' : 'nowrap' }}>{dayLabel(r.date)}{why ? ` · ${why}` : ''}</span>
          {r.catBy === 'ai' && <span className="ai-tag" title="Categorie voorgesteld door Gemini">✨</span>}
          <select className="cat-select" value={cats.some((c) => c.id === r.category) ? r.category : cats[cats.length - 1].id} onChange={(e) => onCat(e.target.value)} aria-label="Categorie">
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      </div>
    </div>
  );
}


// ───────────── Rechtstreeks bij de bank ophalen (Enable Banking) ─────────────
// Een wizard in drie stappen: 1. bank kiezen, 2. toestemming geven bij de bank, 3. klaar.
// Wie de app gebruikt, ziet nooit sleutels of codes: die staan bij de beheerder in Supabase.

const longDate = (iso) => new Date(iso).toLocaleDateString('nl-BE', { day: 'numeric', month: 'long', year: 'numeric' });
// Een terugkeer van de bank mag maar één keer verwerkt worden (de code van de bank werkt maar één keer).
let handledReturn = null;
const daysLeft = (iso) => Math.floor((Date.parse(iso) - Date.now()) / 86400000);
const CHOICE_KEY = 'boekje-bank-keuze';
const FIRST = 12; // zoveel banken tonen we eerst, de rest na "Toon alle banken"

function loadChoice() {
  try { return JSON.parse(localStorage.getItem(CHOICE_KEY) || 'null'); } catch { return null; }
}

function BankLogo({ bank, size = 40 }) {
  const [broken, setBroken] = useState(false);
  const style = { width: size, height: size, flex: `0 0 ${size}px` };
  if (bank?.logo && !broken) {
    return <span className="bank-logo" style={style}><img src={bank.logo} alt="" loading="lazy" onError={() => setBroken(true)} /></span>;
  }
  return <span className="bank-logo letters" style={{ ...style, fontSize: size * 0.36 }} aria-hidden="true">{initials(bank?.name)}</span>;
}

function Steps({ at }) {
  const steps = ['Kies je bank', 'Geef toestemming', 'Klaar'];
  return (
    <ol className="steps" aria-label={`Stap ${at} van 3`}>
      {steps.map((t, i) => (
        <li key={t} className={i + 1 < at ? 'done' : i + 1 === at ? 'now' : ''} aria-current={i + 1 === at ? 'step' : undefined}>
          <span className="dot">{i + 1 < at ? <Icon name="check" size={14} /> : i + 1}</span>
          <span className="label">{t}</span>
        </li>
      ))}
    </ol>
  );
}

function BankLink({ bankReturn, onFetched }) {
  const [status, setStatus] = useState(null); // null = laden
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notAllowed, setNotAllowed] = useState(false);
  const [expired, setExpired] = useState(false);
  const [account, setAccount] = useState('');
  const [confirmOff, setConfirmOff] = useState(false);
  const [picking, setPicking] = useState(false); // een (andere) bank kiezen, ook als er al een gekoppeld is
  const [banks, setBanks] = useState(null); // lijst van banken, pas geladen als je kiest
  const [banksError, setBanksError] = useState('');
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const [chosen, setChosen] = useState(null); // { name, country, logo }

  const bankName = status?.bank || chosen?.name || 'je bank';

  async function fetchNow(uid = account, st = status, linked = '') {
    setBusy('ophalen');
    setError('');
    try {
      const res = await store.bank('fetch', { account: uid || st?.accounts?.[0]?.uid });
      const acc = res.accounts?.[0];
      if (!acc) throw new Error('De bank gaf geen rekening door.');
      onFetched({ ...acc, bankName: res.bank || st?.bank || '' }, linked);
    } catch (e) {
      if (e.code === 'verlopen') setExpired(true);
      setError(e.message);
      setBusy('');
    }
  }

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        // Terug van de bank: eerst de toestemming bewaren, dan meteen ophalen.
        if (bankReturn && handledReturn !== bankReturn) {
          handledReturn = bankReturn;
          if (bankReturn.error) {
            setError(bankReturn.error === 'access_denied' ? 'Je gaf bij de bank geen toestemming. Er is niets gekoppeld. Je kan het gewoon opnieuw proberen.' : `De bank gaf een fout: ${bankReturn.description || bankReturn.error}. Probeer het over een kwartiertje opnieuw.`);
          } else {
            setBusy('koppelen');
            const st = await store.bank('finish', { code: bankReturn.code, state: bankReturn.state });
            if (off) return;
            const full = { ready: true, ...st };
            setStatus(full);
            setAccount(st.accounts?.[0]?.uid || '');
            await fetchNow(st.accounts?.[0]?.uid, full, st.bank || 'je bank');
            return;
          }
        }
        const st = await store.bank('status');
        if (off) return;
        setStatus(st);
        setAccount(st.accounts?.[0]?.uid || '');
        if (st.valid_until && daysLeft(st.valid_until) < 0) setExpired(true);
      } catch (e) {
        if (off) return;
        if (e.code === 'niet-toegelaten') setNotAllowed(true);
        setStatus((s) => s || { ready: e.code !== 'niet-ingesteld', linked: false, missing: e.code === 'niet-ingesteld' ? e.message : '' });
        if (e.code !== 'niet-ingesteld' && e.code !== 'niet-toegelaten') setError(e.message);
        setBusy('');
      }
    })();
    return () => { off = true; };
  }, []);

  // De lijst van banken laden zodra je moet kiezen.
  const choosing = status?.ready && (!status.linked || picking) && !chosen;
  useEffect(() => {
    if (!choosing || banks) return;
    let off = false;
    store.bank('banks', { country: 'BE' })
      .then((res) => { if (!off) setBanks(sortBanks(res.banks || [])); })
      .catch((e) => { if (!off) setBanksError(e.message); });
    return () => { off = true; };
  }, [choosing, banks]);

  function choose(b) {
    setChosen(b);
    setNotAllowed(false);
    setError('');
    try { localStorage.setItem(CHOICE_KEY, JSON.stringify(b)); } catch {}
  }

  async function link(b = chosen) {
    setBusy('koppelen');
    setError('');
    try {
      const prev = loadChoice();
      const name = b?.name || status?.bank || prev?.name;
      const { url } = await store.bank('start', name ? { bank: name, country: b?.country || prev?.country || 'BE' } : {});
      location.href = url; // naar de bank; daarna komt de bank terug naar de app
    } catch (e) {
      if (e.code === 'niet-toegelaten') setNotAllowed(true);
      else setError(e.message);
      setBusy('');
    }
  }

  async function unlink() {
    setBusy('loskoppelen');
    try { await store.bank('unlink'); setStatus((s) => ({ ...s, linked: false, accounts: [], bank: null })); setExpired(false); setChosen(null); } catch (e) { setError(e.message); }
    setBusy('');
    setConfirmOff(false);
  }

  if (!status || status.demo) {
    if (!status && (busy || bankReturn)) {
      return (
        <section className="card stack" style={{ gap: 12 }}>
          <Steps at={3} />
          <span className="small muted">{busy === 'ophalen' ? 'Je verrichtingen ophalen…' : 'Even geduld, we bewaren je toestemming…'}</span>
        </section>
      );
    }
    return null;
  }

  async function setAuto(aan) {
    setStatus((s) => ({ ...s, auto: aan }));
    try { await store.bank('auto-instellen', { aan }); } catch (e) { setStatus((s) => ({ ...s, auto: !aan })); setError(e.message); }
  }

  const left = status.valid_until ? daysLeft(status.valid_until) : null;
  const soon = expired || (left != null && left < 14);

  // De beheerder heeft de sleutels nog niet ingesteld.
  if (!status.ready) {
    return (
      <section className="card stack" style={{ gap: 12 }}>
        <div className="row" style={{ gap: 10 }}><Icon name="link" /><b>Bank koppelen</b></div>
        <span className="small muted">
          Dit is nog niet ingesteld door wie de app beheert. Tot dan kan je hieronder een bestand van je bank opladen.
          {status.missing ? ` ${status.missing}` : ''}
        </span>
      </section>
    );
  }

  // Stap 3: terug van de bank, bezig met bewaren en ophalen.
  if (busy === 'koppelen' && bankReturn && !error) {
    return (
      <section className="card stack" style={{ gap: 12 }}>
        <Steps at={3} />
        <span className="small muted">Even geduld, we bewaren je toestemming…</span>
      </section>
    );
  }

  // Stap 2: uitleg en naar de bank.
  if (chosen && (!status.linked || picking)) {
    return (
      <section className="card stack" style={{ gap: 14 }}>
        <Steps at={2} />
        <div className="row" style={{ gap: 12 }}>
          <BankLogo bank={chosen} size={52} />
          <div className="stack" style={{ gap: 2 }}>
            <b style={{ fontSize: 18 }}>{chosen.name}</b>
            <span className="small muted">Je gaat nu even naar je bank.</span>
          </div>
        </div>
        <ul className="bank-facts">
          <li><Icon name="phone" size={18} /> <span>Je meldt je aan zoals altijd: met itsme, je kaartlezer of de app van je bank.</span></li>
          <li><Icon name="shield" size={18} /> <span>Het huishoudboekje kan alleen <b>kijken</b>. Het kan nooit geld overschrijven.</span></li>
          <li><Icon name="repeat" size={18} /> <span>Daarna kom je vanzelf hier terug. Elke 6 maanden vraagt de bank om opnieuw te bevestigen.</span></li>
        </ul>
        {notAllowed && <NotAllowed />}
        {error && <div className="error">{error}</div>}
        <button className="btn big" disabled={Boolean(busy)} onClick={() => link(chosen)}>
          {busy === 'koppelen' ? `Naar ${chosen.name}…` : `Ga naar ${chosen.name}`} <Icon name="next" />
        </button>
        <button className="tiny bold link" style={{ alignSelf: 'center' }} onClick={() => { setChosen(null); setNotAllowed(false); setError(''); }}>Andere bank kiezen</button>
      </section>
    );
  }

  // Stap 1: bank kiezen.
  if (!status.linked || picking) {
    const prev = loadChoice();
    const shown = banks ? filterBanks(banks, query) : [];
    const list = query || all ? shown : shown.slice(0, FIRST);
    return (
      <section className="card stack" style={{ gap: 14 }}>
        <Steps at={1} />
        <div className="stack" style={{ gap: 4 }}>
          <b style={{ fontSize: 18 }}>Bij welke bank is je rekening?</b>
          <span className="small muted">Koppel één keer je rekening. Daarna haalt de app je verrichtingen met één tik op, zonder bestanden.</span>
        </div>
        {notAllowed && <NotAllowed />}
        {error && <div className="error">{error}</div>}
        {banksError && <div className="error">{banksError}</div>}
        {!banks && !banksError && <span className="small muted">Banken laden…</span>}
        {banks && (
          <>
            <input className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Zoek je bank, bv. KBC" aria-label="Zoek je bank" />
            <div className="bank-grid">
              {list.map((b) => (
                <button key={b.name + b.country} className={'bank-tile' + (prev?.name === b.name ? ' last' : '')} onClick={() => choose(b)}>
                  <BankLogo bank={b} />
                  <span className="name">{b.name}</span>
                </button>
              ))}
            </div>
            {!shown.length && <span className="small muted">Geen bank gevonden met "{query}". Laad dan hieronder een bestand op.</span>}
            {!query && !all && shown.length > FIRST && <button className="btn ghost" onClick={() => setAll(true)}>Toon alle banken ({shown.length})</button>}
          </>
        )}
        {picking && <button className="tiny bold link" style={{ alignSelf: 'center' }} onClick={() => { setPicking(false); setQuery(''); }}>Annuleren</button>}
      </section>
    );
  }

  // Gekoppeld: ophalen, vernieuwen of loskoppelen.
  const linkedBank = (banks || []).find((b) => b.name === status.bank) || (loadChoice()?.name === status.bank ? loadChoice() : { name: status.bank || 'Bank' });
  return (
    <section className="card stack" style={{ gap: 12 }}>
      <div className="row" style={{ gap: 10 }}><BankLogo bank={linkedBank} size={32} /><b>Rechtstreeks van {bankName}</b></div>

      {status.accounts?.length > 1 && (
        <label className="field">
          Rekening
          <select className="input" value={account} onChange={(e) => setAccount(e.target.value)}>
            {status.accounts.map((a) => <option key={a.uid} value={a.uid}>{[a.name, a.iban].filter(Boolean).join(' · ')}</option>)}
          </select>
        </label>
      )}
      {!expired && (
        <button className="btn" disabled={Boolean(busy)} onClick={() => fetchNow()}>
          <Icon name="download" /> {busy === 'ophalen' ? `Ophalen bij ${bankName}…` : busy === 'koppelen' ? 'Even geduld…' : 'Nieuwe verrichtingen ophalen'}
        </button>
      )}
      {!expired && <AutoImport status={status} onChange={setAuto} />}
      {status.valid_until && (
        <span className={'small' + (soon ? '' : ' muted')}>
          {expired ? `De toestemming bij ${bankName} is verlopen. Vernieuw ze even, dat duurt een minuutje.` : soon ? `De toestemming loopt af op ${longDate(status.valid_until)}. Vernieuw ze even, dat duurt een minuutje.` : `Toestemming geldig tot ${longDate(status.valid_until)}.`}
        </span>
      )}
      {soon && <button className={'btn' + (expired ? '' : ' ghost')} disabled={Boolean(busy)} onClick={() => link({ name: status.bank })}><Icon name="repeat" /> Toestemming vernieuwen</button>}
      {error && <div className="error">{error}</div>}
      {!confirmOff
        ? (
          <div className="row" style={{ gap: 16 }}>
            <button className="tiny link" style={{ color: 'var(--muted)' }} onClick={() => setPicking(true)}>Andere bank koppelen</button>
            <button className="tiny link" style={{ color: 'var(--muted)' }} onClick={() => setConfirmOff(true)}>Koppeling verwijderen</button>
          </div>
        )
        : (
          <div className="row small" style={{ gap: 12 }}>
            <span>Zeker? Je kan later opnieuw koppelen.</span>
            <button className="tiny bold link" disabled={Boolean(busy)} onClick={unlink}>Ja, verwijderen</button>
            <button className="tiny link" onClick={() => setConfirmOff(false)}>Nee</button>
          </div>
        )}
    </section>
  );
}

// Automatisch importeren: aan/uit, en wat er de laatste keer gebeurde.
function AutoImport({ status, onChange }) {
  if (status.auto === undefined) return null; // database nog niet bijgewerkt
  const hours = autoHoursLabel(status.auto_hours);
  const last = status.auto_last;
  return (
    <div className="stack" style={{ gap: 6 }}>
      <label className="row" style={{ cursor: 'pointer', gap: 10 }}>
        <input type="checkbox" checked={status.auto} onChange={(e) => onChange(e.target.checked)} style={{ width: 22, height: 22 }} />
        <span className="small"><b>Automatisch importeren</b> om {hours}</span>
      </label>
      {status.auto && <span className="tiny muted">Nieuwe verrichtingen komen vanzelf in het boekje, ook als de app dicht is. Wat er al staat, slaat de app over.</span>}
      {status.auto && last?.at && (
        <span className={'tiny' + (last.fout ? '' : ' muted')}>
          {last.fout
            ? `Laatste keer (${whenLabel(last.at)}) lukte het niet: ${last.fout}`
            : `Laatste keer: ${whenLabel(last.at)}, ${last.n ? `${last.n} nieuwe ${last.n === 1 ? 'boeking' : 'boekingen'}` : 'niets nieuws'}.`}
        </span>
      )}
    </div>
  );
}

function autoHoursLabel(hours = [7, 12, 19]) {
  const h = (hours?.length ? hours : [7, 12, 19]).map((x) => `${x}u`);
  return h.length > 1 ? `${h.slice(0, -1).join(', ')} en ${h[h.length - 1]}` : h[0];
}

function whenLabel(iso) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' });
  return `${dayLabel(todayISO(d)).replace(/^(Vandaag|Gisteren)/, (m) => m.toLowerCase())} ${time}`;
}

// In de gratis modus van Enable Banking moet de beheerder elke rekening één keer toelaten.
function NotAllowed() {
  return (
    <div className="notice stack" style={{ gap: 6 }}>
      <b>Je rekening moet nog één keer toegelaten worden</b>
      <span>Vraag aan wie de app beheert om je rekening toe te laten. Dat duurt 5 minuten en gebeurt maar één keer: jij bevestigt het dan met de app van je bank. Probeer daarna hier opnieuw.</span>
    </div>
  );
}
