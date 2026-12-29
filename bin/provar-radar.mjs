#!/usr/bin/env node
// Prova histórica do Radar: volta K anos, dá o veredito com o que existia lá e olha o que
// aconteceu depois. Usa a mesma conta do site (src/radar-modelo.mjs) e, para comparar, a
// conta antiga, que olhava só o tamanho da cidade.
//   node bin/provar-radar.mjs <pasta do radar> [anos=3] [população mínima=20000]
// Limites: população e renda são as de hoje (não há renda por município de K anos atrás), e
// a série usa a atividade e o endereço atuais de cada empresa (src/radar-serie.mjs).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { RAMOS } from '../src/radar-ramos.mjs';
import { ANOS, lerSerie } from '../src/radar-serie.mjs';
import { montarQuadro, situacao } from '../src/radar-modelo.mjs';

const [pasta, anos = '3', min = '20000'] = process.argv.slice(2), K = +anos, MIN = +min;
if (!pasta || !(K >= 1 && K <= ANOS)) { console.error(`uso: node bin/provar-radar.mjs <pasta do radar> [anos de 1 a ${ANOS}] [população mínima]`); process.exit(1); }
const ler = (p) => JSON.parse(readFileSync(join(pasta, p), 'utf8'));
const pop = ler('cache/ibge-populacao.json').municipios, renda = ler('cache/ibge-renda.json').municipios;
const cidades = [];
let mes = null;
for (const f of readdirSync(join(pasta, 'cnpj', 'serie'))) {
  const b = ler(`cnpj/serie/${f}`);
  mes = b.mes;
  for (const [cod, m] of Object.entries(b.municipios)) if (pop[cod] && renda[cod]) cidades.push({ cod, p: pop[cod], r: renda[cod], ramos: m.ramos });
}
const grandes = cidades.filter((c) => c.p >= MIN).sort((a, b) => a.r - b.r), quarto = grandes.length >> 2;
const pobres = new Set(grandes.slice(0, quarto).map((c) => c.cod)), ricas = new Set(grandes.slice(-quarto).map((c) => c.cod));

// A conta antiga: densidade no quarto mais baixo das cidades de metade ao dobro do porte.
function soPorte(lista, i) {
  const c = lista[i], d = c.n / c.p;
  let n = 0, abaixo = 0;
  for (let k = i - 1; k >= 0 && lista[k].p >= c.p / 2; k--) { n++; if (lista[k].n / lista[k].p < d) abaixo++; }
  for (let k = i + 1; k < lista.length && lista[k].p <= c.p * 2; k++) { n++; if (lista[k].n / lista[k].p < d) abaixo++; }
  return n < 15 ? null : abaixo / n < 0.25 ? 'pouca_oferta' : abaixo / n > 0.75 ? 'muita_oferta' : 'na_media';
}

const GRUPOS = ['pouca_oferta', 'na_media', 'muita_oferta'], CONTAS = ['so porte', 'porte e renda', 'porte e renda, no estado'];
const zero = () => ({ casos: 0, n: 0, e: 0, fim: 0, abertos: 0, saidas: 0 });
const total = Object.fromEntries(CONTAS.map((k) => [k, Object.fromEntries(GRUPOS.map((g) => [g, zero()]))]));
const vies = Object.fromEntries(CONTAS.map((k) => [k, { pobre: 0, rica: 0 }]));
const vence = Object.fromEntries(CONTAS.map((k) => [k, 0]));
const linhas = [];
let pares = 0;
RAMOS.forEach((ramo, ir) => {
  const dados = cidades.map((c) => {
    const s = lerSerie(c.ramos[ir]), soma = (l) => l.slice(0, K).reduce((a, b) => a + b, 0);
    return { cod: c.cod, p: c.p, r: c.r, n: s.estoque[K], fim: s.estoque[0], abertos: soma(s.abertos), saidas: soma(s.saidas) };
  });
  const q = montarQuadro(dados);
  if (!q.modelo) return;
  pares++;
  const doRamo = Object.fromEntries(CONTAS.map((k) => [k, Object.fromEntries(GRUPOS.map((g) => [g, zero()]))]));
  q.lista.forEach((c, i) => {
    if (c.p < MIN) return;
    const v = { 'so porte': soPorte(q.lista, i), 'porte e renda': situacao(q, c.cod, 'brasil').veredito, 'porte e renda, no estado': situacao(q, c.cod, 'estado').veredito };
    for (const k of CONTAS) {
      if (!v[k]) continue;
      for (const alvo of [total[k][v[k]], doRamo[k][v[k]]]) { alvo.casos++; for (const x of ['n', 'e', 'fim', 'abertos', 'saidas']) alvo[x] += c[x]; }
      if (v[k] === 'pouca_oferta') { if (pobres.has(c.cod)) vies[k].pobre++; else if (ricas.has(c.cod)) vies[k].rica++; }
    }
  });
  const linha = { ramo: ramo.id };
  for (const k of CONTAS) linha[k] = GRUPOS.map((g) => { const t = doRamo[k][g]; return t.n ? `${(100 * (t.fim / t.n - 1)).toFixed(0)}%` : '-'; }).join(' / ');
  for (const k of CONTAS) { const c = (g) => doRamo[k][g].fim / doRamo[k][g].n; if (c('pouca_oferta') > c('na_media')) vence[k]++; }
  linhas.push(linha);
});

const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)}%` : '-');
console.log(`base ${mes}; ${grandes.length} cidades com ${MIN} habitantes ou mais; veredito de ${K} ano(s) atrás e o que veio depois\n`);
for (const k of CONTAS) {
  console.log(`Conta "${k}": chamou de pouca oferta em ${pct(vies[k].pobre, quarto * pares)} dos casos nas cidades mais pobres e ${pct(vies[k].rica, quarto * pares)} nas mais ricas`);
  console.table(Object.fromEntries(GRUPOS.map((g) => { const t = total[k][g]; return [g, { casos: t.casos, 'cresceu': pct(t.fim - t.n, t.n), 'abriram, sobre o esperado': pct(t.abertos, t.e), 'saldo sobre o esperado': pct(t.fim - t.n, t.e), 'saíram, sobre o que havia': pct(t.saidas, t.n) }]; })));
}
for (const k of CONTAS) console.log(`"${k}": a pouca oferta cresceu mais que a média em ${vence[k]} de ${pares} ramos`);
console.log('\nCrescimento por ramo: pouca oferta / na média / muita oferta');
console.table(linhas);
