// GERADO por bin/montar-extensao.mjs a partir de src/. Não edite aqui.
// Contas do painel. Só recebem lotes já anonimizados.

// Rank-biased overlap (Webber, Moffat e Zobel, 2010), versão extrapolada.
// Compara duas listas ordenadas dando mais peso ao topo: com p = 0,9 as 10
// primeiras posições valem ~86% do resultado. 1 = mesma ordem; 0 = nada em comum.
// Listas de tamanhos diferentes são cortadas no menor: não se compara o que só
// um dos perfis chegou a rolar.
export function rbo(a, b, p = 0.9) {
  const k = Math.min(a.length, b.length);
  if (k === 0) return null;
  const sa = new Set(), sb = new Set();
  let comuns = 0, soma = 0;
  for (let d = 1; d <= k; d++) {
    const x = a[d - 1], y = b[d - 1];
    if (x === y) comuns++;
    else {
      if (sb.has(x)) comuns++;
      if (sa.has(y)) comuns++;
    }
    sa.add(x); sb.add(y);
    soma += (comuns / d) * p ** d;
  }
  return (comuns / k) * p ** k + ((1 - p) / p) * soma;
}

// Quantos dos N primeiros os dois têm em comum, sem olhar ordem.
export function jaccardTopo(a, b, n = 10) {
  const A = new Set(a.slice(0, n)), B = new Set(b.slice(0, n));
  if (!A.size && !B.size) return null;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

const media = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

// Só o que o sistema recomendou, na ordem. O anúncio sai da comparação: ele vem de
// leilão e, no meio da lista, empurraria todo o resto e pareceria personalização.
const organicos = (l) => l.itens.filter((i) => !i.patrocinado);
const conteudos = (l) => organicos(l).map((i) => i.conteudo);
const maisLongo = (a, b) => (!a || b.itens.length > a.itens.length ? b : a);

// Faixa de confiança: refaz a média tirando um perfil de cada vez (jackknife) e
// mede quanto ela balança. Sem sorteio, então todo mundo chega à mesma faixa.
// m é a matriz de semelhança entre os perfis. Precisa de 3 perfis.
export function faixaDaMedia(m) {
  const n = m.length;
  if (n < 3) return null;
  const mediaSem = (fora) => {
    const xs = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (i !== fora && j !== fora && m[i][j] != null) xs.push(m[i][j]);
    return media(xs);
  };
  const centro = mediaSem(-1), sem = m.map((_, k) => mediaSem(k)).filter((x) => x != null);
  if (centro == null || sem.length < 3) return null;
  const mm = media(sem);
  const erro = Math.sqrt(((sem.length - 1) / sem.length) * sem.reduce((s, x) => s + (x - mm) ** 2, 0));
  return { de: Math.max(0, centro - 2 * erro), ate: Math.min(1, centro + 2 * erro) };
}

// Autores que somem: quem aparece para pelo menos metade dos perfis e falta para
// algum. Shorts não mostram o canal na lista e ficam fora: seriam vídeos, não autores. Só olha a profundidade que TODOS rolaram; além dela, faltar não quer dizer nada.
export function autoresQueSomem(lotes) {
  const listas = lotes.map((l) => organicos(l).map((i) => (i.sem_autor ? null : i.autor)));
  const fundo = Math.min(...listas.map((l) => l.length));
  if (listas.length < 3 || !fundo) return { profundidade: fundo || 0, frequentes: 0, somem: [] };
  const vistos = new Map();
  for (const l of listas) for (const a of new Set(l.slice(0, fundo))) if (a) vistos.set(a, (vistos.get(a) || 0) + 1);
  const freq = [...vistos].filter(([, n]) => n * 2 >= listas.length && n >= 2);
  const somem = freq.filter(([, n]) => n < listas.length)
    .map(([autor, viram]) => ({ autor, viram, naoViram: listas.length - viram }))
    .sort((a, b) => b.viram - a.viram || (a.autor < b.autor ? -1 : 1));
  return { profundidade: fundo, frequentes: freq.length, somem: somem.slice(0, 20) };
}

// Pares de auditoria: perfis diferentes, mesmo tópico, mesma rodada.
// Um contribuidor conta uma vez por rodada (o lote mais longo dele). As outras
// sessões dele servem de CONTROLE: quanto a lista muda quando a mesma pessoa
// repete a mesma busca. Essa variação não é personalização, e sai da conta.
export function compararPares(lotes) {
  const rodadas = new Map();
  for (const l of lotes) {
    const cod = l.contexto?.par_auditoria;
    if (!cod) continue;
    if (!rodadas.has(cod)) rodadas.set(cod, new Map());
    const porPessoa = rodadas.get(cod);
    if (!porPessoa.has(l.contribuidor)) porPessoa.set(l.contribuidor, []);
    porPessoa.get(l.contribuidor).push(l);
  }

  const saida = [];
  for (const [codigo, porPessoa] of rodadas) {
    const ls = [...porPessoa.values()].map((s) => s.reduce(maisLongo, null));
    const listas = ls.map(conteudos);
    const m = listas.map((a) => listas.map((b) => (a === b ? null : rbo(a, b))));
    const rbos = [], jacs = [], repetidas = [];
    for (let i = 0; i < listas.length; i++) {
      for (let j = i + 1; j < listas.length; j++) {
        if (m[i][j] != null) rbos.push(m[i][j]);
        const q = jaccardTopo(listas[i], listas[j]);
        if (q != null) jacs.push(q);
      }
    }
    for (const s of porPessoa.values()) {
      const da = [];
      for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) {
        const r = rbo(conteudos(s[i]), conteudos(s[j]));
        if (r != null) da.push(r);
      }
      if (da.length) repetidas.push(media(da)); // cada pessoa pesa igual, repita 2 ou 5 vezes
    }
    const emTodos = listas.reduce((acc, l) => acc.filter((x) => l.includes(x)), [...new Set(listas[0])]).length;
    const r = media(rbos), controle = media(repetidas);
    saida.push({
      codigo,
      topico: ls[0].contexto.topico,
      plataforma: ls[0].plataforma,
      perfis: ls.length,
      semelhanca: r, // RBO médio entre os pares de perfis
      faixa: faixaDaMedia(m),
      controle: { pessoas: repetidas.length, semelhanca: controle },
      // Com controle: o que a troca de pessoa muda ALÉM do que já muda sozinho.
      personalizacao: r == null || controle == null ? null : Math.max(0, controle - r),
      comunsTopo10: media(jacs),
      emTodos,
      autores: autoresQueSomem(ls),
      anunciosPorPerfil: ls.map((l) => participacaoAnuncios(l.itens)),
    });
  }
  return saida.sort((a, b) => b.perfis - a.perfis);
}

export function participacaoAnuncios(itens) {
  if (!itens.length) return null;
  return itens.filter((i) => i.patrocinado).length / itens.length;
}

// Onde os anúncios caem: parcela patrocinada por faixa de posição.
export const FAIXAS = [[1, 5], [6, 10], [11, 20], [21, 50], [51, Infinity]];
export function anunciosPorFaixa(lotes) {
  return FAIXAS.map(([de, ate]) => {
    let total = 0, pat = 0;
    for (const l of lotes) for (const i of l.itens) {
      if (i.posicao >= de && i.posicao <= ate) { total++; if (i.patrocinado) pat++; }
    }
    return { de, ate, total, parcela: total ? pat / total : null };
  });
}

// Concentração: que parte do feed vem dos 5 autores mais frequentes.
export function concentracaoAutores(itens, n = 5) {
  if (!itens.length) return null;
  const cont = new Map();
  for (const i of itens) cont.set(i.autor, (cont.get(i.autor) || 0) + 1);
  const topo = [...cont.values()].sort((a, b) => b - a).slice(0, n);
  return topo.reduce((s, x) => s + x, 0) / itens.length;
}
