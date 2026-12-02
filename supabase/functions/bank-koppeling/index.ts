// Supabase Edge Function "bank-koppeling": haalt verrichtingen rechtstreeks bij de bank op via
// Enable Banking (open banking, PSD2). Alleen lezen: deze functie kan nooit geld overschrijven.
// Elk gezin kiest zelf zijn bank in de app (KBC, Belfius, Crelan, ...). De sleutels hieronder
// zijn van wie de app beheert; wie de app gebruikt, ziet ze nooit.
//
// Geheimen in Supabase (Edge Functions → Secrets), nooit in de app zelf:
//   ENABLE_BANKING_APP_ID       het Application ID uit het Enable Banking Control Panel
//   ENABLE_BANKING_PRIVATE_KEY  de volledige inhoud van het .pem-bestand dat je kreeg
// Optioneel:
//   BANK_REDIRECT_URL  adres van de app (standaard https://bertmeirhaeghe-eng.github.io/Huishoudboekje/)
//   BANK_NAME          bank als de app geen bank meestuurt (standaard Crelan, voor oudere versies van de app)
//   BANK_COUNTRY       land (standaard BE)
//
// Alleen de eigenaar van het gezin kan de bank koppelen en verrichtingen ophalen.
// De sessie van de bank wordt bewaard in de tabel bank_links, die de app zelf niet kan lezen.
//
// Automatisch importeren: een geplande taak in de database (pg_cron, zie schema.sql) roept deze
// functie op met { action: 'auto' } en de sleutel uit de tabel bank_auto_sleutel. Om 7u, 12u en 19u
// (Belgische tijd) haalt de functie dan voor elk gezin met een koppeling de nieuwe verrichtingen op
// en bewaart ze, met dezelfde dubbel-controle als het importscherm in de app.
// Zet bij deze functie in Supabase "Enforce JWT verification" uit: de geplande taak heeft geen
// aanmelding. De functie controleert zelf wie er vraagt.
import { createClient } from 'npm:@supabase/supabase-js@2';

const API = 'https://api.enablebanking.com';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const env = (k: string, d = '') => Deno.env.get(k) || d;
const REDIRECT = () => env('BANK_REDIRECT_URL', 'https://bertmeirhaeghe-eng.github.io/Huishoudboekje/');
const NIET_TOEGELATEN = 'De bank gaf geen rekening door. Deze rekening is waarschijnlijk nog niet toegelaten. Vraag aan wie de app beheert om ze één keer toe te laten, en probeer daarna opnieuw.';
const MAX_DAYS = 180; // Europese regel: na 180 dagen moet je de toestemming opnieuw geven.
const FIRST_DAYS = 90; // De eerste keer halen we 3 maanden op.
const OVERLAP_DAYS = 10; // Daarna altijd wat overlap: de dubbel-controle in de app haalt wat er al staat eruit.

class Fout extends Error {
  code: string;
  status: number;
  http = 0; // de oorspronkelijke status van Enable Banking
  constructor(code: string, message: string, status = 400) { super(message); this.code = code; this.status = status; }
}

// ───────────── Aanmelden bij Enable Banking (JWT, RS256) ─────────────

const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === 'string' ? new TextEncoder().encode(b) : new Uint8Array(b);
  let s = '';
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

// Een "RSA PRIVATE KEY" (PKCS#1) inpakken als PKCS#8, want alleen dat kan WebCrypto lezen.
function pkcs1to8(der: Uint8Array): Uint8Array {
  const len = (n: number) => (n < 128 ? [n] : n < 256 ? [0x81, n] : n < 65536 ? [0x82, n >> 8, n & 255] : [0x83, n >> 16, (n >> 8) & 255, n & 255]);
  const algo = [0x02, 0x01, 0x00, 0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  const octet = [0x04, ...len(der.length)];
  const body = algo.length + octet.length + der.length;
  return new Uint8Array([0x30, ...len(body), ...algo, ...octet, ...der]);
}

let keyCache: CryptoKey | null = null;
async function privateKey(): Promise<CryptoKey> {
  if (keyCache) return keyCache;
  const pem = env('ENABLE_BANKING_PRIVATE_KEY').replace(/\\n/g, '\n');
  if (!pem.includes('PRIVATE KEY')) throw new Fout('niet-ingesteld', 'Het geheim ENABLE_BANKING_PRIVATE_KEY staat nog niet (goed) in Supabase.', 503);
  const pkcs1 = /BEGIN RSA PRIVATE KEY/.test(pem);
  const b64 = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  let der = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  if (pkcs1) der = pkcs1to8(der);
  try {
    keyCache = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  } catch {
    throw new Fout('niet-ingesteld', 'De sleutel in ENABLE_BANKING_PRIVATE_KEY kan niet gelezen worden. Plak de volledige inhoud van het .pem-bestand.', 503);
  }
  return keyCache;
}

async function token(): Promise<string> {
  const appId = env('ENABLE_BANKING_APP_ID').trim();
  if (!appId) throw new Fout('niet-ingesteld', 'Het geheim ENABLE_BANKING_APP_ID staat nog niet in Supabase.', 503);
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ typ: 'JWT', alg: 'RS256', kid: appId }));
  const body = b64url(JSON.stringify({ iss: 'enablebanking.com', aud: 'api.enablebanking.com', iat: now, exp: now + 3600 }));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', await privateKey(), new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(sig)}`;
}

