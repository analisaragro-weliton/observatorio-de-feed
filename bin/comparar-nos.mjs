#!/usr/bin/env node
// Mostra o que falta em cada nó em relação à rede, e por quê (se ele recusou).
//   node bin/comparar-nos.mjs <url1> <url2> [url3 ...]
import { compararNos } from '../src/verificar.mjs';

const bases = process.argv.slice(2);
if (bases.length < 2) { console.error('uso: node bin/comparar-nos.mjs <url1> <url2> [...]'); process.exit(2); }
const r = await compararNos(bases);
console.log(`objetos na rede: ${r.totalNaRede}`);
for (const n of r.nos) {
  if (n.erro) { console.log(`${n.base}: FORA DO AR (${n.erro})`); continue; }
  console.log(`${n.base}: tem ${n.tem}, faltam ${n.faltam.length}`);
  for (const f of n.faltam.slice(0, 20)) console.log(`  ${f.hash.slice(0, 12)}… ${f.recusadoPorque ? 'recusado: ' + f.recusadoPorque[0] : 'não recebido ainda'}`);
}
