// RADAR — quanto de cada negócio se espera numa cidade.
// Regressão binomial negativa (contagem com dispersão) sobre todos os municípios do
// Brasil: população e renda por pessoa, as duas com curva. O "esperado" é o que cidades
// daquele tamanho E daquela renda costumam ter; a falta é a distância até ele.
// Por que não comparar só o porte: cidade pobre tem menos dentista porque a renda não
// paga, e a comparação por porte chamava isso de oportunidade.
// Este arquivo roda igual no servidor e na prova histórica (bin/provar-radar.mjs).

function resolver(A, b) {
  const n = b.length, M = A.map((l, i) => [...l, b[i]]);
  for (let i = 0; i < n; i++) {
    let k = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[k][i])) k = j;
    [M[i], M[k]] = [M[k], M[i]];
    if (Math.abs(M[i][i]) < 1e-12) return null;
    for (let j = 0; j < n; j++) if (j !== i) {
      const f = M[j][i] / M[i][i];
      if (f) for (let c = i; c <= n; c++) M[j][c] -= f * M[i][c];
    }
  }
  return M.map((l, i) => l[n] / l[i]);
}

const variaveis = (p, r) => { const a = Math.log(p / 3e4), b = Math.log(r / 1000); return [1, a, a * a, b, b * b]; };
const valor = (coef, x) => Math.exp(Math.max(-20, Math.min(20, x.reduce((s, v, i) => s + v * coef[i], 0))));

// Dispersão pela qual o erro típico das cidades bate com o previsto (Pearson = n), cada
// cidade pesando igual; pela soma dos quadrados, só as capitais mandariam na conta.
function dispersao(mu, y) {
  let lo = 1e-3, hi = 5;
  for (let k = 0; k < 30; k++) {
    const d = Math.sqrt(lo * hi);
    let q = 0;
    for (let i = 0; i < mu.length; i++) q += Math.min(30, (y[i] - mu[i]) ** 2 / (mu[i] + d * mu[i] * mu[i])); // teto: cidade turística minúscula não pode ditar a conta
    if (q > mu.length) lo = d; else hi = d;
  }
  return Math.sqrt(lo * hi);
}

// cidades: [{ p: população, r: renda por pessoa, n: estabelecimentos }]
export function ajustar(cidades) {
  const X = cidades.map((c) => variaveis(c.p, c.r)), y = cidades.map((c) => c.n), k = 5;
  if (cidades.length < 30) return null;
  const media = y.reduce((s, v) => s + v, 0) / y.length;
  if (!media) return null;
  let coef = [Math.log(media), 0, 0, 0, 0], disp = 0.2;
  for (let volta = 0; volta < 60; volta++) {
    const A = Array.from({ length: k }, () => new Array(k).fill(0)), g = new Array(k).fill(0);
    for (let i = 0; i < X.length; i++) {
      const x = X[i], mu = Math.max(1e-6, valor(coef, x)), w = mu / (1 + disp * mu), z = Math.log(mu) + (y[i] - mu) / mu;
      for (let a = 0; a < k; a++) { g[a] += w * x[a] * z; for (let b = 0; b < k; b++) A[a][b] += w * x[a] * x[b]; }
    }
    for (let a = 0; a < k; a++) A[a][a] += 1e-6;
    const novo = resolver(A, g);
    if (!novo || novo.some((v) => !Number.isFinite(v))) return null;
    const passo = Math.max(...novo.map((v, i) => Math.abs(v - coef[i])));
    coef = novo;
    if (volta > 3) disp = dispersao(X.map((x) => Math.max(1e-6, valor(coef, x))), y);
    if (passo < 1e-6 && volta > 6) break;
  }
  return { coef, disp, cidades: cidades.length };
}

export const esperado = (modelo, p, r) => valor(modelo.coef, variaveis(p, r));

