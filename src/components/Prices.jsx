// Prijzen en promo's bij de boodschappenlijst (via Prijsprofeet.be).
import { useState } from 'react';
import Icon from './Icon.jsx';
import { HUISMERK, RETAILERS, euro, retailer, unitText, untilText } from '../lib/prices.js';

// Prijsprofeet vraagt een vermelding op elk scherm met hun gegevens.
export function Attribution({ demo }) {
  return (
    <div className="tiny muted pp-credit">
      {demo ? 'Voorbeeldprijzen (proefmodus). Echte ' : ''}{demo ? 'p' : 'P'}rijzen en promo's via{' '}
      <a href="https://www.prijsprofeet.be" target="_blank" rel="noopener">Prijsprofeet.be</a>. Indicatief: kijk in de winkel.
    </div>
  );
}

export function StoreDot({ id, size = 10 }) {
  return <span className="store-dot" style={{ background: retailer(id).color, width: size, height: size }} aria-hidden="true" />;
}

// Winkels kiezen: tik om te volgen of niet meer te volgen.
export function StoresPicker({ stores, onChange }) {
  const on = new Set(stores || []);
  return (
    <div className="chips-wrap" role="group" aria-label="Winkels die je volgt">
      {RETAILERS.map((r) => (
        <button key={r.id} className="pill" aria-pressed={on.has(r.id)}
          onClick={() => onChange(on.has(r.id) ? (stores || []).filter((s) => s !== r.id) : [...(stores || []), r.id])}>
          <StoreDot id={r.id} /> {r.name}
        </button>
      ))}
    </div>
  );
}

export function StoresSheet({ stores, onChange, onClose }) {
  return (
    <div className="backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Winkels kiezen" onClick={(e) => e.stopPropagation()}>
        <div className="spread">
          <h2>Welke winkels volg je?</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Sluiten" style={{ background: 'var(--bg)' }}><Icon name="close" /></button>
        </div>
        <span className="small muted">Bij elk product op de lijst zie je de prijs en de promo's in deze winkels, en waar het vandaag het voordeligst is. Dit geldt voor het hele gezin.</span>
        <StoresPicker stores={stores} onChange={onChange} />
        <button className="btn" onClick={onClose}><Icon name="check" /> Klaar</button>
        <Attribution />
      </div>
    </div>
  );
}

// Bovenaan de lijst: waar ga je vandaag het best naartoe?
export function PriceSummary({ ranking, promos, total, loading, error, onStores, onRefresh, onRetry, pro, count }) {
  return (
    <div className="card stack price-sum" style={{ gap: 8 }}>
      <div className="spread">
        <b>Prijzen vandaag</b>
        <span className="row" style={{ gap: 4 }}>
          <button className="tiny bold link" onClick={onStores}>Winkels ({count})</button>
          <button className="icon-btn ghosted" onClick={onRefresh} aria-label="Prijzen vernieuwen" disabled={loading}><Icon name="repeat" size={18} /></button>
        </span>
      </div>
      {error ? (
        <div className="small">
          <span className="muted">{error.text}</span>{' '}
          {error.code !== 'niet-ingesteld' && <button className="tiny bold link" onClick={onRetry}>Opnieuw proberen</button>}
        </div>
      ) : loading && !ranking.length ? (
        <span className="small muted">Prijzen opzoeken…</span>
      ) : ranking.length ? (
        <>
          <div className="chips-wrap" style={{ gap: 6 }}>
            {ranking.slice(0, 4).map((r, i) => (
              <span key={r.store} className={'store-chip' + (i === 0 ? ' top' : '')}>
                <StoreDot id={r.store} /> {retailer(r.store).name} <b>{r.n}</b>
              </span>
            ))}
          </div>
          <span className="tiny muted">
            Aantal producten dat daar het voordeligst is{total ? ` (van de ${total})` : ''}.
            {promos ? ` ${promos === 1 ? '1 product is' : `${promos} producten zijn`} in promo.` : ''}
            {!pro ? ' Zonder Pro zie je enkel promo\'s.' : ''}
            {loading ? ' Nog aan het zoeken…' : ''}
          </span>
        </>
      ) : (
        <span className="small muted">{pro ? 'Nog geen prijzen gevonden voor wat op de lijst staat.' : 'Vandaag geen promo\'s gevonden voor wat op de lijst staat in jouw winkels.'}</span>
      )}
    </div>
  );
}

// Onder de naam van een product: beste prijs, waar, en de promo.
export function PriceLine({ p }) {
  if (!p?.best) return null;
  const b = p.best;
  return (
    <span className="price-line">
      <StoreDot id={b.store} size={8} />
      <span className="bold">{euro(b.price)}</span>
      <span className="muted">bij {retailer(b.store).name}</span>
      {b.promo && <span className="promo-tag">{b.label}</span>}
    </span>
  );
}

const brandLabel = (b) => (b === HUISMERK ? 'Huismerk' : b);