// Wie de app nu gebruikt: zo weet de bank dat er iemand aanwezig is (dan gelden ruimere limieten).
let psu: Record<string, string> = {};

async function eb(method: string, path: string, body?: unknown) {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json', ...psu },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try { data = text ? JSON.parse(text) : {}; } catch { /* geen JSON */ }
  if (!res.ok) {
    console.error('enable banking', method, path, res.status, text.slice(0, 500));
    const msg = String(data.message || data.error || data.detail || '');
    if (res.status === 401 && /application|jwt|token|kid|signature/i.test(msg + text)) {
      throw new Fout('niet-ingesteld', 'Enable Banking herkent de app niet. Kijk of ENABLE_BANKING_APP_ID en de sleutel kloppen.', 503);
    }
    if (/expired|revoked|invalid session|session.*(closed|not found)|EXPIRED|REVOKED|CLOSED/i.test(msg + text) || (res.status === 401 && path.startsWith('/accounts'))) {
      throw new Fout('verlopen', 'De toestemming bij de bank is verlopen. Vernieuw ze even, dat duurt een minuutje.', 409);
    }
    if (res.status === 429) throw new Fout('te-vaak', 'De bank laat maar een paar keer per dag ophalen toe. Probeer het later opnieuw.', 429);
    const f = new Fout('bank', `De bank gaf een fout (${res.status}). Probeer het later opnieuw.`, 502);
    f.http = res.status;
    throw f;
  }
  return data;
}

