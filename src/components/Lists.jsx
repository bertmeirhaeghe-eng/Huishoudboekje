import { lazy, Suspense, useCallback, useMemo, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { BasketIllustration } from './Illustrations.jsx';
import { AISLE_ORDER, aisle } from '../lib/kitchen.js';
import { splitItems } from '../lib/commands.js';
import { bestStores, HUISMERK, retailer } from '../lib/prices.js';
import { usePrices, useShopStores } from '../lib/usePrices.js';
import { Attribution, BrandChips, ItemSheet, PriceLine, PriceSummary, StoreDot, StoresPicker, StoresSheet } from './Prices.jsx';

const PantryPhoto = lazy(() => import('./PantryPhoto.jsx'));
import Chores from './Chores.jsx';
import Wishes from './Wishes.jsx';

const PLACES = [
  { id: 'kast', name: 'Kast' },
  { id: 'koelkast', name: 'Koelkast' },
  { id: 'diepvries', name: 'Diepvries' },
  { id: 'andere', name: 'Andere' },
];
const STATUS = {
  ok: { label: 'Genoeg', next: 'bijna' },
  bijna: { label: 'Bijna op', next: 'op' },
  op: { label: 'Op', next: 'ok' },
};

export default function Lists({ hid, home, wishes, members = [], tab, setTab, toast, googleReturn }) {
  const chores = home.chores.filter((c) => !c.done).length;
  return (
    <div className="stack" style={{ maxWidth: 720 }}>
      <h1>{tab === 'voorraad' ? 'Voorraadkast' : tab === 'klusjes' ? 'Klusjes' : tab === 'wensen' ? 'Wenslijst' : 'Boodschappen'}</h1>
      <div className="seg seg-tabs" role="group" aria-label="Lijst">
        <button aria-pressed={!['voorraad', 'klusjes', 'wensen'].includes(tab)} onClick={() => setTab('boodschappen')}>Boodschappen{open(home) ? <span className="seg-n"> ({open(home)})</span> : ''}</button>
        <button aria-pressed={tab === 'voorraad'} onClick={() => setTab('voorraad')}>Voorraad</button>
        <button aria-pressed={tab === 'klusjes'} onClick={() => setTab('klusjes')}>Klusjes{chores ? <span className="seg-n"> ({chores})</span> : ''}</button>
        <button aria-pressed={tab === 'wensen'} onClick={() => setTab('wensen')}>Wensen</button>
      </div>
      {tab === 'wensen' ? <Wishes wishes={wishes} members={members} toast={toast} /> : tab === 'voorraad' ? <Pantry home={home} toast={toast} /> : tab === 'klusjes' ? <Chores home={home} members={members} toast={toast} googleReturn={googleReturn} /> : <Shopping hid={hid} home={home} toast={toast} />}
    </div>
  );
}

const open = (home) => home.shopping.filter((s) => !s.done).length;

function AddBar({ placeholder, onAdd, label }) {
  const [text, setText] = useState('');
  return (
    <form
      className="row"
      onSubmit={(e) => {
        e.preventDefault();
        const t = text.trim();
        if (!t) return;
        onAdd(t);
        setText('');
      }}
    >
      <input className="input grow" value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label={label} maxLength={200} enterKeyHint="done" />
      <button className="btn" disabled={!text.trim()} aria-label="Toevoegen" style={{ minHeight: 50, padding: '0 16px' }}><Icon name="plus" /></button>
    </form>
  );
}

function Shopping({ hid, home, toast }) {
  const { shopping, act } = home;
  const todo = shopping.filter((s) => !s.done);
  const done = shopping.filter((s) => s.done);
  const [stores, setStores] = useShopStores(hid);
  const [order, setOrder] = useState('rayon');
  const [open, setOpen] = useState(null); // id van het product waarvan je de prijzen bekijkt
  const [storesOpen, setStoresOpen] = useState(false);
  const [picking, setPicking] = useState(false); // eerste keer winkels kiezen
  const [justAdded, setJustAdded] = useState(null); // net toegevoegd: merk kiezen?
  const follow = stores?.length ? stores : null;
  const onImage = useCallback((it, url) => act.setShoppingImage(it.id, url), [act]);
  const prices = usePrices(follow ? todo : [], follow, onImage);

  const groups = useMemo(() => {
    const g = new Map();
    if (order === 'winkel' && follow) {
      for (const s of todo) {
        const best = prices.info.get(s.id)?.best?.store || '';
        if (!g.has(best)) g.set(best, []);
        g.get(best).push(s);
      }
      const ids = [...follow.filter((id) => g.has(id)), ...(g.has('') ? [''] : [])];
      return ids.map((id) => [id ? retailer(id).name : 'Geen prijs gevonden', g.get(id), id]);
    }
    for (const s of todo) {
      const a = aisle(s.name);
      if (!g.has(a)) g.set(a, []);
      g.get(a).push(s);
    }
    return AISLE_ORDER.filter((a) => g.has(a)).map((a) => [a, g.get(a)]);
  }, [todo, order, follow, prices.info]);

  const ranking = useMemo(() => bestStores(todo.map((s) => prices.info.get(s.id))), [todo, prices.info]);
  const promos = useMemo(() => todo.filter((s) => prices.info.get(s.id)?.best?.promo).length, [todo, prices.info]);

  async function add(text) {
    const items = splitItems(text);
    const list = items.length ? items : [{ name: text }];
    const n = await act.addShopping(list);
    if (!n) toast('Dat staat al op de lijst');
    else if (list.length === 1 && follow) setJustAdded(list[0].name);
  }

  async function tick(item) {
    const p = await act.toggleShopping(item);
    if (p) toast(`${p.name} staat weer op "genoeg" in de voorraad`);
  }

  async function brand(item, b) {
    try { await act.setShoppingBrand(item.id, b); } catch (e) { toast(e.message); }
  }

  async function share() {
    const text = 'Boodschappen:\n' + todo.map((s) => {
      const p = prices.info.get(s.id);
      const extra = p?.best ? ` (${retailer(p.best.store).name}${p.best.promo ? ', promo' : ''})` : '';
      return `- ${s.qty ? s.qty + ' ' : ''}${s.name}${s.brand ? ` [${s.brand === HUISMERK ? 'huismerk' : s.brand}]` : ''}${extra}`;
    }).join('\n');
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast('Lijst gekopieerd'); }
    } catch {}
  }

  const added = justAdded && todo.find((s) => s.name.toLowerCase() === justAdded.toLowerCase() && !String(s.id).startsWith('tmp'));
  const openItem = open && todo.concat(done).find((s) => s.id === open);

  return (
    <div className="stack" style={{ gap: 12 }}>
      <AddBar placeholder="bv. melk, 6 eieren en brood" label="Iets op de lijst zetten" onAdd={add} />

      {added && (
        <div className="card stack brand-ask" style={{ gap: 8 }}>
          <div className="spread">
            <span className="small"><b>{added.name}</b>: een bepaald merk?</span>
            <button className="icon-btn ghosted" onClick={() => setJustAdded(null)} aria-label="Geen merk kiezen"><Icon name="close" size={18} /></button>
          </div>
          <BrandChips item={added} p={prices.info.get(added.id)} limit={6} onBrand={async (b) => { await brand(added, b); setJustAdded(null); }} />
        </div>
      )}

      {(stores === null || picking) && (
        <div className="card stack" style={{ gap: 10 }}>
          <b>Prijzen en promo's bij je boodschappen</b>
          <span className="small muted">Kies de winkels waar je komt. Dan zie je bij elk product wat het vandaag kost, waar het het goedkoopst is en welke promo's er lopen.</span>
          <StoresPicker stores={stores || []} onChange={(l) => { setPicking(true); setStores(l); }} />
          {picking && stores?.length > 0 && <button className="btn" onClick={() => setPicking(false)}><Icon name="check" /> Klaar</button>}
          <Attribution />
        </div>
      )}

      {follow && todo.length > 0 && (
        <PriceSummary ranking={ranking} promos={promos} total={todo.length} loading={prices.loading} error={prices.error} pro={prices.pro}
          count={follow.length} onStores={() => setStoresOpen(true)} onRefresh={prices.refresh} onRetry={prices.retry} />
      )}

      {follow && todo.length > 1 && (
        <div className="seg small-seg" role="group" aria-label="Sorteren">
          <button aria-pressed={order === 'rayon'} onClick={() => setOrder('rayon')}>Per rayon</button>
          <button aria-pressed={order === 'winkel'} onClick={() => setOrder('winkel')}>Per goedkoopste winkel</button>
        </div>
      )}

      {todo.length === 0 && (
        <div className="card empty">
          <BasketIllustration />
          <b>{done.length ? 'Alles gekocht, goed bezig!' : 'De lijst is leeg'}</b>
          <span className="small muted">Typ hierboven, of tik op de microfoon en zeg "melk en eieren op de lijst".</span>
        </div>
      )}
      <div className="stack stagger" style={{ gap: 12 }}>
        {groups.map(([name, items, storeId]) => (
          <div key={name} className="stack" style={{ gap: 6 }}>
            <span className="tiny bold muted row" style={{ paddingLeft: 4, gap: 6 }}>{storeId && <StoreDot id={storeId} />}{name}</span>
            <div className="card list">
              {items.map((s) => <ShopRow key={s.id} item={s} p={prices.info.get(s.id)} prices={Boolean(follow)} onTick={() => tick(s)} onOpen={() => setOpen(s.id)} onDelete={() => act.deleteShopping(s.id)} />)}
            </div>
          </div>
        ))}
      </div>
      {todo.length > 0 && <button className="btn ghost" onClick={share}><Icon name="share" /> Lijst doorsturen</button>}
      {done.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          <div className="spread">
            <span className="tiny bold muted" style={{ paddingLeft: 4 }}>In het karretje ({done.length})</span>
            <button className="tiny bold link" onClick={() => act.clearDone()}>Wis afgevinkt</button>
          </div>
          <div className="card list done-list">
            {done.map((s) => <ShopRow key={s.id} item={s} onTick={() => tick(s)} onDelete={() => act.deleteShopping(s.id)} />)}
          </div>
        </div>
      )}
      {follow && todo.length > 0 && <Attribution demo={prices.demo} />}
      {follow && todo.length === 0 && <button className="tiny bold link" onClick={() => setStoresOpen(true)} style={{ alignSelf: 'center' }}>Winkels voor prijzen kiezen</button>}

      {openItem && <ItemSheet item={openItem} p={prices.info.get(openItem.id)} stores={follow} pro={prices.pro} demo={prices.demo} onBrand={(b) => brand(openItem, b)} onClose={() => setOpen(null)} />}
      {storesOpen && <StoresSheet stores={stores || []} onChange={setStores} onClose={() => setStoresOpen(false)} />}
    </div>
  );
}

