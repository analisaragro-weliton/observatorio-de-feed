// RADAR — série de 5 anos reconstruída da base do CNPJ.
// A base é uma foto do mês, mas cada linha traz a data de abertura e a data da situação
// atual. Com elas dá para saber quem existia em qualquer data passada:
//   existia em T = abriu antes de T e (está ativa hoje, ou só deixou de estar em T ou depois).
// Limites: a cidade e a atividade são as de hoje, e quem foi baixado e reativado conta como ativo.
export const ANOS = 5;

// datas[0] é a referência da base; datas[k], k anos antes. AAAAMMDD, comparáveis como texto.
export function datasDaSerie(ref) {
  return Array.from({ length: ANOS + 1 }, (_, k) => String(+ref.slice(0, 4) - k) + ref.slice(4));
}

// Por ramo guarda 16 números: estoque nas 6 datas, aberturas nos 5 anos, baixas nos 5 anos
// (posição 0 = ano mais recente). A linha NR é a cidade toda, só com o estoque.
const PASSO = 3 * ANOS + 1;
export function criarContador(ref, NR) {
  const datas = datasDaSerie(ref);
  const vazio = () => new Int32Array((NR + 1) * PASSO);
  function contar(v, ramo, situacao, abertura, mudanca) {
    if (!/^\d{8}$/.test(abertura) || abertura >= datas[0]) return;
    const ativa = situacao === '02';
    if (!ativa && !/^\d{8}$/.test(mudanca)) return;
    for (let k = 0; k <= ANOS; k++) {
      if (abertura >= datas[k] || (!ativa && mudanca < datas[k])) continue;
      v[NR * PASSO + k]++;
      if (ramo >= 0) v[ramo * PASSO + k]++;
    }
    if (ramo < 0) return;
    for (let k = 0; k < ANOS; k++) {
      if (abertura >= datas[k + 1] && abertura < datas[k]) v[ramo * PASSO + ANOS + 1 + k]++;
      if (situacao === '08' && mudanca >= datas[k + 1] && mudanca < datas[k]) v[ramo * PASSO + 2 * ANOS + 1 + k]++;
    }
  }
  const enxuto = (v) => ({
    total: [...v.subarray(NR * PASSO, NR * PASSO + ANOS + 1)],
    ramos: Array.from({ length: NR }, (_, i) => [...v.subarray(i * PASSO, (i + 1) * PASSO)]),
  });
  return { datas, vazio, contar, enxuto };
}

// Lê uma linha guardada: { estoque[6], abertos[5], baixados[5], saidas[5] }.
// saidas = baixas + empresas que a Receita declarou inaptas ou suspensas (deixam de contar
// sem dar baixa). Ela faz isso em lotes: quase nenhuma em 2025, 717 mil em 2026.
export function lerSerie(l) {
  const estoque = l.slice(0, ANOS + 1), abertos = l.slice(ANOS + 1, 2 * ANOS + 1), baixados = l.slice(2 * ANOS + 1);
  return { estoque, abertos, baixados, saidas: abertos.map((a, k) => estoque[k + 1] + a - estoque[k]) };
}
