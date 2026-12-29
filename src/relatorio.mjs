// Relatório de auditoria: os números saem SEMPRE desta função, sobre os lotes
// listados no próprio relatório. Quem tiver os lotes e este arquivo refaz a
// conta e chega ao mesmo resultado. Roda igual no Node e no navegador.

import { compararPares, anunciosPorFaixa } from './analise.mjs';

export const VERSAO_METODOLOGIA = '0.5.0';
export const TOLERANCIA = 1e-9; // potência e raiz podem diferir no último dígito entre motores

// lotes: objetos lote (o conteúdo, não o envelope). A ordem de entrada não
// importa: ordena pelo hash para o desempate de compararPares ser o mesmo.
export function calcularResultados(lotesComHash) {
  const ordenados = [...lotesComHash].sort((a, b) => (a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0)).map((x) => x.lote);
  return {
    lotes: ordenados.length,
    pares: compararPares(ordenados),
    anunciosPorFaixa: anunciosPorFaixa(ordenados).map((f) => ({ ...f, ate: f.ate === Infinity ? null : f.ate })),
  };
}

// Compara dois resultados, número a número, com tolerância. Devolve os caminhos
// que diferem (vazio = confere).
export function diferencas(a, b, caminho = '$', saida = []) {
  if (typeof a === 'number' && typeof b === 'number') {
    if (Math.abs(a - b) > TOLERANCIA) saida.push(`${caminho}: ${a} ≠ ${b}`);
  } else if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) saida.push(`${caminho}: ${a.length} itens ≠ ${b.length}`);
    else a.forEach((x, i) => diferencas(x, b[i], `${caminho}[${i}]`, saida));
  } else if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ks = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of ks) diferencas(a[k], b[k], `${caminho}.${k}`, saida);
  } else if (a !== b) {
    saida.push(`${caminho}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
  }
  return saida;
}

// Texto da metodologia normalizado: o mesmo arquivo dá o mesmo hash no Windows
// (CRLF) e no Linux (LF).
export const normalizarFonte = (texto) => texto.replace(/\r\n/g, '\n').replace(/^\/\/ GERADO[^\n]*\n/, '');
