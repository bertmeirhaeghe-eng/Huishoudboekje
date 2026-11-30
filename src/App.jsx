import { Component, useCallback, useEffect, useMemo, useState } from 'react';
import { store } from './lib/store.js';
import { monthKey, monthRange, shiftMonth, yearMonths } from './lib/format.js';
import Icon from './components/Icon.jsx';
import Auth from './components/Auth.jsx';
import Setup from './components/Setup.jsx';
import Overview from './components/Overview.jsx';
import AddEntry from './components/AddEntry.jsx';
import Budgets from './components/Budgets.jsx';
import Settings from './components/Settings.jsx';
import Chart from './components/Chart.jsx';
import Celebrate from './components/Celebrate.jsx';
import Voice from './components/Voice.jsx';
import Lists from './components/Lists.jsx';
import Kitchen from './components/Kitchen.jsx';
import Agenda, { saveEvent } from './components/Agenda.jsx';
import TaxHelper from './components/TaxHelper.jsx';
import BankImport from './components/BankImport.jsx';
import Cleanup from './components/Cleanup.jsx';
import Board from './components/Board.jsx';
import Insights from './components/Insights.jsx';
import Goals from './components/Goals.jsx';
import Subscriptions from './components/Subscriptions.jsx';
import { useHome } from './lib/useHome.js';
import { accountBalance, budgetMonth, inPeriod, summarize } from './lib/stats.js';
import { alertText, crossedAlerts } from './lib/budgetalert.js';
import { useWishes } from './lib/useWishes.js';
import { getEarlyDays, setEarlyDays as saveEarlyDays } from './lib/prefs.js';
import { addDays, mealFor } from './lib/kitchen.js';
import { startsOnBoard } from './lib/prefs.js';
import { todayISO } from './lib/format.js';
import { money } from './lib/format.js';
import { category } from './lib/categories.js';
import { isChunkError, reloadOnce } from './lib/reload.js';
import { choreNames } from './lib/chores.js';
import { answerQuestion } from './lib/questions.js';
import { getHidden } from './lib/recurring.js';

const CHART_MONTHS = 6;

export default function App() {
  const [phase, setPhase] = useState('laden'); // laden | login | gezin | klaar
  const [household, setHousehold] = useState(null);

  const refreshHousehold = useCallback(async () => {
    const user = await store.getUser();
    if (!user) { setPhase('login'); return; }
    const h = await store.getMyHousehold();
    setHousehold(h);
    setPhase(h ? 'klaar' : 'gezin');
  }, []);

  useEffect(() => {
    refreshHousehold().catch(() => setPhase('login'));
    return store.onAuth(() => refreshHousehold().catch(() => setPhase('login')));
  }, [refreshHousehold]);

  if (phase === 'laden') return <div className="center-page muted">Even geduld…</div>;
  if (phase === 'login') return <Auth onDone={refreshHousehold} />;
  if (phase === 'gezin') return <Setup onDone={refreshHousehold} />;
  return <Boekje household={household} onHouseholdChange={refreshHousehold} />;
}

// Terug van de bank (Enable Banking stuurt ?code=…&state=… of ?error=… naar de app)?
// Of terug van Google (klusjes in de agenda): dan begint state met "g.".
function readReturn() {
  try {
    const q = new URLSearchParams(location.search);
    if (!q.get('state') || !(q.get('code') || q.get('error'))) return null;
    const r = { code: q.get('code') || '', state: q.get('state'), error: q.get('error') || '', description: q.get('error_description') || '' };
    history.replaceState(null, '', location.pathname + location.hash);
    return { ...r, from: r.state.startsWith('g.') ? 'google' : 'bank' };
  } catch { return null; }
}

