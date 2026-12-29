// Radar de acesso às redes: o resumo que a pessoa pode doar a partir do Espelho.
// Roda no navegador. Sai só contagem: por plataforma, por tipo de acesso, por tipo
// de conteúdo (categoria do site), por assunto (sem dizer o lado: "política" é só
// "pesquisou sobre política") e por hora do dia. As palavras pesquisadas são opcionais,
// uma a uma, e o nó só as mostra numa região quando 5 ou mais pessoas de lá as têm.
import { categoriaDoSite, SENSIVEIS } from './espelho-perfil.mjs';

export const PLATAFORMAS = { youtube: 'YouTube', google: 'Google', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', x: 'X (Twitter)', netflix: 'Netflix', spotify: 'Spotify', chrome: 'Chrome', navegador: 'Outro navegador' };
export const TIPOS = { pesquisa: 'Pesquisas', assistido: 'Vídeos e séries', navegacao: 'Visitas a sites', ouvido: 'Música e podcasts', curtida: 'Curtidas', anuncio_visto: 'Anúncios vistos' };
export const CONTEUDOS = {
  redes: 'Redes sociais', video: 'Vídeo e streaming', busca: 'Busca', noticias: 'Notícias', compras: 'Compras', financas: 'Bancos e finanças',
  governo: 'Governo e serviços públicos', saude: 'Saúde', trabalho: 'Trabalho e estudo', encontros: 'Encontros e relacionamento', apostas: 'Apostas e jogos de azar', outros: 'Outros',
};
const CONTEUDO_DO_NOME = Object.fromEntries(Object.entries(CONTEUDOS).map(([k, v]) => [v, k]));
export const ASSUNTOS = Object.fromEntries(SENSIVEIS.map(([id, nome]) => [id, nome]));
const REGRAS_ASSUNTO = SENSIVEIS.map(([id, , , re]) => [id, re]);

const PARADAS = new Set(('para pela pelo pelos pelas como onde quando quanto qual quais porque porquê sobre entre depois antes ainda mais menos muito muita muitos muitas esse essa este esta isso isto aquele aquela tudo nada cada outro outra outros outras seus suas meus minhas nossa nosso dele dela deles delas fazer feito fica ficar pode podem tem têm temos estar está estão você vocês eles elas ser sendo sido foram será seria qualquer também apenas sempre nunca agora hoje ontem amanhã aqui hora horas dias anos vezes melhor melhores grande novo nova novos novas https http www com br net org the and for with what how from that this your').split(' '));
const PALAVRA = /^[\p{L}]{4,24}$/u;

const DIA = 864e5;

export function palavrasDe(eventos, maximo = 30) {
  const pessoas = new Map();
  for (const e of eventos) {
    if (!(e.tipo === 'pesquisa' || e.tipo === 'pesquisa_youtube') || !e.termo) continue;
    const vistas = new Set();
    for (const w of String(e.termo).toLowerCase().split(/[^\p{L}]+/u)) if (PALAVRA.test(w) && !PARADAS.has(w)) vistas.add(w);
    for (const w of vistas) pessoas.set(w, (pessoas.get(w) || 0) + 1);
  }
  return [...pessoas].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, maximo).map(([w]) => w);
}

export function resumirRede(eventos, dias = null) {
  const ev = eventos.filter((e) => Number.isFinite(e.t));
  if (!dias) { const ts = ev.map((e) => e.t); dias = ts.length ? Math.max(1, (Math.max(...ts) - Math.min(...ts)) / DIA) : 1; }
  const r = { dias: Math.max(1, Math.min(3650, Math.round(dias))), plataformas: {}, tipos: {}, conteudos: {}, assuntos: {}, horas: Array(24).fill(0), meses: {} };
  // a mesma conta mês a mês (até 36 meses), para o mapa do Radar de acesso filtrar por período
  const ultimo = ev.length ? Math.max(...ev.map((e) => e.t)) : 0;
  const mesDe = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const limite = ultimo ? mesDe(new Date(ultimo).setMonth(new Date(ultimo).getMonth() - 35)) : '';
  const doMes = (t) => { const m = mesDe(t); return m >= limite ? (r.meses[m] ||= { plataformas: {}, tipos: {}, conteudos: {}, assuntos: {} }) : null; };
  const mais = (o, k) => { o[k] = (o[k] || 0) + 1; };
  const vistos = new Set();
  for (const e of ev) {
    const m = doMes(e.t);
    if (PLATAFORMAS[e.fonte]) { mais(r.plataformas, e.fonte); if (m) mais(m.plataformas, e.fonte); }
    const tipo = e.tipo === 'pesquisa_youtube' ? 'pesquisa' : e.tipo;
    if (TIPOS[tipo]) { mais(r.tipos, tipo); if (m) mais(m.tipos, tipo); }
    if (e.tipo === 'anuncio_visto') continue;
    r.horas[new Date(e.t).getHours()]++;
    if (e.tipo === 'navegacao' && e.dominio) { const c = CONTEUDO_DO_NOME[categoriaDoSite(e.dominio)] || 'outros'; mais(r.conteudos, c); if (m) mais(m.conteudos, c); }
    const texto = [e.termo, e.titulo, e.canal, e.dominio].filter(Boolean).join(' ');
    // a mesma visita vira "site" e "vídeo" no histórico do navegador: o assunto conta uma vez por instante
    if (texto) for (const [id, re] of REGRAS_ASSUNTO) if (re.test(texto) && !vistos.has(`${e.t}|${id}`)) { vistos.add(`${e.t}|${id}`); mais(r.assuntos, id); if (m) mais(m.assuntos, id); }
  }
  return r;
}