// Falta relativa, já descontado o acaso: em cidade pequena, ter 1 onde se esperam 2 não
// quer dizer nada, e o encolhimento (tamanho 1/dispersão) puxa o número para "na média".
// 0 = no esperado; 0,3 = 30% abaixo; negativo = acima.
export function faltaRelativa(modelo, p, r, n) {
  const e = esperado(modelo, p, r), forma = 1 / modelo.disp;
  return 1 - (n + forma) / (e + forma);
}

// Quantil de uma lista já ordenada.
function quantil(o, q) {
  if (!o.length) return null;
  const i = (o.length - 1) * q, b = Math.floor(i);
  return o[b] + (o[Math.min(b + 1, o.length - 1)] - o[b]) * (i - b);
}
export const mediana = (l) => quantil(Float64Array.from(l).sort(), 0.5);
const desde = (o, v) => { let lo = 0, hi = o.length; while (lo < hi) { const m = (lo + hi) >> 1; if (o[m] < v) lo = m + 1; else hi = m; } return lo; };

// ---------- da conta ao veredito ----------
// cidades: [{ cod, p, r, n }] de todos os municípios. Ajusta e guarda o esperado de cada um.
export function montarQuadro(cidades) {
  const lista = [...cidades].sort((a, b) => a.p - b.p);
  const modelo = ajustar(lista);
  for (const c of lista) { c.e = modelo ? esperado(modelo, c.p, c.r) : null; c.razao = modelo ? 1 - faltaRelativa(modelo, c.p, c.r, c.n) : null; }
  return { modelo, forma: modelo ? 1 / modelo.disp : 0, lista, pops: Float64Array.from(lista, (c) => c.p), por: new Map(lista.map((c) => [c.cod, c])) };
}

// Metade ao dobro da população; se não der 15 cidades, de um quarto ao quádruplo.
// Devolve as razões em ordem: a conta de uma UF inteira passa por aqui centenas de vezes.
function paresDe({ lista, pops }, c, codUf) {
  let pares = [], fator = 2;
  for (fator of [2, 4]) {
    pares = [];
    for (let i = desde(pops, c.p / fator); i < lista.length && pops[i] <= c.p * fator; i++) {
      if (lista[i] !== c && (!codUf || lista[i].cod.startsWith(codUf))) pares.push(lista[i].razao);
    }
    if (pares.length >= 15) break;
  }
  return { pares: Float64Array.from(pares).sort(), fator };
}

// Situação de uma cidade num ramo. "Pouca oferta" pede as duas coisas: estar no quarto
// mais baixo das parecidas E a falta ser maior do que o acaso explica numa contagem.
export function situacao(q, id, escopo) {
  const c = q.por.get(id);
  if (!c || !q.modelo) return null;
  let { pares, fator } = paresDe(q, c, escopo === 'estado' ? id.slice(0, 2) : null);
  // Capital de estado pequeno, ou o DF: sem 15 parecidas no estado, vale o Brasil todo.
  if (escopo === 'estado' && pares.length < 15) { escopo = 'brasil'; ({ pares, fator } = paresDe(q, c, null)); }
  const qtd = (razao) => (razao == null ? null : Math.max(0, razao * (c.e + q.forma) - q.forma)); // razão → estabelecimentos
  const tipico = qtd(quantil(pares, 0.5)), porDezMil = (n) => (n == null ? null : (n / c.p) * 1e4);
  const percentil = pares.length ? desde(pares, c.razao) / pares.length : null;
  const dif = tipico == null ? null : tipico - c.n, acaso = tipico == null ? 0 : 1.28 * Math.sqrt(Math.max(1, tipico));
  const veredito = pares.length < 15 ? null : percentil < 0.25 && dif > acaso ? 'pouca_oferta' : percentil > 0.75 && -dif > acaso ? 'muita_oferta' : 'na_media';
  return {
    escopo, cidades: pares.length, fator, percentil, veredito, porDezMil: porDezMil(c.n), tipico,
    faltam: dif == null ? null : Math.round(dif), mediana: porDezMil(tipico),
    p25: porDezMil(qtd(quantil(pares, 0.25))), p75: porDezMil(qtd(quantil(pares, 0.75))),
  };
}
