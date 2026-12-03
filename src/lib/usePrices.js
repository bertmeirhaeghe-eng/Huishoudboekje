// Prijzen bij de boodschappenlijst ophalen en een dag onthouden op dit toestel.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { store } from './store.js';
import { todayISO } from './format.js';
import { cleanStores, pricesFor, priceKey, searchFor } from './prices.js';

// ───────────── Gevolgde winkels (voor het hele gezin) ─────────────

const listeners = new Set();

export function useShopStores(hid) {
  const [stores, setStores] = useState(undefined); // undefined = nog aan het laden, null = nog niets gekozen
  const load = useCallback(async () => {
    try { setStores(cleanStores(await store.getShopStores(hid))); } catch { setStores(null); }
  }, [hid]);
  useEffect(() => { load(); listeners.add(load); return () => listeners.delete(load); }, [load]);
  const save = useCallback(async (list) => {
    const clean = cleanStores(list) || [];
    setStores(clean);
    await store.setShopStores(hid, clean);
    listeners.forEach((fn) => fn());
  }, [hid]);
  return [stores, save];
}

// ───────────── Prijzen ─────────────

// v2: met de extra foto's (pics) erbij.
const CACHE = 'boekje-prijzen-v2';
function readCache(day, storesKey) {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE) || 'null');
    if (c && c.day === day && c.stores === storesKey) return c;
  } catch {}
  return { day, stores: storesKey, data: {}, pro: false, demo: false };
}
function writeCache(c) {
  try { localStorage.setItem(CACHE, JSON.stringify(c)); } catch {
    // Vol? Dan beginnen we gewoon opnieuw.
    try { localStorage.removeItem(CACHE); } catch {}
  }
}

export function usePrices(items, stores, onImage) {
  const day = todayISO();
  const storesKey = (stores || []).join(',');
  const [cache, setCache] = useState(() => readCache(day, storesKey));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null); // { code, text }
  const busy = useRef(false);

  useEffect(() => { setCache(readCache(day, storesKey)); }, [day, storesKey]);

  const wanted = useMemo(() => items.filter((i) => i.name), [items]);
  const missing = useMemo(() => {
    const seen = new Set();
    return wanted.map(searchFor).filter((a) => !(a.key in cache.data) && !seen.has(a.key) && seen.add(a.key));
  }, [wanted, cache]);

  const fetchMissing = useCallback(async (asks, base) => {
    if (!stores?.length || !asks.length || busy.current) return;
    busy.current = true;
    setLoading(true);
    let next = base;
    try {
      for (let i = 0; i < asks.length; i += 20) {
        const part = asks.slice(i, i + 20);
        const r = await store.prices('zoek', { items: part, stores });
        const data = { ...next.data };
        for (const a of part) data[a.key] = r?.results?.[a.key] || { promos: [], shelf: null };
        next = { ...next, data, pro: Boolean(r?.pro), demo: Boolean(r?.demo) };
        setCache(next);
        writeCache(next);
      }
      setError(null);
    } catch (e) {
      setError({ code: e.code || 'fout', text: e.reden || e.message });
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, [stores]);

  useEffect(() => {
    if (missing.length && !error) fetchMissing(missing, cache);
  }, [missing, cache, error, fetchMissing]);

  const refresh = useCallback(() => {
    const fresh = { day, stores: storesKey, data: {}, pro: cache.pro, demo: cache.demo };
    setError(null);
    setCache(fresh);
    writeCache(fresh);
  }, [day, storesKey, cache.pro, cache.demo]);

  const info = useMemo(() => {
    const m = new Map();
    if (!stores?.length) return m;
    for (const it of wanted) {
      const raw = cache.data[priceKey(it)];
      if (raw) m.set(it.id, pricesFor(it, raw, stores));
    }
    return m;
  }, [wanted, cache, stores]);

  // Een foto die we vinden, bewaren we bij het product (dan ziet ook de rest van het gezin ze).
  const saved = useRef(new Set());
  useEffect(() => {
    if (!onImage) return;
    for (const it of wanted) {
      const img = info.get(it.id)?.image;
      if (img && !it.image_url && !String(it.id).startsWith('tmp') && !saved.current.has(it.id) && /^https:\/\//.test(img)) {
        saved.current.add(it.id);
        onImage(it, img);
      }
    }
  }, [info, wanted, onImage]);

  return { info, loading, error, pro: cache.pro, demo: cache.demo, refresh, retry: () => setError(null) };
}