// ───── BEGIN GEDEELD MET DE APP (niet hier aanpassen: src/lib/bankauto.js en npm run bank-delen) ─────
// @ts-ignore: gegenereerde JavaScript
var Gedeeld=(()=>{var __defProp=Object.defineProperty;var __getOwnPropDesc=Object.getOwnPropertyDescriptor;var __getOwnPropNames=Object.getOwnPropertyNames;var __hasOwnProp=Object.prototype.hasOwnProperty;var __export=(target,all)=>{for(var name in all)__defProp(target,name,{get:all[name],enumerable:true})};var __copyProps=(to,from,except,desc)=>{if(from&&typeof from==="object"||typeof from==="function"){for(let key of __getOwnPropNames(from))if(!__hasOwnProp.call(to,key)&&key!==except)__defProp(to,key,{get:()=>from[key],enumerable:!(desc=__getOwnPropDesc(from,key))||desc.enumerable})}return to};var __toCommonJS=mod=>__copyProps(__defProp({},"__esModule",{value:true}),mod);var bankauto_exports={};__export(bankauto_exports,{AUTO_HOURS:()=>AUTO_HOURS,AUTO_TZ:()=>AUTO_TZ,autoImport:()=>autoImport,dupWindow:()=>dupWindow,isAutoHour:()=>isAutoHour,localDay:()=>localDay,localHour:()=>localHour,newerBalance:()=>newerBalance});var eur=new Intl.NumberFormat("nl-BE",{style:"currency",currency:"EUR"});var eurRound=new Intl.NumberFormat("nl-BE",{style:"currency",currency:"EUR",maximumFractionDigits:0});var RULES=[{cat:"resto_klant",book:"zaak",words:["met een klant","met klant","zakenlunch","zakendiner","lunch met","etentje met klant"]},{cat:"it_materiaal",book:"zaak",words:["laptop","computer","pc","scherm","monitor","software","licentie","server","hosting","domeinnaam","muis","toetsenbord","harde schijf"]},{cat:"bbq_materiaal",book:"zaak",words:["bbq","barbecue","houtskool","grill","rooster","smoker","aanmaakblokjes","briketten"]},{cat:"boekhouder",book:"zaak",words:["boekhouder","accountant","boekhouding"]},{cat:"opleiding",book:"zaak",words:["opleiding","cursus","training","seminarie","congres","vakboek"]},{cat:"ingredienten",book:"zaak",words:["ingredi\xEBnten","ingredienten","groothandel","makro","hanos","bidfood"]},{cat:"loon_prive",book:"zaak",words:["loon naar priv\xE9","loon naar prive","mezelf uitbetaald","bezoldiging"]},{cat:"factuur_it",book:"zaak",type:"in",words:["factuur","consultancy","it-opdracht","it opdracht","klant betaald","klant heeft betaald"]},{cat:"workshop",book:"zaak",type:"in",words:["workshop"]},{cat:"catering",book:"zaak",type:"in",words:["catering","traiteur"]},{cat:"loon",type:"in",words:["loon","salaris","wedde","pensioen","vakantiegeld","eindejaarspremie"]},{cat:"groeipakket",type:"in",words:["groeipakket","kindergeld","kinderbijslag"]},{cat:"terugbetaling",type:"in",words:["terugbetaling","terugbetaald","mutualiteit","ziekenfonds","cm ","teruggestort","terug gekregen","teruggekregen"]},{cat:"auto",zaak:"auto_zaak",words:["tanken","getankt","benzine","diesel","brandstof","opladen","laadpaal","parking","parkeren","garage","onderhoud auto","carwash","banden","auto","wagen","tolweg","vignet"]},{cat:"telefoon",book:"zaak",words:["proximus","telenet","orange","mobile vikings","gsm-rekening","gsm rekening","telefoonrekening","internetrekening"]},{cat:"boodschappen",zaak:"ingredienten",words:["boodschappen","supermarkt","winkel","delhaize","colruyt","aldi","lidl","carrefour","albert heijn","okay","spar","intermarch\xE9","intermarche","jumbo","bakker","beenhouwer","slager","brood","melk","groenten","fruit","vlees","markt"]},{cat:"uit_eten",zaak:"resto_klant",words:["restaurant","resto","frietkot","frituur","friet","pizza","take-away","takeaway","afhaal","sushi","kebab","caf\xE9","cafe","uit eten","gaan eten","iets gaan drinken","brasserie","lunch","ontbijt"]},{cat:"wonen",words:["huur","woonkrediet","lening huis","hypotheek","elektriciteit","stroom","gas","water","energie","verwarming","stookolie","mazout","meubel","ikea","brico","gamma","hubo","klusjes","loodgieter","schilder"]},{cat:"kinderen",words:["school","schoolreis","kinderopvang","opvang","cr\xE8che","creche","speelgoed","zakgeld","kinderen","luiers","jeugdbeweging","chiro","scouts","ksa"]},{cat:"gezondheid",words:["apotheek","dokter","huisarts","tandarts","ziekenhuis","kinesist","kin\xE9","kine","medicijnen","medicatie","bril","lenzen","specialist"]},{cat:"vrije_tijd",words:["cinema","film","sport","voetbal","fitness","zwembad","uitstap","pretpark","hobby","vakantie","concert","museum","boek","spel","game","dagje uit"]},{cat:"kleding",words:["kleren","kleding","schoenen","jas","broek","trui","kleedje","zara","h&m","primark","zeeman","jbc"]},{cat:"verzekering",words:["verzekering","polis","familiale","brandverzekering","autoverzekering"]},{cat:"abonnement",zaak:"telefoon",words:["netflix","spotify","disney","streamz","abonnement","streaming","krant","internet","gsm"]},{cat:"cadeaus",words:["cadeau","cadeautje","geschenk","verjaardag","kado","sinterklaas","kerstcadeau"]}];function findRule(text){for(const r of RULES){for(const w of r.words){const re=new RegExp("(^|[^a-z\xE0-\xFF])"+w.trim().replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"([^a-z\xE0-\xFF]|$)");const m=text.match(re);if(m)return{rule:r,word:w.trim(),index:m.index+m[1].length}}}return null}var norm=s=>String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").trim();function parseBankAmount(s){let t=String(s||"").replace(/[€\s]|EUR/gi,"");if(!t)return null;const neg=/^-|-$/.test(t)||/^\(.*\)$/.test(t);t=t.replace(/[-+()]/g,"");if(/,\d{1,2}$/.test(t))t=t.replace(/\./g,"").replace(",",".");else t=t.replace(/,/g,"");const n=Number(t);if(!Number.isFinite(n))return null;return Math.round(n*100)*(neg?-1:1)}function parseBankDate(s){const t=String(s||"").trim();let m=t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);if(m)return`${m[3]}-${m[2].padStart(2,"0")}-${m[1].padStart(2,"0")}`;m=t.match(/^(\d{4})-(\d{2})-(\d{2})/);if(m)return`${m[1]}-${m[2]}-${m[3]}`;return null}function cleanName(name,note,type){let n=String(name||"").replace(/\s{2,}.*$/,"").replace(/\s+P2P MOBILE$/i,"").trim();if(!n||n==='"'||/^vervaldag krediet/i.test(n)){if(/krediet/i.test(n)||/kredietlasten/i.test(type))return"Afbetaling krediet";const m=String(note||"").replace(/\d{2}-\d{2}-\d{4}.*$/,"").trim();return m||String(type||"").trim()||"Bankverrichting"}return n.replace(/^Doccle\s*-\s*/i,"").replace(/^(Dhr|Mevr|Mr|Mw)\.?\s+/i,"").trim()}var BANK_RULES=[{cat:"boodschappen",words:["crf mkt","carrefour","colruyt","albert heijn","delhaize","aldi","lidl","okay","spar","intermarche","jumbo","bakkerij","bakker","brood","slagerij","beenhouwerij","vleeshandel","groente en fruit","groenten","viscentrale","vishandel","drankcenter","too good to go","kruidvat","markt","consum","patisserie","mercadona"]},{cat:"wonen",words:["krediet","kredietlasten","woonkrediet","engie","electrabel","luminus","eneco","fluvius","watergroep","farys","imog","ivbo","hubo","brico","gamma","ikea","schrijnwerk","loodgieter"]},{cat:"verzekering",words:["baloise","cm verzekeringen","verzekeringen cm","ag insurance","ethias","axa","p&v","kbc verzekeringen","allianz","dvv","budgetplan"]},{cat:"gezondheid",words:["apotheek","farmacia","pharmacie","pharma","tandarts","dokter","huisarts","ziekenhuis","az ","kine","opticien"]},{cat:"kinderen",words:["school","basisschool","chiro","scouts","ksa","kinderopvang","baby","speelgoed","jeugd"]},{cat:"abonnement",words:["telenet","proximus","orange","base ","mobile vikings","netflix","spotify","disney","streamz","youtube","apple.com","google"]},{cat:"vrije_tijd",words:["bibliotheek","sport","zwembad","cinema","kinepolis","pretpark","museum","concert","ryanair","brussels airlines","booking","airbnb","hotel"]},{cat:"kleding",words:["mode","zara","h&m","primark","zeeman","jbc","c&a","schoenen"]},{cat:"uit_eten",words:["restaurant","resto","frituur","frietkot","pizza","cafe","brasserie","mcdonald","quick","domino","takeaway","deliveroo","uber eats"]},{cat:"auto",words:["tank","brandstof","q8","esso","total","shell","texaco","lukoil","dats 24","parking","garage","carwash"]}];var IN_RULES=[{cat:"groeipakket",words:["groeipakket","parentia","kidslife","fons","infino","gezinsbijslag"]},{cat:"terugbetaling",words:["mutualiteit","ziekenfonds"," cm ","christelijke mutualiteit","helan","solidaris","partena","terugbetaling","federal finance","financien","belastingen"]},{cat:"loon",words:["loon","salaris","wedde","pensioen","vakantiegeld","eindejaarspremie","bezoldiging"]}];var BANK_COSTS=/debetintresten|recht op geschriften|debetkaart|beheerskosten|kosten|intresten/i;var CASH=/opneming|geldopneming|atm|storting banksys|storting/i;function match(rules,text){for(const r of rules){for(const w of r.words)if(text.includes(w))return r.cat}return null}function suggestCategory({type,name,note,kind}){const text=" "+norm(`${name} ${note} ${kind}`).replace(/\s+/g," ")+" ";if(type==="in"){return match(IN_RULES,text)||"andere_in"}if(BANK_COSTS.test(kind))return"andere";if(/brandstof/i.test(kind))return"auto";const own=match(BANK_RULES,text);if(own)return own;const hit=findRule(text);if(hit&&!hit.rule.type&&!hit.rule.book)return hit.rule.cat;return"andere"}function bankRow({date,cents,rawName="",note="",kind="",saldo=null},own){if(!date||!cents)return null;rawName=String(rawName||"");note=String(note||"");kind=String(kind||"");const type=cents>0?"in":"uit";const name=cleanName(rawName,note,kind);const nameN=norm(rawName);const isOwn=own.some(o=>nameN.includes(o)||o.split(/\s+/).filter(w=>w.length>=3).every(w=>nameN.includes(w)));const isCash=CASH.test(kind);const memo=/\d{2}-\d{2}-\d{4} \d{2}:\d{2}/.test(note)||/^[\d/+*\s]+$/.test(note)?"":note.trim();return{date,type,amount_cents:Math.abs(cents),category:suggestCategory({type,name:rawName,note,kind}),note:(memo&&memo.length<=60&&!/^\/C\//.test(memo)?`${name}: ${memo}`:name).slice(0,300),kind:kind.trim(),own:isOwn,cash:isCash,saldo:Number.isInteger(saldo)?saldo:null}}function closingBalance(rows){const withSaldo=rows.filter(r=>Number.isInteger(r.saldo));if(!withSaldo.length)return null;const date=withSaldo.reduce((m,r)=>r.date>m?r.date:m,withSaldo[0].date);const day=withSaldo.filter(r=>r.date===date);const before=new Set(day.map(r=>r.saldo-(r.type==="in"?r.amount_cents:-r.amount_cents)));const last=day.filter(r=>!before.has(r.saldo));return{date,amount_cents:(last.length===1?last[0]:day[0]).saldo}}function shiftDate(iso,days){const d=new Date(`${iso}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}var NEAR_BEFORE=5;var NEAR_AFTER=2;var dayDiff=(a,b)=>Math.round((Date.parse(`${a}T12:00:00Z`)-Date.parse(`${b}T12:00:00Z`))/864e5);function markDuplicates(rows,existing){const left=existing.map(e=>({...e,used:false}));const dup=new Map;const maybe=new Map;const order=rows.map((r,i)=>i).sort((a,b)=>Number(Boolean(rows[a].own||rows[a].cash))-Number(Boolean(rows[b].own||rows[b].cash)));for(const i of order){const r=rows[i];const e=left.find(x=>!x.used&&x.date===r.date&&x.amount_cents===r.amount_cents&&x.type===r.type);if(e){e.used=true;dup.set(i,e.note||"")}}for(const i of order){if(dup.has(i))continue;const r=rows[i];let best=null;for(const x of left){if(x.used||x.amount_cents!==r.amount_cents||x.type!==r.type)continue;if(r.note&&x.note===r.note)continue;const d=dayDiff(r.date,x.date);if(d>NEAR_BEFORE||d<-NEAR_AFTER)continue;if(!best||Math.abs(d)<Math.abs(best.d))best={x,d}}if(best){best.x.used=true;maybe.set(i,{date:best.x.date,note:best.x.note||""})}}return rows.map((r,i)=>({...r,dup:dup.has(i),dupNote:dup.get(i)||"",maybe:maybe.get(i)||null}))}var apiCents=a=>a&&a.amount!=null?parseBankAmount(String(a.amount).replace(",",".")):null;function readBankApi(transactions,{ownNames=[]}={}){const own=ownNames.map(norm).filter(x=>x.length>=3);const rows=[];const seen=new Set;for(const t of transactions||[]){if(!t||t.status&&t.status!=="BOOK")continue;if(t.entry_reference){if(seen.has(t.entry_reference))continue;seen.add(t.entry_reference)}let cents=apiCents(t.transaction_amount);if(!cents)continue;const out=t.credit_debit_indicator?t.credit_debit_indicator==="DBIT":cents<0;cents=Math.abs(cents)*(out?-1:1);const party=out?t.creditor:t.debtor;const info=Array.isArray(t.remittance_information)?t.remittance_information.join(" "):String(t.remittance_information||"");const code=t.bank_transaction_code||{};const row=bankRow({date:parseBankDate(t.booking_date||t.value_date||t.transaction_date||""),cents,rawName:party?.name||"",note:info.replace(/\s+/g," ").trim(),kind:code.description||t.note||"",saldo:apiCents(t.balance_after_transaction)},own);if(row)rows.push(row)}return rows.sort((a,b)=>b.date.localeCompare(a.date))}var BOOKED=["CLBD","ITBD","closingBooked","interimBooked"];function apiClosing(rows,balances){const fromRows=closingBalance(rows);if(fromRows)return fromRows;const list=(balances||[]).filter(b2=>BOOKED.includes(b2.balance_type)&&Number.isInteger(apiCents(b2.balance_amount)));if(!list.length)return null;const b=list.sort((x,y)=>BOOKED.indexOf(x.balance_type)-BOOKED.indexOf(y.balance_type))[0];const last=rows.reduce((m,r)=>r.date>m?r.date:m,"");const ref=parseBankDate(b.reference_date||"");const date=ref||last;if(!date)return null;return{date,amount_cents:apiCents(b.balance_amount)}}var AUTO_HOURS=[7,12,19];var AUTO_TZ="Europe/Brussels";function localHour(when=new Date,tz=AUTO_TZ){const h=new Intl.DateTimeFormat("en-GB",{hour:"numeric",hourCycle:"h23",timeZone:tz}).format(when);return Number(h)%24}function localDay(when=new Date,tz=AUTO_TZ){return new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:tz}).format(when)}function isAutoHour(when=new Date,hours=AUTO_HOURS,tz=AUTO_TZ){return hours.includes(localHour(when,tz))}function dupWindow(rows){const dates=rows.map(r=>r.date).sort();if(!dates.length)return null;return{from:shiftDate(dates[0],-NEAR_BEFORE),to:shiftDate(dates[dates.length-1],NEAR_AFTER)}}function autoImport(transactions,existing,{book="gezin",balances=[]}={}){const rows=readBankApi(transactions);const marked=markDuplicates(rows,(existing||[]).filter(e=>(e.book||"gezin")===book));const entries=marked.filter(r=>!r.dup&&!r.maybe).map(r=>({book,type:r.type,amount_cents:r.amount_cents,category:book==="zaak"?r.type==="in"?"andere_zaak_in":"andere_zaak":r.category,date:r.date,note:r.note||null}));return{rows,entries,skipped:marked.length-entries.length,closing:apiClosing(rows,balances)}}function newerBalance(closing,current){return Boolean(closing&&(!current||closing.date>=String(current.as_of).slice(0,10)))}return __toCommonJS(bankauto_exports);})();
// ───── EINDE GEDEELD MET DE APP ─────

// ───────────── Hulpjes ─────────────

const day = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return day(d); };

type Account = { uid: string; iban: string; name: string; currency: string };

// De lijst van banken per land verandert zelden: een uur onthouden.
const COUNTRIES = ['BE', 'NL', 'LU', 'FR', 'DE'];
const bankCache: Record<string, { at: number; list: Array<Record<string, unknown>> }> = {};
async function banksIn(country: string) {
  const c = bankCache[country];
  if (c && Date.now() - c.at < 3600_000) return c.list;
  const list = await eb('GET', `/aspsps?country=${encodeURIComponent(country)}&psu_type=personal`);
  const aspsps = (list.aspsps as Array<Record<string, unknown>>) || [];
  bankCache[country] = { at: Date.now(), list: aspsps };
  return aspsps;
}
const countryOf = (v: unknown) => {
  const c = String(v || env('BANK_COUNTRY', 'BE')).toUpperCase();
  return COUNTRIES.includes(c) ? c : 'BE';
};
const publicLink = (l: Record<string, unknown> | null) => (l && l.session_id
  ? {
    linked: true,
    bank: l.bank,
    valid_until: l.valid_until,
    accounts: ((l.accounts as Account[]) || []).map((a) => ({ uid: a.uid, iban: a.iban, name: a.name })),
    // undefined = de database kent automatisch importeren nog niet (schema.sql niet opnieuw uitgevoerd)
    auto: 'auto' in l ? l.auto !== false : undefined,
    auto_last: l.auto_last || null,
    auto_hours: Gedeeld.AUTO_HOURS,
  }
  : { linked: false });

// Alle verrichtingen van één rekening vanaf een datum, met alleen wat de app nodig heeft.
async function transactionsOf(uid: string, from: string) {
  const transactions: Array<Record<string, unknown>> = [];
  let key = '';
  for (let page = 0; page < 30; page++) {
    const q = new URLSearchParams({ date_from: from });
    if (key) q.set('continuation_key', key);
    const r = await eb('GET', `/accounts/${encodeURIComponent(uid)}/transactions?${q}`);
    // Alleen wat de app nodig heeft, de rest blijft bij de bank.
    for (const t of (r.transactions as Array<Record<string, any>>) || []) {
      transactions.push({
        entry_reference: t.entry_reference || null,
        status: t.status || null,
        transaction_amount: t.transaction_amount || null,
        credit_debit_indicator: t.credit_debit_indicator || null,
        booking_date: t.booking_date || null,
        value_date: t.value_date || null,
        transaction_date: t.transaction_date || null,
        creditor: t.creditor?.name ? { name: t.creditor.name } : null,
        debtor: t.debtor?.name ? { name: t.debtor.name } : null,
        remittance_information: t.remittance_information || [],
        bank_transaction_code: t.bank_transaction_code?.description ? { description: t.bank_transaction_code.description } : null,
        balance_after_transaction: t.balance_after_transaction || null,
        note: t.note || null,
      });
    }
    key = String(r.continuation_key || '');
    if (!key) break;
  }
  return transactions;
}

async function balancesOf(uid: string) {
  try { return ((await eb('GET', `/accounts/${encodeURIComponent(uid)}/balances`)).balances as unknown[]) || []; } catch (e) {
    if (e instanceof Fout && e.code === 'verlopen') throw e; // zonder saldo gaat het ook
    return [];
  }
}

const fromFor = (fetched: Record<string, string>, k: string, today: string) =>
  (fetched[k] ? addDays(fetched[k], -OVERLAP_DAYS) : addDays(today, -FIRST_DAYS));

// ───────────── Automatisch importeren (7u, 12u, 19u) ─────────────

const AUTO_GAP_MS = 45 * 60_000; // nooit twee keer binnen hetzelfde uur, ook niet als de taak dubbel loopt

// deno-lint-ignore no-explicit-any
type Admin = any; // de service-client van Supabase

// Eén gezin: alle gekoppelde rekeningen ophalen en wat nieuw is bewaren.
async function autoForHousehold(admin: Admin, link: Record<string, any>) {
  const hid = link.household_id as string;
  const today = Gedeeld.localDay(new Date());
  const fetched: Record<string, string> = { ...((link.fetched as Record<string, string>) || {}) };
  const books = (link.books as Record<string, string>) || {};
  const result = { at: new Date().toISOString(), n: 0, fout: '', code: '' };
  try {
    if (link.valid_until && Date.parse(link.valid_until) < Date.now()) throw new Fout('verlopen', 'De toestemming bij de bank is verlopen. Vernieuw ze even, dat duurt een minuutje.', 409);
    const { data: bals } = await admin.from('balances').select('book, as_of').eq('household_id', hid);
    for (const a of (link.accounts as Account[]) || []) {
      const k = a.iban || a.uid;
      const book = books[k] === 'zaak' ? 'zaak' : 'gezin';
      const transactions = await transactionsOf(a.uid, fromFor(fetched, k, today));
      // Geeft de bank bij elke verrichting het saldo erna, dan hebben we het saldo apart niet nodig
      // (zo blijven we ver onder de 4 keer per dag die een bank zonder jou erbij toelaat).
      const withSaldo = transactions.some((t) => t.balance_after_transaction);
      const balances = withSaldo ? [] : await balancesOf(a.uid);
      const first = Gedeeld.autoImport(transactions, [], { book });
      const win = Gedeeld.dupWindow(first.rows);
      let existing: unknown[] = [];
      if (win) {
        const { data, error } = await admin.from('entries').select('book, type, amount_cents, date, note')
          .eq('household_id', hid).eq('book', book).gte('date', win.from).lte('date', win.to).limit(20000);
        if (error) throw error;
        existing = data || [];
      }
      const { entries, closing } = Gedeeld.autoImport(transactions, existing, { book, balances });
      if (entries.length) {
        const { error } = await admin.from('entries').insert(entries.map((e: Record<string, unknown>) => ({ household_id: hid, ...e, created_by: null })));
        if (error) throw error;
        result.n += entries.length;
      }
      const current = (bals || []).find((b: Record<string, unknown>) => b.book === book);
      if (Gedeeld.newerBalance(closing, current)) {
        await admin.from('balances').upsert({ household_id: hid, book, as_of: closing.date, amount_cents: closing.amount_cents, updated_by: null, updated_at: new Date().toISOString() });
      }
      fetched[k] = today;
    }
  } catch (e) {
    result.code = e instanceof Fout ? e.code : 'fout';
    result.fout = e instanceof Fout ? e.message : 'Er ging iets mis bij het automatisch ophalen.';
    if (!(e instanceof Fout)) console.error('automatisch importeren', hid, e);
  }
  await admin.from('bank_links').update({ fetched, auto_last: result, updated_at: new Date().toISOString() }).eq('household_id', hid);
  return result;
}

async function autoAll(admin: Admin, force: boolean) {
  if (!force && !Gedeeld.isAutoHour(new Date())) return { skipped: 'niet het juiste uur' };
  const { data: links, error } = await admin.from('bank_links').select('*').not('session_id', 'is', null).eq('auto', true);
  if (error) throw error;
  const out: Record<string, unknown> = {};
  for (const link of links || []) {
    const last = Date.parse((link.auto_last as Record<string, string>)?.at || '') || 0;
    if (!force && Date.now() - last < AUTO_GAP_MS) continue;
    const r = await autoForHousehold(admin, link);
    out[link.household_id] = { n: r.n, fout: r.code || undefined };
  }
  return { ok: true, households: out };
}

// ───────────── De functie ─────────────

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Alleen POST.' }, 405);

  try {
    const url = env('SUPABASE_URL');

    // De geplande taak (pg_cron): geen aanmelding, wel de geheime sleutel uit de database.
    const autoKey = req.headers.get('x-auto-sleutel');
    if (autoKey) {
      const admin = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
      const { data: k } = await admin.from('bank_auto_sleutel').select('sleutel').eq('id', 1).maybeSingle();
      if (!k?.sleutel || k.sleutel !== autoKey) return json({ error: 'sleutel', reden: 'Verkeerde sleutel.' }, 401);
      psu = {}; // niemand aanwezig: de bank telt dit als een van de 4 keer per dag
      let b: Record<string, unknown> = {};
      try { b = await req.json(); } catch { /* leeg */ }
      return json(await autoAll(admin, b.force === true));
    }

    // Wie vraagt dit? Alleen de eigenaar van een gezin.
    const auth = req.headers.get('Authorization') || '';
    const user = createClient(url, env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } } });
    const { data: who } = await user.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
    if (!who?.user) throw new Fout('aanmelden', 'Meld je eerst aan.', 401);
    const admin = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
    const { data: mem } = await admin.from('household_members').select('household_id').eq('user_id', who.user.id).eq('role', 'eigenaar').limit(1);
    const hid = mem?.[0]?.household_id;
    if (!hid) throw new Fout('eigenaar', 'Alleen de eigenaar van het gezin kan de bank koppelen.', 403);

    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim();
    psu = {};
    if (ip) psu['Psu-Ip-Address'] = ip;
    if (req.headers.get('user-agent')) psu['Psu-User-Agent'] = req.headers.get('user-agent')!.slice(0, 300);

    let body: Record<string, unknown> = {};
    try { body = await req.json(); } catch { /* leeg */ }
    const action = String(body.action || 'status');

    const { data: link, error: linkErr } = await admin.from('bank_links').select('*').eq('household_id', hid).maybeSingle();
    if (linkErr) {
      if (/bank_links/.test(linkErr.message)) throw new Fout('database', 'De database mist nog de tabel bank_links. Voer schema.sql opnieuw uit in Supabase.', 503);
      throw linkErr;
    }
    const save = async (patch: Record<string, unknown>) => {
      const { error } = await admin.from('bank_links').upsert({ household_id: hid, ...patch, updated_at: new Date().toISOString() });
      if (error) throw error;
    };

    if (action === 'status') {
      const ready = Boolean(env('ENABLE_BANKING_APP_ID') && env('ENABLE_BANKING_PRIVATE_KEY'));
      return json({ ready, ...publicLink(link) });
    }

    // Automatisch importeren aan of uit zetten.
    if (action === 'auto-instellen') {
      if (!link?.session_id) throw new Fout('geen-koppeling', 'Je bank is nog niet gekoppeld.', 409);
      const { error } = await admin.from('bank_links').update({ auto: body.aan !== false, updated_at: new Date().toISOString() }).eq('household_id', hid);
      if (error) {
        if (/auto/.test(error.message)) throw new Fout('database', 'De database kent automatisch importeren nog niet. Voer schema.sql opnieuw uit in Supabase.', 503);
        throw error;
      }
      return json({ auto: body.aan !== false });
    }

    // Welke banken kan je kiezen? Alleen naam, land en logo.
    if (action === 'banks') {
      const country = countryOf(body.country);
      const list = await banksIn(country);
      return json({
        country,
        banks: list.map((a) => ({ name: String(a.name), country: String(a.country || country), logo: typeof a.logo === 'string' ? a.logo : '' })),
      });
    }

    if (action === 'start') {
      // De bank die gekozen werd in de app. Bij een vernieuwing: dezelfde bank als vorige keer.
      const bankName = String(body.bank || link?.bank || env('BANK_NAME', 'Crelan')).trim();
      const country = countryOf(body.country);
      const aspsps = await banksIn(country);
      const bank = aspsps.find((a) => String(a.name).toLowerCase() === bankName.toLowerCase())
        || aspsps.find((a) => String(a.name).toLowerCase().includes(bankName.toLowerCase()));
      if (!bank) throw new Fout('bank', `${bankName} staat (nog) niet in de lijst van banken. Kies een andere bank of laad een bestand op.`, 404);
      // Hoe lang mag de toestemming bij deze bank? Hoogstens 180 dagen.
      const maxSec = Number(bank.maximum_consent_validity) || MAX_DAYS * 86400;
      const validUntil = new Date(Date.now() + Math.min(maxSec, MAX_DAYS * 86400) * 1000 - 60_000).toISOString();
      const state = crypto.randomUUID();
      const res = await eb('POST', '/auth', {
        access: { valid_until: validUntil },
        aspsp: { name: bank.name, country: bank.country || country },
        state,
        redirect_url: REDIRECT(),
        psu_type: 'personal',
      });
      await save({ pending_state: state, pending_at: new Date().toISOString() });
      return json({ url: res.url, bank: bank.name });
    }

    if (action === 'finish') {
      const code = String(body.code || '');
      const state = String(body.state || '');
      if (!code) throw new Fout('bank', 'De bank gaf geen toestemming terug.', 400);
      if (!link?.pending_state || link.pending_state !== state) throw new Fout('bank', 'Deze koppeling hoort niet bij jouw aanvraag. Begin gewoon opnieuw met je bank koppelen.', 400);
      let s: Record<string, unknown>;
      try {
        s = await eb('POST', '/sessions', { code });
      } catch (e) {
        // In de gratis modus van Enable Banking moet de beheerder de rekening eerst toelaten.
        if (e instanceof Fout && e.code === 'bank' && e.http >= 400 && e.http < 500) throw new Fout('niet-toegelaten', NIET_TOEGELATEN, 400);
        throw e;
      }
      const accounts: Account[] = ((s.accounts as Array<Record<string, any>>) || []).map((a) => ({
        uid: String(a.uid),
        iban: String(a.account_id?.iban || ''),
        name: String(a.name || a.product || a.details || ''),
        currency: String(a.currency || 'EUR'),
      }));
      if (!accounts.length) throw new Fout('niet-toegelaten', NIET_TOEGELATEN, 400);
      // Een oude sessie mag weg.
      if (link?.session_id && link.session_id !== s.session_id) { try { await eb('DELETE', `/sessions/${link.session_id}`); } catch { /* niet erg */ } }
      const access = (s.access as Record<string, unknown>) || {};
      await save({
        session_id: s.session_id,
        bank: (s.aspsp as Record<string, unknown>)?.name || link?.bank || env('BANK_NAME', 'Crelan'),
        accounts,
        valid_until: access.valid_until || null,
        pending_state: null,
        pending_at: null,
        linked_by: who.user.id,
      });
      const { data: fresh } = await admin.from('bank_links').select('*').eq('household_id', hid).maybeSingle();
      return json(publicLink(fresh));
    }

    if (action === 'fetch') {
      if (!link?.session_id) throw new Fout('geen-koppeling', 'Je bank is nog niet gekoppeld.', 409);
      if (link.valid_until && Date.parse(link.valid_until) < Date.now()) throw new Fout('verlopen', 'De toestemming bij de bank is verlopen. Vernieuw ze even, dat duurt een minuutje.', 409);
      const all = (link.accounts as Account[]) || [];
      const pick = all.filter((a) => !body.account || a.uid === body.account);
      if (!pick.length) throw new Fout('bank', 'Die rekening is niet gekoppeld.', 400);
      const today = day(new Date());
      // Per rekening onthouden tot wanneer we al importeerden (op IBAN, dat blijft hetzelfde bij opnieuw koppelen).
      const fetched = (link.fetched as Record<string, string>) || {};
      const out = [];
      for (const a of pick) {
        const from = fromFor(fetched, a.iban || a.uid, today);
        const transactions = await transactionsOf(a.uid, from);
        const balances = await balancesOf(a.uid);
        out.push({ uid: a.uid, iban: a.iban, name: a.name, from, transactions, balances });
      }
      return json({ accounts: out, bank: link.bank, valid_until: link.valid_until });
    }

    // Na het importeren: onthouden tot waar we zijn, zodat we de volgende keer niet alles opnieuw ophalen.
    if (action === 'saved') {
      if (!link?.session_id) return json({ ok: true });
      const fetched: Record<string, string> = { ...((link.fetched as Record<string, string>) || {}) };
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date)) ? String(body.date) : day(new Date());
      // Ook onthouden welk boekje bij de rekening hoort: het automatisch importeren gebruikt dat.
      const books: Record<string, string> = { ...((link.books as Record<string, string>) || {}) };
      const book = body.book === 'zaak' || body.book === 'gezin' ? String(body.book) : '';
      for (const a of (link.accounts as Account[]) || []) {
        if (body.account && a.uid !== body.account) continue;
        fetched[a.iban || a.uid] = date;
        if (book) books[a.iban || a.uid] = book;
      }
      await save('books' in link ? { fetched, books } : { fetched });
      return json({ ok: true });
    }

    if (action === 'unlink') {
      if (link?.session_id) { try { await eb('DELETE', `/sessions/${link.session_id}`); } catch { /* bij de bank al weg */ } }
      await admin.from('bank_links').delete().eq('household_id', hid);
      return json({ linked: false });
    }

    throw new Fout('bank', 'Onbekende vraag.', 400);
  } catch (e) {
    if (e instanceof Fout) return json({ error: e.code, reden: e.message }, e.status);
    console.error('bank-koppeling:', e);
    return json({ error: 'fout', reden: 'Er ging iets mis bij het ophalen bij de bank.' }, 500);
  }
});
