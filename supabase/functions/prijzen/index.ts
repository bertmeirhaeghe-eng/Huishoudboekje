// Supabase Edge Function "prijzen": prijzen en promo's van de supermarkten voor de boodschappenlijst,
// via de API van Prijsprofeet.be (https://www.prijsprofeet.be/api).
//   action "status": werkt het, en zijn er ook gewone prijzen (Pro)?
//   action "zoek":   voor elk product op de lijst de promo's van vandaag in de gevolgde winkels,
//                    en met een Pro-sleutel ook de gewone prijs in elke winkel.
// De sleutel (geheim PRIJSPROFEET_API_KEY) staat in Supabase, nooit in de app zelf.
// Zonder sleutel werkt het ook (enkel promo's), maar dan met een lagere limiet.
// Alleen wie aangemeld is in het huishoudboekje mag deze functie gebruiken.
// We bewaren hier niets: de app onthoudt de prijzen één dag op het toestel zelf.
// Foto: vinden we in de gevolgde winkels niets met een foto (bv. geen promo), dan zoeken we er een
// in alle winkels (ook oude promo's), en anders bij Open Food Facts (gratis, zonder sleutel).
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const BASE = 'https://www.prijsprofeet.be/api/v1';
const STORES = ['delhaize', 'albert_heijn_be', 'colruyt', 'bioplanet', 'spar_be', 'intermarche', 'carrefour', 'aldi_be', 'lidl_be', 'jumbo_be'];

// Enkel wat de app nodig heeft.
const PROMO_FIELDS = ['retailer', 'name', 'brand', 'image_url', 'price', 'original_price', 'quantity', 'unit', 'unit_price', 'private_label',
  'promotional_keywords', 'promotion_status', 'savings_percentage', 'multi_buy_quantity', 'multi_buy_price', 'valid_from', 'valid_until',
  'valid_until_estimated', 'loyalty_price', 'loyalty_program', 'product_url', 'score'];
const SHELF_FIELDS = ['retailer', 'name', 'brand', 'image_url', 'price', 'quantity', 'unit', 'unit_price', 'product_url'];
const pick = (r: Record<string, unknown>, fields: string[]) => Object.fromEntries(fields.filter((f) => r[f] != null).map((f) => [f, r[f]]));

class PpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

function headers() {
  const h: Record<string, string> = { Accept: 'application/json', 'User-Agent': 'Huishoudboekje/1.0' };
  const key = (Deno.env.get('PRIJSPROFEET_API_KEY') || '').trim();
  if (key) h['X-API-Key'] = key;
  return h;
}

async function get(path: string, params: Record<string, string | number | boolean | undefined>) {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(url, { headers: headers() });
    if (res.ok) return await res.json();
    const text = (await res.text()).replace(/\s+/g, ' ').slice(0, 200);
    // Te veel vragen na elkaar: één keer even wachten en opnieuw.
    if (res.status === 429 && attempt === 0) {
      const wait = Math.min(5, Number(res.headers.get('retry-after')) || 2);
      await new Promise((r) => setTimeout(r, wait * 1000));
      continue;
    }
    throw new PpError(res.status, `Prijsprofeet ${res.status} op ${path}: ${text}`);
  }
  throw new PpError(429, 'Prijsprofeet: te veel vragen');
}

// Heeft de sleutel toegang tot de gewone schapprijzen (Pro of Business)? Eén keer per uur nagaan.
let proCache: { at: number; pro: boolean } | null = null;
async function hasPro() {
  if (!Deno.env.get('PRIJSPROFEET_API_KEY')) return false;
  if (proCache && Date.now() - proCache.at < 3600_000) return proCache.pro;
  let pro = false;
  try {
    await get('/shelf-prices', { q: 'melk', page_size: 1 });
    pro = true;
  } catch (e) {
    if (!(e instanceof PpError) || (e.status !== 401 && e.status !== 403)) throw e;
  }
  proCache = { at: Date.now(), pro };
  return pro;
}

type Ask = { key: string; q: string; name: string; huismerk: boolean; foto: boolean };

const PIC_FIELDS = ['retailer', 'name', 'brand', 'image_url'];
const hasPic = (r: Record<string, unknown>) => typeof r?.image_url === 'string' && /^https:\/\//.test(r.image_url as string);

// Enkel een foto: in alle winkels, eender welke promo (ook voorbije), anders bij Open Food Facts.
// Een fout hier mag de prijzen nooit tegenhouden.
async function findPics(a: Ask) {
  const tries: Record<string, string | number | undefined>[] = [
    { q: a.q, page_size: 20 },
    { q: a.q, promotion_status: 'expired', page_size: 20 },
  ];
  for (const t of tries) {
    try {
      const d = await get('/search', t);
      const pics = (d?.results || []).filter(hasPic).slice(0, 10).map((r: Record<string, unknown>) => pick(r, PIC_FIELDS));
      if (pics.length) return pics;
    } catch (e) {
      if (e instanceof PpError && (e.status === 401 || e.status === 403 || e.status === 429)) break;
    }
  }
  return await offPics(a.q);
}

