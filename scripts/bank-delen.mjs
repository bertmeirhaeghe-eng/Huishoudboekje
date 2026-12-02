// Plakt de importregels van de app (src/lib/bankauto.js en wat die nodig heeft) in de Supabase-functie
// bank-koppeling, tussen de twee lijnen "GEDEELD MET DE APP". Zo blijft de functie één bestand dat je
// in Supabase kan plakken, en gebruikt het automatisch importeren dezelfde regels als het importscherm.
//   npm run bank-delen          bijwerken
//   (de test tests/bankauto.test.js faalt als dit vergeten werd)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
export const FUNCTION_FILE = `${root}supabase/functions/bank-koppeling/index.ts`;
const BEGIN = '// ───── BEGIN GEDEELD MET DE APP (niet hier aanpassen: src/lib/bankauto.js en npm run bank-delen) ─────';
const END = '// ───── EINDE GEDEELD MET DE APP ─────';

export async function sharedBlock() {
  const out = await build({
    entryPoints: [`${root}src/lib/bankauto.js`],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'Gedeeld',
    platform: 'neutral',
    target: 'es2022',
    legalComments: 'none',
    // Op één lijn, met "@ts-ignore" erboven: zo controleert TypeScript de gegenereerde JavaScript niet.
    minifyWhitespace: true,
    logLevel: 'silent',
  });
  const code = out.outputFiles[0].text.replace(/^"use strict";/, '').trim();
  if (code.includes('\n')) throw new Error('Het gedeelde stuk moet op één lijn staan.');
  return `${BEGIN}\n// @ts-ignore: gegenereerde JavaScript\n${code}\n${END}`;
}

export function withBlock(source, block) {
  const a = source.indexOf(BEGIN);
  const b = source.indexOf(END);
  if (a < 0 || b < a) throw new Error('De lijnen GEDEELD MET DE APP staan niet in de functie.');
  return source.slice(0, a) + block + source.slice(b + END.length);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const src = readFileSync(FUNCTION_FILE, 'utf8');
  const next = withBlock(src, await sharedBlock());
  if (next !== src) { writeFileSync(FUNCTION_FILE, next); console.log('bank-koppeling bijgewerkt.'); }
  else console.log('bank-koppeling was al bij.');
}