// Alles over één product: prijs per winkel en merk kiezen.
export function ItemSheet({ item, p, stores, onBrand, onClose, demo, pro }) {
  const [own, setOwn] = useState('');
  const image = item.image_url || p?.image;
  const missing = (stores || []).filter((s) => !p?.perStore.some((o) => o.store === s));
  return (
    <div className="backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={item.name} onClick={(e) => e.stopPropagation()} style={{ maxHeight: '88dvh', overflowY: 'auto' }}>
        <div className="row" style={{ gap: 12, alignItems: 'center' }}>
          {image ? <img className="thumb big" src={image} alt="" /> : <span className="thumb big empty"><Icon name="bag" /></span>}
          <div className="grow">
            <h2 style={{ margin: 0 }}>{item.name}</h2>
            <span className="small muted">{item.brand ? brandLabel(item.brand) : 'Merk om het even'}{item.qty ? ` · ${item.qty}` : ''}</span>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Sluiten" style={{ background: 'var(--bg)' }}><Icon name="close" /></button>
        </div>

        <div className="stack" style={{ gap: 6 }}>
          <b className="small">Welk merk?</b>
          <BrandChips item={item} p={p} onBrand={onBrand} />
          <form className="row" style={{ gap: 6 }} onSubmit={(e) => { e.preventDefault(); if (own.trim()) { onBrand(own.trim()); setOwn(''); } }}>
            <input className="input grow" value={own} onChange={(e) => setOwn(e.target.value)} placeholder="Ander merk typen" maxLength={60} aria-label="Ander merk" />
            <button className="btn ghost" disabled={!own.trim()} style={{ minHeight: 50 }}>Kies</button>
          </form>
        </div>

        <div className="stack" style={{ gap: 6 }}>
          <b className="small">Vandaag in jouw winkels</b>
          {!p ? <span className="small muted">Prijzen opzoeken…</span> : (
            <div className="card list price-list" style={{ background: 'var(--bg)' }}>
              {p.perStore.map((o) => (
                <div key={o.store} className={'price-row' + (o === p.best ? ' best' : '')}>
                  <StoreDot id={o.store} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="spread" style={{ gap: 8 }}>
                      <b>{retailer(o.store).name}{o === p.best && p.perStore.length > 1 && <span className="best-tag">Voordeligst</span>}</b>
                      <span className="price">
                        {o.was && <s className="tiny muted">{euro(o.was)}</s>} <b>{euro(o.price)}</b>
                      </span>
                    </div>
                    <div className="tiny muted ellipsis">{o.name}{o.qty ? ` · ${o.qty}` : ''}{unitText(o) ? ` · ${unitText(o)}` : ''}</div>
                    {(o.promo || o.loyalty) && (
                      <div className="tiny" style={{ marginTop: 2 }}>
                        {o.promo && <span className="promo-tag">{o.label}</span>} {o.promo && <span className="muted">{untilText(o)}</span>}
                        {o.loyalty && <span className="muted">{o.promo ? ' · ' : ''}met {o.loyaltyProgram || 'klantenkaart'} {euro(o.loyalty)}</span>}
                      </div>
                    )}
                  </div>
                  {o.url && <a className="icon-btn ghosted" href={o.url} target="_blank" rel="noopener" aria-label={`Bekijk bij ${retailer(o.store).name}`}><Icon name="link" size={16} /></a>}
                </div>
              ))}
              {missing.length > 0 && (
                <div className="tiny muted" style={{ padding: '8px 0' }}>
                  {pro ? 'Niet gevonden' : 'Geen promo'} bij {missing.map((s) => retailer(s).name).join(', ')}.
                </div>
              )}
            </div>
          )}
          {!pro && !demo && <span className="tiny muted">Je ziet enkel promo's. Met een Pro-sleutel van Prijsprofeet komt ook de gewone prijs in elke winkel erbij.</span>}
        </div>
        <Attribution demo={demo} />
      </div>
    </div>
  );
}

// Om het even, huismerk, of een A-merk uit wat de winkels hebben.
export function BrandChips({ item, p, onBrand, limit = 8 }) {
  const brands = [...(p?.brands || [])];
  if (item.brand && item.brand !== HUISMERK && !brands.some((b) => b.toLowerCase() === item.brand.toLowerCase())) brands.unshift(item.brand);
  return (
    <div className="chips-wrap" style={{ gap: 6 }}>
      <button className="pill" aria-pressed={!item.brand} onClick={() => onBrand(null)}>Om het even</button>
      <button className="pill" aria-pressed={item.brand === HUISMERK} onClick={() => onBrand(HUISMERK)}>Huismerk</button>
      {brands.slice(0, limit).map((b) => (
        <button key={b} className="pill" aria-pressed={item.brand?.toLowerCase() === b.toLowerCase()} onClick={() => onBrand(b)}>{b}</button>
      ))}
      {!p && <span className="tiny muted" style={{ alignSelf: 'center' }}>merken zoeken…</span>}
    </div>
  );
}