function ShopRow({ item, p, prices, onTick, onOpen, onDelete }) {
  const image = item.image_url || p?.image;
  const sub = [item.qty, item.brand && (item.brand === HUISMERK ? 'huismerk' : item.name.toLowerCase().includes(item.brand.toLowerCase()) ? null : item.brand), item.source && `voor ${item.source}`].filter(Boolean).join(' · ');
  return (
    <div className={'check-row' + (item.done ? ' done' : '')}>
      <button className="check" role="checkbox" aria-checked={item.done} onClick={onTick} aria-label={item.name}>
        <span className="box"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
        {prices && !item.done && (image ? <img className="thumb" src={image} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} /> : <span className="thumb empty" />)}
        <span className="grow" style={{ minWidth: 0 }}>
          <span className="name">{item.name}</span>
          {sub && <span className="tiny muted" style={{ display: 'block' }}>{sub}</span>}
          {prices && !item.done && <PriceLine p={p} />}
        </span>
      </button>
      {onOpen && prices && !item.done && (
        <button className={'icon-btn ghosted price-btn' + (p?.best?.promo ? ' promo' : '')} onClick={onOpen} aria-label={`Prijzen en merk van ${item.name}`}>
          <span aria-hidden="true">€</span>
        </button>
      )}
      <button className="icon-btn ghosted" onClick={onDelete} aria-label={`${item.name} verwijderen`}><Icon name="close" size={18} /></button>
    </div>
  );
}

