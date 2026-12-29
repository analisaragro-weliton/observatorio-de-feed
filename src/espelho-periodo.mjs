// Espelho: recorte por período e consumo por plataforma ao longo do tempo.
// Roda no navegador, sobre os dados que a pessoa carregou; nada sai daqui.

export const NOME_FONTE = {
  youtube: 'YouTube', google: 'Pesquisa Google', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok',
  x: 'X (Twitter)', netflix: 'Netflix', spotify: 'Spotify', chrome: 'Chrome', navegador: 'Navegador',
};
const ORDEM = Object.keys(NOME_FONTE);

const dia = (ms) => new Date(ms).toISOString().slice(0, 10);
const mesDe = (ms) => dia(ms).slice(0, 7);

// Datas de início e fim (AAAA-MM-DD, inclusivas) → só o que caiu entre elas.
export function recortar(dados, de, ate) {
  const ini = de ? Date.parse(`${de}T00:00:00Z`) : -Infinity;
  const fim = ate ? Date.parse(`${ate}T23:59:59.999Z`) : Infinity;
  const noPeriodo = (t) => Number.isFinite(t) && t >= ini && t <= fim;
  return {
    ...dados,
    eventos: (dados.eventos || []).filter((e) => noPeriodo(e.t)),
    visitas: (dados.visitas || []).filter((v) => noPeriodo(v.ini)),
    trajetos: (dados.trajetos || []).filter((v) => noPeriodo(v.ini)),
  };
}

// Primeira e última data com evento, e os anos que aparecem.
export function extensao(dados) {
  let a = Infinity, b = -Infinity;
  for (const e of dados.eventos || []) if (Number.isFinite(e.t)) { a = Math.min(a, e.t); b = Math.max(b, e.t); }
  for (const v of dados.visitas || []) if (Number.isFinite(v.ini)) { a = Math.min(a, v.ini); b = Math.max(b, v.ini); }
  if (!Number.isFinite(a)) return null;
  const anos = [];
  for (let y = +dia(a).slice(0, 4); y <= +dia(b).slice(0, 4); y++) anos.push(y);
  return { de: dia(a), ate: dia(b), anos };
}

// Quantos registros de cada plataforma por mês (ou por ano), com todos os meses do
// intervalo, mesmo os vazios (buraco no gráfico também é informação).
export function consumoNoTempo(eventos, escala = 'mes') {
  const chave = escala === 'ano' ? (t) => dia(t).slice(0, 4) : mesDe;
  const cont = new Map(); // fonte → (período → n)
  let a = null, b = null;
  for (const e of eventos) {
    if (!Number.isFinite(e.t) || !e.fonte) continue;
    const k = chave(e.t);
    if (!a || k < a) a = k;
    if (!b || k > b) b = k;
    const m = cont.get(e.fonte) || cont.set(e.fonte, new Map()).get(e.fonte);
    m.set(k, (m.get(k) || 0) + 1);
  }
  if (!a) return { colunas: [], linhas: [] };
  const colunas = [];
  if (escala === 'ano') for (let y = +a; y <= +b; y++) colunas.push(String(y));
  else for (let [y, m] = a.split('-').map(Number); `${y}-${String(m).padStart(2, '0')}` <= b; m === 12 ? (y++, m = 1) : m++) colunas.push(`${y}-${String(m).padStart(2, '0')}`);
  const linhas = [...cont.entries()]
    .map(([fonte, m]) => ({ fonte, nome: NOME_FONTE[fonte] || fonte, valores: colunas.map((c) => m.get(c) || 0) }))
    .map((l) => ({ ...l, total: l.valores.reduce((s, v) => s + v, 0) }))
    .sort((x, y) => (ORDEM.indexOf(x.fonte) + 1 || 99) - (ORDEM.indexOf(y.fonte) + 1 || 99));
  return { colunas, linhas };
}

// Fim do período de um mês ("2026-03" → "2026-03-31") ou ano.
export function limitesDe(periodo) {
  if (/^\d{4}$/.test(periodo)) return [`${periodo}-01-01`, `${periodo}-12-31`];
  const [y, m] = periodo.split('-').map(Number);
  return [`${periodo}-01`, dia(Date.UTC(y, m, 0))];
}
