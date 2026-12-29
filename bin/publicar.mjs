#!/usr/bin/env node
// Assina (se for nota ou avaliação) e envia um objeto a um nó.
//   node bin/publicar.mjs <nó> nota.json --chave minha-chave.json
//   node bin/publicar.mjs <nó> doacao-observatorio-2026-12-08.json   (envia cada lote)
// O arquivo de nota/avaliação traz os campos sem autor, criado e assinatura:
// esses são preenchidos aqui.
import { readFileSync } from 'node:fs';
import { assinar } from '../src/assinatura.mjs';

const [no, arq, ...resto] = process.argv.slice(2);
if (!no || !arq) { console.error('uso: node bin/publicar.mjs <url-do-nó> <arquivo.json> [--chave chave.json]'); process.exit(2); }
const iChave = resto.indexOf('--chave');
const chave = iChave >= 0 ? JSON.parse(readFileSync(resto[iChave + 1], 'utf8')) : null;
const dado = JSON.parse(readFileSync(arq, 'utf8'));

let objetos;
if (dado.formato === 'doacao-observatorio') objetos = dado.lotes.map((lote) => ({ tipo: 'lote', lote }));
else if (dado.versao_esquema) objetos = [{ tipo: 'lote', lote: dado }];
else if (dado.tipo === 'nota' || dado.tipo === 'avaliacao') {
  if (!chave) { console.error('nota e avaliação precisam de --chave'); process.exit(2); }
  const { assinatura, autor, criado, ...corpo } = dado;
  objetos = [assinar({ ...corpo, autor: chave.publica, criado: new Date().toISOString() }, chave)];
} else { console.error('arquivo não é doação, lote, nota nem avaliação'); process.exit(2); }

let falhas = 0;
for (const o of objetos) {
  const r = await fetch(new URL('/v1/objetos', no), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o) });
  const j = await r.json();
  if (r.ok) console.log(`${r.status === 201 ? 'novo' : 'já existia'} ${j.hash}`);
  else { falhas++; console.log(`RECUSADO (${r.status}):`, j.erros || j.erro); }
}
process.exit(falhas ? 1 : 0);
