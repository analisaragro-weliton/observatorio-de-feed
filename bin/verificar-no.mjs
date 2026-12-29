#!/usr/bin/env node
// Audita um nó de fora: refaz a corrente do log, confere cada hash, cada
// assinatura e cada regra. Sai com 1 se achar problema.
//   node bin/verificar-no.mjs <url> [--guardar cabeca.json] [--comparar-com cabeca.json]
// Guarde a cabeça hoje; compare amanhã: se o nó reescreveu o passado, aparece.
import { readFileSync, writeFileSync } from 'node:fs';
import { verificarNo } from '../src/verificar.mjs';

const [base, ...resto] = process.argv.slice(2);
if (!base) { console.error('uso: node bin/verificar-no.mjs <url> [--guardar arq] [--comparar-com arq]'); process.exit(2); }
const opc = (n) => { const i = resto.indexOf(n); return i >= 0 ? resto[i + 1] : null; };
const antiga = opc('--comparar-com') ? JSON.parse(readFileSync(opc('--comparar-com'), 'utf8')) : null;

const r = await verificarNo(base, { cabecaGuardada: antiga });
console.log(`nó ${r.no}: ${r.entradas} entradas, ${r.objetosConferidos} objetos conferidos`);
for (const p of r.problemas) console.log('  PROBLEMA:', p);
if (opc('--guardar')) { writeFileSync(opc('--guardar'), JSON.stringify(r.cabeca, null, 2)); console.log(`cabeça guardada em ${opc('--guardar')}`); }
process.exit(r.problemas.length ? 1 : 0);