async function offPics(q: string) {
  try {
    const url = new URL('https://world.openfoodfacts.org/cgi/search.pl');
    for (const [k, v] of Object.entries({ search_terms: q, search_simple: '1', action: 'process', json: '1', page_size: '10',
      countries_tags_en: 'belgium', fields: 'product_name,product_name_nl,brands,image_front_small_url,image_front_url' })) url.searchParams.set(k, v);
    const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'Huishoudboekje/1.0' }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) return [];
    const d = await res.json();
    return (d?.products || []).map((p: Record<string, unknown>) => ({
      name: String(p.product_name_nl || p.product_name || ''),
      brand: String(p.brands || '').split(',')[0].trim() || undefined,
      image_url: p.image_front_small_url || p.image_front_url,
    })).filter((p: Record<string, unknown>) => p.name && hasPic(p)).slice(0, 10);
  } catch {
    return [];
  }
}

async function lookup(a: Ask, stores: string[], pro: boolean) {
  const retailer = stores.join(',');
  const [promos, shelf] = await Promise.all([
    get('/search', { q: a.q, retailer, promotion_status: 'active', private_label: a.huismerk ? true : undefined, page_size: 60 })
      .then((d) => (d?.results || []).filter((r: { promotion_status?: string }) => !r.promotion_status || r.promotion_status === 'active')),
    pro ? get('/shelf-prices', { q: a.name, retailer, max_age_days: 14, page_size: 100 }).then((d) => d?.items || []) : Promise.resolve(null),
  ]);
  const out: Record<string, unknown> = {
    promos: promos.map((r: Record<string, unknown>) => pick(r, PROMO_FIELDS)),
    shelf: shelf ? shelf.map((r: Record<string, unknown>) => pick(r, SHELF_FIELDS)) : null,
  };
  // Geen foto bij de gevolgde winkels? Dan elders een zoeken.
  if (a.foto && !promos.some(hasPic) && !(shelf || []).some(hasPic)) out.pics = await findPics(a);
  return out;
}

// Met een paar tegelijk, zodat het snel gaat maar de limiet niet overschrijdt.
async function pool<T, R>(list: T[], n: number, fn: (t: T) => Promise<R>) {
  const out: R[] = new Array(list.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => {
    while (i < list.length) { const k = i++; out[k] = await fn(list[k]); }
  }));
  return out;
}

const clean = (s: unknown, max: number) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Alleen POST.' }, 405);

  // Wie vraagt dit? Alleen aangemelde gebruikers.
  const auth = req.headers.get('Authorization') || '';
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: who } = await sb.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
  if (!who?.user) return json({ error: 'Meld je eerst aan.' }, 401);

  let body: { action?: string; items?: unknown[]; stores?: unknown[] };
  try { body = await req.json(); } catch { return json({ error: 'fout', reden: 'Geen vraag ontvangen.' }, 400); }

  try {
    if (body.action === 'status') {
      return json({ ready: true, key: Boolean(Deno.env.get('PRIJSPROFEET_API_KEY')), pro: await hasPro() });
    }
    if (body.action === 'zoek') {
      const stores = (Array.isArray(body.stores) ? body.stores : []).map(String).filter((s) => STORES.includes(s));
      if (!stores.length) return json({ error: 'fout', reden: 'Kies eerst welke winkels je volgt.' }, 400);
      const items: Ask[] = (Array.isArray(body.items) ? body.items : []).slice(0, 40).map((x) => {
        const it = (x || {}) as Record<string, unknown>;
        return { key: clean(it.key, 140), q: clean(it.q, 60), name: clean(it.name || it.q, 60), huismerk: it.huismerk === true, foto: it.foto !== false };
      }).filter((a) => a.key && a.q.length >= 2);
      const pro = await hasPro();
      const results: Record<string, unknown> = {};
      const failed: string[] = [];
      await pool(items, 4, async (a) => {
        try { results[a.key] = await lookup(a, stores, pro); } catch (e) {
          console.error('prijzen:', e instanceof Error ? e.message : e);
          if (e instanceof PpError && (e.status === 401 || e.status === 403 || e.status === 429)) throw e;
          failed.push(a.key);
        }
      });
      return json({ pro, results, failed });
    }
    return json({ error: 'fout', reden: 'Onbekende vraag.' }, 400);
  } catch (e) {
    console.error('prijzen:', e instanceof Error ? e.message : e);
    const status = e instanceof PpError ? e.status : 500;
    if (status === 429) return json({ error: 'druk', reden: 'Even te veel prijzen gevraagd. Probeer het binnen een minuutje opnieuw.' }, 429);
    if (status === 401 || status === 403) return json({ error: 'niet-ingesteld', reden: 'Prijsprofeet weigert de sleutel. Kijk of PRIJSPROFEET_API_KEY klopt in Supabase.' }, 503);
    return json({ error: 'fout', reden: 'Prijsprofeet gaf geen antwoord. Probeer het later opnieuw.' }, 502);
  }
});
