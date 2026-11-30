import { useEffect, useMemo } from 'react';

// Kort feestje na het bewaren: een vinkje en wat muntjes die wegspringen.
// Met 'warn' (bv. "Boodschappen: nog € 40 van € 500") geen feestje, maar een oranje uitroepteken en wat langer zichtbaar.
export default function Celebrate({ text, warn = '', onDone }) {
  useEffect(() => {
    const t = setTimeout(onDone, warn ? 5000 : 2200);
    return () => clearTimeout(t);
  }, [onDone, warn]);
  const bits = useMemo(
    () => Array.from({ length: 16 }, (_, i) => {
      const a = (Math.PI * (0.1 + 0.8 * (i / 15))) ;
      const d = 90 + (i % 4) * 30;
      return { '--x': `${Math.cos(a) * d * (i % 2 ? 1 : -1)}px`, '--y': `${-Math.sin(a) * d - 40}px`, '--r': `${(i * 47) % 360}deg`, animationDelay: `${(i % 5) * 0.03}s` };
    }),
    []
  );
  return (
    <>
      {!warn && <div className="burst" aria-hidden="true">{bits.map((s, i) => <i key={i} style={s} />)}</div>}
      <div className={'toast' + (warn ? ' warn' : '')} role="status" onClick={warn ? onDone : undefined}>
        {warn ? <span className="tick warn" aria-hidden="true">!</span> : <span className="tick">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </span>}
        <span>{text}{warn && <span className="toast-sub">Let op: {warn}</span>}</span>
      </div>
    </>
  );
}
