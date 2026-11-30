// De wenslijst van het gezin. Wijzigingen staan meteen op het scherm en worden daarna bewaard.
// Ontbreekt de tabel nog (schema.sql niet opnieuw uitgevoerd), dan zeggen we dat duidelijk.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { store } from './store.js';
import { cleanName } from './wishes.js';

const TABLE = 'wishes';
const NO_TABLE = 'De wenslijst is nog niet klaar in de database. Plak supabase/schema.sql opnieuw in Supabase (SQL Editor) en klik op Run.';
const friendly = (e) => (/wishes/.test(e?.message || '') && /(exist|schema cache|find)/i.test(e?.message || '') ? NO_TABLE : e?.message || String(e));

export function useWishes(hid) {
  const [wishes, setWishes] = useState([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setWishes(await store.listRows(TABLE, hid));
      setError('');
    } catch (e) {
      setError(friendly(e));
    } finally {
      setReady(true);
    }
  }, [hid]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => store.subscribe(hid, load, [TABLE]), [hid, load]);

  const run = useCallback(async (local, remote) => {
    if (local) setWishes(local);
    try {
      const out = await remote();
      await load();
      return out;
    } catch (e) {
      await load();
      throw new Error(friendly(e));
    }
  }, [load]);

  const act = useMemo(() => {
    const fields = (w) => ({
      person: cleanName(w.person),
      title: String(w.title || '').trim().slice(0, 120),
      note: String(w.note || '').trim().slice(0, 1000) || null,
      link: w.link || null,
      price_cents: w.price_cents > 0 ? Math.round(w.price_cents) : null,
    });
    return {
      reload: load,
      add(w) {
        const row = { ...fields(w), household_id: hid, bought: false };
        if (!row.person || !row.title) return Promise.reject(new Error('Vul een naam en een cadeau in.'));
        const tmp = { ...row, id: 'tmp' + Date.now(), created_at: new Date().toISOString() };
        return run((list) => [...list, tmp], () => store.addRows(TABLE, [row]));
      },
      update(id, w) {
        const patch = fields(w);
        if (!patch.person || !patch.title) return Promise.reject(new Error('Vul een naam en een cadeau in.'));
        return run((list) => list.map((x) => (x.id === id ? { ...x, ...patch } : x)), () => store.updateRow(TABLE, id, patch));
      },
      setBought(id, bought) {
        const patch = { bought, bought_at: bought ? new Date().toISOString() : null };
        return run((list) => list.map((x) => (x.id === id ? { ...x, ...patch } : x)), () => store.updateRow(TABLE, id, patch));
      },
      remove(id) {
        return run((list) => list.filter((x) => x.id !== id), () => store.deleteRows(TABLE, [id]));
      },
    };
  }, [hid, load, run]);

  return { wishes, ready, error, act };
}
