#!/usr/bin/env node
// Copia o código compartilhado de src/ para extensao/lib/ e gera lib/esquema.mjs
// do JSON. A extensão não alcança ../src, e uma cópia à mão apodrece.
// Rodar antes de carregar a extensão: node bin/montar-extensao.mjs
// O teste testes/extensao.test.mjs reprova quando lib/ está desatualizada.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const raiz = new URL('../', import.meta.url);
const lib = new URL('extensao/lib/', raiz);
mkdirSync(lib, { recursive: true });

export const COPIADOS = ['codigos.mjs', 'validar-nucleo.mjs', 'lote.mjs', 'analise.mjs', 'espelho.mjs', 'convite.mjs'];
const AVISO = '// GERADO por bin/montar-extensao.mjs a partir de src/. Não edite aqui.\n';

export function conteudoEsperado() {
  const saida = {};
  for (const f of COPIADOS) saida[f] = AVISO + readFileSync(new URL(`src/${f}`, raiz), 'utf8');
  const esquema = readFileSync(new URL('esquema/observacao.schema.json', raiz), 'utf8');
  saida['esquema.mjs'] = AVISO.replace('src/', 'esquema/observacao.schema.json') +
    `export const ESQUEMA = ${esquema.trim()};\n`;
  return saida;
}

if (import.meta.url === new URL(process.argv[1], 'file://').href || process.argv[1]?.endsWith('montar-extensao.mjs')) {
  for (const [nome, texto] of Object.entries(conteudoEsperado())) writeFileSync(new URL(nome, lib), texto);
  console.log(`extensao/lib: ${Object.keys(conteudoEsperado()).length} arquivos`);
}
