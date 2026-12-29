#!/usr/bin/env node
// Portão: sai com 1 quando o lote não serve. Uso: node bin/validar.mjs <lote.json> [...]
import { readFileSync } from 'node:fs';
import { validarLote } from '../src/validar.mjs';

const arquivos = process.argv.slice(2);
if (!arquivos.length) {
  console.error('uso: node bin/validar.mjs <lote.json> [...]');
  process.exit(2);
}

let falhou = false;
for (const arq of arquivos) {
  let lote;
  try {
    lote = JSON.parse(readFileSync(arq, 'utf8'));
  } catch (e) {
    console.log(`RECUSADO ${arq}\n  - não é JSON legível: ${e.message}`);
    falhou = true;
    continue;
  }
  const erros = validarLote(lote);
  if (erros.length) {
    falhou = true;
    console.log(`RECUSADO ${arq}`);
    for (const e of erros) console.log(`  - ${e}`);
  } else {
    console.log(`ok ${arq} (${lote.itens.length} itens)`);
  }
}
process.exit(falhou ? 1 : 0);