function Pantry({ home, toast }) {
  const { pantry, act } = home;
  const [place, setPlace] = useState('kast');
  const [edit, setEdit] = useState(null);
  const [photo, setPhoto] = useState(null);
  const cam = useRef(null);
  const gal = useRef(null);
  const low = pantry.filter((p) => p.status !== 'ok');

  async function add(text) {
    const items = splitItems(text);
    const n = await act.addPantry((items.length ? items : [{ name: text }]).map((i) => ({ name: i.name, place })));
    if (!n) toast('Dat staat al in de voorraad');
  }

  async function cycle(item) {
    const next = STATUS[item.status].next;
    const added = await act.setPantryStatus(item, next);
    if (added) toast(`${item.name} staat op de boodschappenlijst`);
  }

  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="seg small-seg" role="group" aria-label="Plaats">
        {PLACES.map((p) => <button key={p.id} aria-pressed={place === p.id} onClick={() => setPlace(p.id)}>{p.name}</button>)}
      </div>
      <AddBar placeholder={`Iets in de ${PLACES.find((p) => p.id === place).name.toLowerCase()} zetten`} label="Iets in de voorraad zetten" onAdd={add} />
      <div className="row" style={{ gap: 8 }}>
        <button className="btn grow" onClick={() => cam.current?.click()}><Icon name="camera" /> Foto van de kast</button>
        <button className="btn ghost" onClick={() => gal.current?.click()} style={{ padding: '0 14px' }}>Uit galerij</button>
      </div>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) setPhoto(f); e.target.value = ''; }} />
      <input ref={gal} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) setPhoto(f); e.target.value = ''; }} />
      <div className="small muted">Tik op een product om aan te duiden of het bijna op of op is. Dan komt het vanzelf op de boodschappenlijst.</div>
      {low.length > 0 && <div className="notice">{low.length === 1 ? '1 product is' : `${low.length} producten zijn`} bijna op of op.</div>}
      {pantry.length === 0 && (
        <div className="card empty">
          <BasketIllustration />
          <b>Nog niets in de voorraad</b>
          <span className="small muted">Zet erin wat je meestal in huis hebt: pasta, rijst, melk, eieren… Of neem een foto van de kast, dan zoek ik het zelf uit. Zo zie je bij elk recept wat je nog moet kopen.</span>
        </div>
      )}
      <div className="stack stagger" style={{ gap: 12 }}>
        {PLACES.map((pl) => {
          const items = pantry.filter((p) => p.place === pl.id);
          if (!items.length) return null;
          return (
            <div key={pl.id} className="stack" style={{ gap: 6 }}>
              <span className="tiny bold muted" style={{ paddingLeft: 4 }}>{pl.name}</span>
              <div className="pantry">
                {items.map((p) => (
                  <button key={p.id} className={'pantry-item ' + p.status} onClick={() => cycle(p)} onContextMenu={(e) => { e.preventDefault(); setEdit(p); }} aria-label={`${p.name}: ${STATUS[p.status].label}. Tik om te wijzigen.`}>
                    <span className="dot" />
                    <span className="grow name">{p.name}</span>
                    <span className="state">{STATUS[p.status].label}</span>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {pantry.length > 0 && <button className="btn ghost" onClick={() => setEdit('kies')}><Icon name="edit" /> Voorraad aanpassen of verwijderen</button>}
      {photo && <Suspense fallback={null}><PantryPhoto file={photo} home={home} place={place} toast={toast} onClose={() => setPhoto(null)} /></Suspense>}
      {edit && <PantryEdit home={home} item={edit === 'kies' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function PantryEdit({ home, item, onClose }) {
  const [pick, setPick] = useState(item);
  const [name, setName] = useState(item?.name || '');
  const [place, setPlace] = useState(item?.place || 'kast');
  const choose = (p) => { setPick(p); setName(p.name); setPlace(p.place); };
  return (
    <div className="backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Voorraad aanpassen" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '85dvh', overflowY: 'auto' }}>
        <div className="spread">
          <h2>{pick ? pick.name : 'Wat wil je aanpassen?'}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Sluiten" style={{ background: 'var(--bg)' }}><Icon name="close" /></button>
        </div>
        {!pick ? (
          <div className="chips-wrap">
            {home.pantry.map((p) => <button key={p.id} className="pill" onClick={() => choose(p)}>{p.name}</button>)}
          </div>
        ) : (
          <>
            <label className="field">Naam<input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
            <div className="seg small-seg" role="group" aria-label="Plaats">
              {PLACES.map((p) => <button key={p.id} aria-pressed={place === p.id} onClick={() => setPlace(p.id)}>{p.name}</button>)}
            </div>
            <button className="btn" disabled={!name.trim()} onClick={async () => { await home.act.updatePantry(pick.id, { name: name.trim(), place }); onClose(); }}><Icon name="check" /> Bewaren</button>
            <button className="btn danger" onClick={async () => { await home.act.deletePantry(pick.id); onClose(); }}><Icon name="trash" /> Uit de voorraad halen</button>
          </>
        )}
      </div>
    </div>
  );
}
