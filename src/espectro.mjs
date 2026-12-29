// Espectro de respaldo de uma nota, em vez de selo verdadeiro/falso.
//
// Contra a captura (ESTATUTO, 3.2): contas que votam SEMPRE igual são tratadas
// como um bloco. Um bloco de n contas pesa √n, não n — dez contas coordenadas
// valem ~3,2 votos. Não se pune ninguém nem se apaga voto: o voto aparece, com o
// peso explicado.
//
// Regras:
//  - vale a avaliação mais recente de cada autor para cada nota;
//  - o autor da nota não avalia a própria nota;
//  - duas contas formam bloco quando avaliaram juntas pelo menos MIN_COMUNS
//    notas e nunca discordaram. Bloco é transitivo (A~B e B~C ⇒ A, B e C).

import { NIVEIS } from './objetos.mjs';

export const MIN_COMUNS = 3;

// avaliacoes: lista de objetos avaliacao (todas da rede, para achar os blocos).
export function votosVigentes(avaliacoes) {
  const v = new Map(); // `${autor}|${nota}` → avaliação mais recente
  for (const a of avaliacoes) {
    const k = `${a.autor}|${a.nota}`;
    const atual = v.get(k);
    if (!atual || a.criado > atual.criado) v.set(k, a);
  }
  return [...v.values()];
}

export function blocos(vigentes) {
  const porAutor = new Map();
  for (const a of vigentes) {
    if (!porAutor.has(a.autor)) porAutor.set(a.autor, new Map());
    porAutor.get(a.autor).set(a.nota, a.nivel);
  }
  const autores = [...porAutor.keys()];
  const pai = new Map(autores.map((x) => [x, x]));
  const raiz = (x) => { while (pai.get(x) !== x) { pai.set(x, pai.get(pai.get(x))); x = pai.get(x); } return x; };

  for (let i = 0; i < autores.length; i++) {
    for (let j = i + 1; j < autores.length; j++) {
      const A = porAutor.get(autores[i]), B = porAutor.get(autores[j]);
      let comuns = 0, discorda = false;
      for (const [nota, nivel] of A) {
        if (!B.has(nota)) continue;
        comuns++;
        if (B.get(nota) !== nivel) { discorda = true; break; }
      }
      if (!discorda && comuns >= MIN_COMUNS) pai.set(raiz(autores[i]), raiz(autores[j]));
    }
  }
  const tamanho = new Map();
  for (const a of autores) tamanho.set(raiz(a), (tamanho.get(raiz(a)) || 0) + 1);
  // peso de cada conta = √n / n
  return new Map(autores.map((a) => { const n = tamanho.get(raiz(a)); return [a, { peso: Math.sqrt(n) / n, bloco: n }]; }));
}

export function espectro(nota, hashNota, avaliacoesDaRede) {
  const vigentes = votosVigentes(avaliacoesDaRede);
  const pesos = blocos(vigentes);
  const desta = vigentes.filter((a) => a.nota === hashNota && a.autor !== nota.autor);

  const peso = Object.fromEntries(NIVEIS.map((n) => [n, 0]));
  const contas = Object.fromEntries(NIVEIS.map((n) => [n, 0]));
  let emBloco = 0;
  for (const a of desta) {
    const p = pesos.get(a.autor);
    peso[a.nivel] += p.peso;
    contas[a.nivel]++;
    if (p.bloco > 1) emBloco++;
  }
  const total = NIVEIS.reduce((s, n) => s + peso[n], 0);
  return {
    avaliacoes: desta.length,
    contasEmBloco: emBloco,
    contas,
    parcela: Object.fromEntries(NIVEIS.map((n) => [n, total ? peso[n] / total : null])),
    // O dissenso fica à vista, com a evidência de quem contesta.
    contestacoes: desta.filter((a) => a.nivel === 'contesta').map((a) => ({ autor: a.autor, justificativa: a.justificativa, evidencias: a.evidencias, criado: a.criado })),
  };
}