function Boekje({ household, onHouseholdChange }) {
  const isOwner = household.role === 'eigenaar';
  const [comeBack] = useState(readReturn);
  const bankReturn = comeBack?.from === 'bank' ? comeBack : null;
  const googleReturn = comeBack?.from === 'google' ? comeBack : null;
  const [screen, setScreen] = useState(() => (bankReturn ? 'import' : googleReturn ? 'lijst' : startsOnBoard() ? 'bord' : 'overzicht'));
  const [book, setBook] = useState('gezin');
  const [month, setMonth] = useState(monthKey());
  const [period, setPeriod] = useState('maand'); // maand | jaar
  const [entries, setEntries] = useState([]);
  const [budgets, setBudgets] = useState([]);
  const [balances, setBalances] = useState([]); // echte rekeningstand per boekje
  const [sinceEntries, setSinceEntries] = useState([]); // boekingen vanaf die stand tot vandaag
  const [goals, setGoals] = useState([]); // spaardoelen
  const [error, setError] = useState('');
  const [party, setParty] = useState(null);
  const [draft, setDraft] = useState(null); // voorinvulling vanuit spraak
  const [beforeVoice, setBeforeVoice] = useState('overzicht');
  const [listTab, setListTab] = useState(() => (googleReturn ? 'klusjes' : 'boodschappen'));
  const [kitchenTab, setKitchenTab] = useState('menu');
  const [openRecipe, setOpenRecipe] = useState(null);
  const [menuFocus, setMenuFocus] = useState(null);
  const home = useHome(household.id);
  const wishes = useWishes(household.id);
  const memberNames = useMemo(() => household.members.map((m) => m.display_name).filter(Boolean), [household.members]);
  const toast = useCallback((text) => setParty({ text, id: Date.now() }), []);

  const [earlyDays, setEarlyDaysState] = useState(getEarlyDays);
  const setEarlyDays = (n) => { saveEarlyDays(n); setEarlyDaysState(n); };

  const months = useMemo(
    () => (period === 'jaar' ? yearMonths(month) : Array.from({ length: CHART_MONTHS }, (_, i) => shiftMonth(month, i - CHART_MONTHS + 1))),
    [month, period],
  );

  const load = useCallback(async () => {
    try {
      // Een paar dagen extra: vroege inkomsten van eind vorige maand tellen mee.
      const from = addDays(monthRange(months[0]).from, -10);
      const to = monthRange(months[months.length - 1]).to;
      const [e, b] = await Promise.all([store.listEntries(household.id, from, to), store.listBudgets(household.id)]);
      setEntries(e);
      setBudgets(b);
      setError('');
      // Apart, zodat een fout hier het overzicht nooit blokkeert.
      try {
        const bal = await store.listBalances(household.id);
        const oldest = bal.reduce((m, x) => (!m || x.as_of < m ? x.as_of : m), null);
        setSinceEntries(oldest ? await store.listEntries(household.id, addDays(oldest, 1), todayISO()) : []);
        setBalances(bal);
      } catch { /* zonder rekeningstand werkt alles gewoon verder */ }
    } catch (err) {
      setError(err.message);
    }
  }, [household.id, months]);

  useEffect(() => { load(); }, [load]);

  // Spaardoelen apart: een fout hier blokkeert het overzicht nooit.
  const loadGoals = useCallback(async () => {
    try { setGoals(await store.listGoals(household.id)); } catch { /* zonder spaardoelen werkt alles verder */ }
  }, [household.id]);
  useEffect(() => { loadGoals(); }, [loadGoals]);
  useEffect(() => store.subscribe(household.id, loadGoals, ['savings_goals']), [household.id, loadGoals]);
  const bookGoals = useMemo(() => goals.filter((g) => (g.book || 'gezin') === book), [goals, book]);
  async function saveGoal(goal) { await store.saveGoal(goal); await loadGoals(); }
  async function deleteGoal(id) { await store.deleteGoal(id, household.id); await loadGoals(); }
  useEffect(() => store.subscribe(household.id, load), [household.id, load]);
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') { load(); loadGoals(); } };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load, loadGoals]);

  const bookEntries = useMemo(() => entries.filter((e) => e.book === book), [entries, book]);
  const monthEntries = useMemo(() => bookEntries.filter((e) => budgetMonth(e, earlyDays) === month), [bookEntries, month, earlyDays]);
  const periodEntries = useMemo(() => bookEntries.filter((e) => inPeriod(e, month, period, earlyDays)), [bookEntries, month, period, earlyDays]);
  const balanceAnchor = balances.find((b) => b.book === book) || null;
  const account = useMemo(() => accountBalance(balanceAnchor, sinceEntries.filter((e) => e.book === book), todayISO()), [balanceAnchor, sinceEntries, book]);
  async function saveBalance(asOf, cents, b = book) {
    const where = await store.setBalance(household.id, b, asOf, cents);
    await load();
    return where;
  }
  const bookBudgets = useMemo(() => Object.fromEntries(budgets.filter((b) => b.book === book).map((b) => [b.category, b.amount_cents])), [budgets, book]);

  const go = (s) => { setScreen(s); window.scrollTo(0, 0); };

  // Spraak voor het huishouden: lijst, voorraad, menu, agenda.
  async function saveHome(cmd) {
    if (cmd.kind === 'lijst') {
      const n = await home.act.addShopping(cmd.items);
      setListTab('boodschappen'); go('lijst');
      toast(n ? `${n} ${n === 1 ? 'ding' : 'dingen'} op de lijst` : 'Stond al op de lijst');
    } else if (cmd.kind === 'voorraad') {
      await home.act.markOut(cmd.items, cmd.status);
      setListTab('boodschappen'); go('lijst');
      toast(`${cmd.items.map((i) => i.name).join(', ')} op de lijst`);
    } else if (cmd.kind === 'menu') {
      await home.act.setMenu(cmd.date, cmd.meal, cmd.recipe_id, cmd.slot || 'avond');
      setKitchenTab('menu'); setOpenRecipe(null); setMenuFocus(cmd.date); go('keuken');
      toast(`${cmd.meal} staat op het menu`);
    } else if (cmd.kind === 'klus') {
      await home.act.addChore({ title: cmd.title, planned_date: cmd.date, planned_time: cmd.time, assigned_to: cmd.who });
      setListTab('klusjes'); go('lijst');
      toast(`${cmd.date ? 'Klusje ingepland' : 'Klusje genoteerd'}${cmd.who ? ` voor ${cmd.who}` : ''}`);
    } else if (cmd.kind === 'agenda') {
      const how = await saveEvent({ title: cmd.title, date: cmd.date, time: cmd.time, who: cmd.who });
      go('agenda');
      if (how === 'google') toast('In je Google Agenda gezet');
    }
  }

  // Spraak: een vraag beantwoorden ("hoeveel gaf ik deze maand uit aan eten?").
  function askQuestion(q) {
    return answerQuestion(q, {
      store, hid: household.id, today: todayISO(), earlyDays,
      home: { shopping: home.shopping, pantry: home.pantry, menu: home.menu, chores: home.chores },
      hidden: getHidden(household.id, q.book),
    });
  }

  // Spraak: "open de grafiek", "ga naar de klusjes", of de knop onder een antwoord.
  function voiceGo(g) {
    if (g.book && (g.book !== 'zaak' || isOwner)) setBook(g.book);
    if (g.month) { setMonth(g.month); setPeriod('maand'); }
    if (g.to === 'lijst' && g.tab) setListTab(g.tab);
    if (g.to === 'keuken') { setKitchenTab(g.tab || 'menu'); setOpenRecipe(null); setMenuFocus(g.date || null); }
    go(g.to);
  }

  async function saveEntries(list) {
    // Hoe stonden de budgetten van die maand ervoor? Dan zien we straks of er een grens overschreden is.
    const last0 = list[list.length - 1];
    const alertMonth = budgetMonth(last0, earlyDays);
    const spent = (extra = []) => summarize([...entries, ...extra].filter((e) => e.book === last0.book && budgetMonth(e, earlyDays) === alertMonth)).byCategory;
    const before = spent();
    const after = spent(list);
    const limits = Object.fromEntries(budgets.filter((b) => b.book === last0.book).map((b) => [b.category, b.amount_cents]));
    const crossed = alertMonth === monthKey() && months.includes(alertMonth) ? crossedAlerts(before, after, limits) : [];
    for (const entry of list) await store.addEntry({ ...entry, household_id: household.id });
    const last = list[list.length - 1];
    if (last.book !== book) setBook(last.book);
    const lastMonth = budgetMonth(last, earlyDays);
    if (period === 'jaar' ? lastMonth.slice(0, 4) !== month.slice(0, 4) : lastMonth !== month) setMonth(lastMonth);
    await load();
    setDraft(null);
    go('overzicht');
    const text = list.length > 1
      ? `${list.length} boekingen bewaard`
      : `${last.type === 'in' ? '+' : '−'} ${money(last.amount_cents)} ${category(last.category).name} bewaard`;
    const warn = crossed.map((a) => alertText(a, category(a.id).name, money)).join(' · ');
    setParty({ text, warn, id: Date.now() });
  }

  const common = { household, book, month, setMonth };
  let content;
  if (screen === 'toevoegen') {
    content = (
      <AddEntry
        {...common}
        isOwner={isOwner}
        initial={draft}
        onCancel={() => { setDraft(null); go('overzicht'); }}
        onSave={(entry) => saveEntries([entry])}
      />
    );
  } else if (screen === 'budgetten') {
    content = <Budgets {...common} budgets={bookBudgets} entries={monthEntries} onChange={load} />;
  } else if (screen === 'grafiek') {
    content = <Chart {...common} period={period} setPeriod={setPeriod} entries={bookEntries} months={months} earlyDays={earlyDays} />;
  } else if (screen === 'inzichten') {
    content = <Insights refresh={entries} {...common} isOwner={isOwner} setBook={setBook} earlyDays={earlyDays} budgets={bookBudgets} onBack={() => go('overzicht')} onOpenKitchen={() => { setKitchenTab('menu'); setOpenRecipe(null); go('keuken'); }} />;
  } else if (screen === 'spaardoelen') {
    content = <Goals household={household} book={book} goals={bookGoals} onSave={saveGoal} onDelete={deleteGoal} onBack={() => go('overzicht')} toast={toast} />;
  } else if (screen === 'abonnementen') {
    content = <Subscriptions refresh={entries} household={household} isOwner={isOwner} book={book} setBook={setBook} onBack={() => go('overzicht')} />;
  } else if (screen === 'meer') {
    content = <Settings household={household} entries={entries} onChange={onHouseholdChange} onOpenTax={() => go('privezaak')} onOpenImport={() => go('import')} onOpenCleanup={() => go('dubbels')} onOpenBoard={() => go('bord')} earlyDays={earlyDays} setEarlyDays={setEarlyDays} />;
  } else if (screen === 'import') {
    content = <BankImport household={household} isOwner={isOwner} bankReturn={bankReturn} onBack={() => go('meer')} onDone={async (n, date, closing) => {
      if (date) setMonth(budgetMonth({ date, type: 'uit' }));
      // Het bankbestand kent de echte stand: gebruik die, tenzij er al een recentere stand is.
      const current = balances.find((b) => b.book === (closing?.book || 'gezin'));
      const useIt = closing && (!current || closing.date >= current.as_of);
      if (useIt) { try { await store.setBalance(household.id, closing.book, closing.date, closing.amount_cents); } catch { /* niet erg */ } }
      await load(); go('overzicht');
      toast(useIt ? `${n} boekingen geïmporteerd · rekeningstand bijgewerkt` : `${n} boekingen geïmporteerd`);
    }} />;
  } else if (screen === 'dubbels') {
    content = <Cleanup household={household} onBack={() => go('meer')} onDone={async (n) => { await load(); go('meer'); toast(`${n} dubbels verwijderd`); }} />;
  } else if (screen === 'privezaak') {
    content = <TaxHelper onBack={() => go('meer')} onBook={(d) => { setDraft({ type: 'uit', date: todayISO(), ...d }); go('toevoegen'); }} />;
  } else if (screen === 'lijst') {
    content = <Lists hid={household.id} home={home} wishes={wishes} members={memberNames} tab={listTab} setTab={setListTab} toast={toast} googleReturn={googleReturn} />;
  } else if (screen === 'keuken') {
    content = <Kitchen home={home} tab={kitchenTab} setTab={setKitchenTab} toast={toast} openRecipe={openRecipe} setOpenRecipe={setOpenRecipe} focusDate={menuFocus} />;
  } else if (screen === 'agenda') {
    content = <Agenda home={home} members={memberNames} toast={toast} isOwner={isOwner} onOpenSettings={() => go('meer')} onOpenBoard={() => go('bord')} />;
  } else {
    content = (
      <Overview
        {...common}
        isOwner={isOwner}
        setBook={setBook}
        period={period}
        setPeriod={setPeriod}
        entries={periodEntries}
        chartEntries={bookEntries}
        months={months}
        earlyDays={earlyDays}
        budgets={bookBudgets}
        account={account}
        onSaveBalance={saveBalance}
        onDelete={async (id) => { await store.deleteEntry(id); await load(); }}
        onChangeCategory={async (id, cat) => { await store.updateEntry(id, { category: cat }); await load(); toast(`Categorie gewijzigd naar ${category(cat).name}`); }}
        onOpenChart={() => go('grafiek')}
        onOpenBudgets={() => go('budgetten')}
        onOpenInsights={() => go('inzichten')}
        goals={bookGoals}
        onOpenGoals={() => go('spaardoelen')}
        onOpenSubscriptions={() => go('abonnementen')}
        today={{ meal: mealFor(home.menu, todayISO(), 'avond'), shopping: home.shopping.filter((x) => !x.done).length, low: home.pantry.filter((p) => p.status !== 'ok').length }}
        onOpenList={() => { setListTab('boodschappen'); go('lijst'); }}
        onOpenMenu={() => { setKitchenTab('menu'); setOpenRecipe(null); go('keuken'); }}
        onOpenTax={() => go('privezaak')}
      />
    );
  }

  // Het weekbord voor de tablet: volledig scherm, zonder menubalk.
  if (screen === 'bord') return <Board home={home} onClose={() => go('agenda')} />;

  return (
    <div className={'app' + (book === 'zaak' ? ' zaak-mode' : '')}>
      <nav className="nav" aria-label="Hoofdmenu">
        <NavBtn icon="wallet" label="Geld" on={MONEY.includes(screen)} onClick={() => go('overzicht')} />
        <NavBtn icon="list" label="Lijst" on={screen === 'lijst'} onClick={() => go('lijst')} badge={home.shopping.filter((x) => !x.done).length} />
        <button className="fab mic-fab" aria-label="Spreken" onClick={() => { if (screen !== 'spraak') setBeforeVoice(screen); setScreen('spraak'); }}>
          <Icon name="mic" size={30} stroke={2.2} />
        </button>
        {['overzicht', 'grafiek', 'budgetten'].includes(screen) && (
          <button className="add-fab" aria-label="Uitgave of inkomst toevoegen" onClick={() => { setDraft(null); go('toevoegen'); }}>
            <Icon name="plus" size={26} stroke={2.4} />
          </button>
        )}
        <NavBtn icon="pot" label="Keuken" on={screen === 'keuken'} onClick={() => { if (screen === 'keuken') setOpenRecipe(null); setMenuFocus(null); go('keuken'); }} />
        <NavBtn icon="calendar" label="Agenda" on={screen === 'agenda'} onClick={() => go('agenda')} />
        <NavBtn icon="tablet" label="Weekbord" on={false} onClick={() => go('bord')} className="wide-only" />
        <NavBtn icon="gear" label="Meer" on={screen === 'meer' || screen === 'privezaak' || screen === 'import'} onClick={() => go('meer')} />
      </nav>
      <main className="main">
        {store.mode === 'demo' && (
          <div className="banner" style={{ marginBottom: 14 }}>Proefmodus: gegevens blijven alleen op dit toestel.</div>
        )}
        {error && <div className="error" style={{ marginBottom: 14 }}>{error}</div>}
        {home.error && !error && ['lijst', 'keuken', 'agenda', 'overzicht'].includes(screen) && <div className="error" style={{ marginBottom: 14 }}>{home.error}</div>}
        <div className="screen" key={screen}><Guard key={screen} onBack={() => go('overzicht')}>{content}</Guard></div>
      </main>
      {screen === 'spraak' && (
        <Voice
          isOwner={isOwner}
          book={book}
          onAsk={askQuestion}
          onGo={voiceGo}
          recipes={home.recipes}
          members={memberNames}
          choreNames={choreNames(memberNames, home.chores)}
          onHome={saveHome}
          onCancel={() => setScreen(beforeVoice)}
          onSave={saveEntries}
          onEdit={(item) => { setDraft(item); go('toevoegen'); }}
        />
      )}
      {party && <Celebrate key={party.id} text={party.text} warn={party.warn} onDone={() => setParty(null)} />}
    </div>
  );
}

