// Hash do código que faz a conta do relatório (Node). O navegador calcula o
// mesmo em publico/observatorio.js, baixando os dois arquivos de /js/.
import { readFileSync } from 'node:fs';
import { sha256 } from './canonico.mjs';
import { normalizarFonte, VERSAO_METODOLOGIA, calcularResultados, diferencas } from './relatorio.mjs';

export const ARQUIVOS_METODOLOGIA = ['analise.mjs', 'relatorio.mjs'];

export function textoDaMetodologia(lerArquivo) {
  return ARQUIVOS_METODOLOGIA.map((f) => normalizarFonte(lerArquivo(f))).join('\n---\n');
}

export function metodologiaLocal() {
  const ler = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  return { versao: VERSAO_METODOLOGIA, codigo: sha256(textoDaMetodologia(ler)) };
}

// Refaz a conta de um relatório. ler(hash) → objeto guardado (envelope).
export function conferirRelatorio(rel, ler) {
  const minha = metodologiaLocal();
  const lotes = [];
  const faltando = [];
  for (const h of rel.lotes) {
    const o = ler(h);
    if (!o || o.tipo !== 'lote') faltando.push(h); else lotes.push({ hash: h, lote: o.lote });
  }
  if (faltando.length) return { confere: null, metodologiaIgual: rel.metodologia.codigo === minha.codigo, faltando, diferencas: [] };
  const difs = diferencas(rel.resultados, calcularResultados(lotes));
  return { confere: difs.length === 0, metodologiaIgual: rel.metodologia.codigo === minha.codigo, faltando, diferencas: difs.slice(0, 20) };
}