// Loopt er iets mis in een scherm, dan tonen we een melding in plaats van een wit scherm.
class Guard extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { if (isChunkError(error)) reloadOnce(); }
  render() {
    if (!this.state.error) return this.props.children;
    if (isChunkError(this.state.error)) {
      return (
        <div className="card stack" style={{ gap: 10 }}>
          <b>Er is een nieuwe versie van de app.</b>
          <span className="small muted">Even opnieuw laden, dan werkt dit scherm weer.</span>
          <button className="btn" onClick={() => window.location.reload()}>Opnieuw laden</button>
        </div>
      );
    }
    return (
      <div className="card stack" style={{ gap: 10 }}>
        <b>Oei, dit scherm lukt even niet.</b>
        <span className="small muted">{String(this.state.error?.message || this.state.error)}</span>
        <button className="btn" onClick={this.props.onBack}>Terug naar het overzicht</button>
      </div>
    );
  }
}

const MONEY = ['overzicht', 'grafiek', 'budgetten', 'toevoegen', 'inzichten', 'spaardoelen', 'abonnementen'];

function NavBtn({ icon, label, on, onClick, badge, className }) {
  return (
    <button onClick={onClick} aria-current={on ? 'page' : undefined} className={className}>
      <span className="nav-ico"><Icon name={icon} size={24} />{badge > 0 && <i className="badge">{badge > 99 ? '99+' : badge}</i>}</span>
      {label}
    </button>
  );
}
