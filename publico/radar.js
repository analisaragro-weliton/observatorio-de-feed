// Radar de oportunidades: onde falta um tipo de negócio, cruzando o que existe
// (Receita), quanta gente mora (IBGE), onde há movimento (OpenStreetMap) e o
// que as pessoas procuram (doações do Espelho, só somadas).
import { el, svg, api, num, pct, barras, tabela, verTabela, baixarCsv } from './comum.js';
import { criarCeu, legendaDoCeu } from './ceu.js';
import { painelAcesso, textoDaCota } from './acesso.js';
import { aoSair } from './app.js';
import { calcularMapa, linkStreetView, linkMapa, linkMapillary, linkWaze } from '/js/radar-mapa.mjs';

const UFS = 'AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO'.split(' ');
const VEREDITO = {
  pouca_oferta: ['Pouca oferta', 'Já descontados o tamanho e a renda da cidade, ela tem menos deste negócio do que 3 em cada 4 cidades parecidas, e a diferença é maior do que o acaso explica.'],
  na_media: ['Oferta na média', 'A cidade tem mais ou menos o que se espera do tamanho e da renda dela.'],
  muita_oferta: ['Muita oferta', 'Já descontados o tamanho e a renda da cidade, ela tem mais deste negócio do que 3 em cada 4 cidades parecidas. Entrar exige diferencial.'],
};
const comparacao = []; // cidades postas lado a lado nesta visita (some ao sair)

export async function montar(raiz, _resto, params) {
  const { ramos, base } = await api('/v1/radar/ramos');
  const uf = el('select', { id: 'radar-uf' }, el('option', { value: '', texto: 'UF' }), ...UFS.map((u) => el('option', { value: u, texto: u })));
  const cidade = el('select', { id: 'radar-cidade', disabled: true }, el('option', { value: '', texto: 'Escolha a UF' }));
  const ramo = el('select', { id: 'radar-ramo' }, ...ramos.map((r) => el('option', { value: r.id, texto: r.nome })));
  const par = el('select', { id: 'radar-par' }, el('option', { value: 'estado', texto: 'Cidades parecidas do estado' }), el('option', { value: 'brasil', texto: 'Cidades parecidas do Brasil' }));
  if (params.par === 'brasil') par.value = 'brasil';
  const opcoes = () => ({ escopo: par.value });
  const sufixo = () => sufixoDe(opcoes());
  const botao = el('button', { type: 'submit', class: 'botao', texto: 'Analisar' });
  const resultado = el('div', { class: 'radar-resultado', 'aria-live': 'polite' });

  const carregarCidades = async (escolher) => {
    cidade.disabled = true;
    cidade.replaceChildren(el('option', { value: '', texto: 'Carregando…' }));
    if (!uf.value) return;
    const r = await api(`/v1/radar/municipios?uf=${uf.value}`);
    cidade.replaceChildren(el('option', { value: '', texto: 'Escolha a cidade' }), ...r.municipios.map((m) => el('option', { value: m.id, texto: m.nome })));
    cidade.disabled = false;
    if (escolher) cidade.value = escolher;
  };
  uf.addEventListener('change', () => carregarCidades());

  const form = el('form', { class: 'radar-form' },
    el('label', {}, 'Estado', uf), el('label', {}, 'Cidade', cidade), el('label', {}, 'Tipo de negócio', ramo), el('label', {}, 'Comparar com', par), botao,
    el('button', { type: 'button', class: 'botao-secundario', texto: 'Ver o estado inteiro', onclick: () => {
      if (!uf.value) { uf.focus(); return; }
      location.hash = `#/radar?uf=${uf.value}&ramo=${ramo.value}${sufixo()}`;
    } }));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!cidade.value) { cidade.focus(); return; }
    location.hash = `#/radar?municipio=${cidade.value}&ramo=${ramo.value}${sufixo()}`;
  });

  // O mapa do topo segue o tipo de negócio escolhido; clicar numa luz analisa a cidade.
  const ceu = criarCeu({ aoEscolher: (id) => { location.hash = `#/radar?municipio=${id}&ramo=${ramo.value}${sufixo()}`; } });
  aoSair(() => ceu.fechar());
  const frase = el('p', { class: 'ceu-frase', 'aria-live': 'polite' });
  const acender = async () => {
    try {
      const r = await ceu.mostrar(ramo.value);
      if (r) frase.replaceChildren(`${r.ramo.nome}: falta em `, el('strong', { class: 'ceu-conta', texto: num(r.pouca) }), ' cidades');
    } catch { frase.textContent = ''; }
  };
  ramo.addEventListener('change', acender);
  if (params.ramo && ramos.some((r) => r.id === params.ramo)) ramo.value = params.ramo;
  acender();

  const comResultado = /^\d{7}$/.test(params.municipio || '') || UFS.includes(params.uf);
  raiz.append(
    el('section', { class: 'radar-topo' + (comResultado ? ' radar-topo-menor' : '') },
      el('div', { class: 'radar-topo-dentro' },
        el('div', { class: 'radar-topo-texto' },
          el('h1', { texto: 'Que negócio falta na sua cidade?' }),
          el('p', { class: 'pagina-lead', texto: 'O Radar conta todas as empresas abertas na Receita Federal e compara a cidade com outras do mesmo tamanho e da mesma renda.' }),
          form,
          cotaLinha),
        el('div', { class: 'radar-topo-mapa' }, frase, ceu.raiz, legendaDoCeu()))),
    el('div', { class: 'faixa faixa-resultado' },
      base ? null : el('p', { class: 'aviso aviso-info', texto: 'A base de empresas ainda está sendo montada neste nó. Volte em alguns minutos.' }),
      comResultado ? null : comoFunciona(base),
      resultado));

  atualizarCota();
  if (params.municipio && /^\d{7}$/.test(params.municipio)) {
    const sigla = { 11: 'RO', 12: 'AC', 13: 'AM', 14: 'RR', 15: 'PA', 16: 'AP', 17: 'TO', 21: 'MA', 22: 'PI', 23: 'CE', 24: 'RN', 25: 'PB', 26: 'PE', 27: 'AL', 28: 'SE', 29: 'BA', 31: 'MG', 32: 'ES', 33: 'RJ', 35: 'SP', 41: 'PR', 42: 'SC', 43: 'RS', 50: 'MS', 51: 'MT', 52: 'GO', 53: 'DF' }[params.municipio.slice(0, 2)];
    uf.value = sigla || '';
    ceu.marcar(params.municipio);
    await carregarCidades(params.municipio);
    await analisar(resultado, params.municipio, ramo.value, ramos, opcoes());
    return resultado;
  } else if (UFS.includes(params.uf)) {
    uf.value = params.uf;
    await carregarCidades();
    await mostrarRanking(resultado, params.uf, ramo.value, parseInt(params.min, 10) || 0, opcoes());
    return resultado;
  }
}

// Antes de escolher a cidade: o que a página faz e de onde vem.
function comoFunciona(base) {
  return el('section', { class: 'radar-passos' },
    el('ol', { class: 'tres-passos' }, [
      ['Conta o que existe', base ? `${num(base.ativos)} empresas ativas em ${num(base.municipios)} cidades, da base aberta do CNPJ de ${base.mes.slice(5)}/${base.mes.slice(0, 4)}.` : 'Todas as empresas ativas da base aberta do CNPJ.'],
      ['Calcula o que se espera', 'Quantos estabelecimentos cidades daquele tamanho e daquela renda costumam ter, em 24 tipos de negócio.'],
      ['Mostra a diferença', 'O que falta, em que bairros, onde olhar primeiro no mapa e como o ramo andou nos últimos 5 anos.'],
    ].map(([t, x]) => el('li', {}, el('h2', { texto: t }), el('p', { texto: x })))));
}

// O estado inteiro: as cidades onde mais falta o ramo, contra cidades parecidas.
const PORTES = [[0, 'Todas as cidades'], [10000, 'A partir de 10 mil habitantes'], [50000, 'A partir de 50 mil habitantes'], [100000, 'A partir de 100 mil habitantes']];
const sufixoDe = (o) => (o.escopo === 'brasil' ? '&par=brasil' : '');
const pctSinal = (v) => (v == null ? '—' : `${v > 0 ? '+' : ''}${num(v * 100, 1)}%`);
const brl = (v) => (v == null ? '—' : `R$ ${num(Math.round(v))}`);

// Mapa do estado: cada município pintado pela situação do ramo (pouca oferta, na média,
// muita oferta). Clicar no município abre a análise dele.
const malhasUf = {};
async function desenharMapaUf(area, uf, ramoId, r, sfx, minimo) {
  let g;
  try { g = malhasUf[uf] ||= await api(`/v1/radar/malha-uf?uf=${uf}`); } catch (e) { area.replaceChildren(el('p', { class: 'miudo', texto: `O mapa do estado não veio (${e.message}).` })); return; }
  const porId = Object.fromEntries((r.todas || []).map((c) => [c.id, c]));
  // projeção simples: longitude encolhida pelo cosseno da latitude média
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const aneis = (m) => (m.tipo === 'MultiPolygon' ? m.coords.flat() : m.coords);
  for (const m of g.municipios) for (const a of aneis(m)) for (const [lo, la] of a) { x0 = Math.min(x0, lo); x1 = Math.max(x1, lo); y0 = Math.min(y0, la); y1 = Math.max(y1, la); }
  const k = Math.cos(((y0 + y1) / 2) * Math.PI / 180);
  const W = 720, esc = W / ((x1 - x0) * k), H = Math.max(200, (y1 - y0) * esc);
  const pt = ([lo, la]) => `${((lo - x0) * k * esc).toFixed(1)},${((y1 - la) * esc).toFixed(1)}`;
  const svgUf = svg('svg', { viewBox: `0 0 ${W} ${H.toFixed(0)}`, class: 'mapa-uf', role: 'img', 'aria-label': `Mapa de ${uf}: ${num(r.pouca)} cidades com pouca oferta, ${num(r.media)} na média e ${num(r.muita)} com muita oferta` });
  const nomeV = { pouca_oferta: 'pouca oferta', na_media: 'na média', muita_oferta: 'muita oferta' };
  for (const m of g.municipios) {
    const c = porId[m.id];
    const classe = !c ? 'uf-fora' : c.veredito === 'pouca_oferta' ? (c.faltam >= 0.4 * c.tipico ? 'uf-pouca-forte' : 'uf-pouca') : c.veredito === 'muita_oferta' ? 'uf-muita' : 'uf-media';
    const caminho = svg('path', { d: aneis(m).map((a) => 'M' + a.map(pt).join('L') + 'Z').join(''), class: `uf-mun ${classe}`, 'fill-rule': 'evenodd' },
      svg('title', {}, c ? `${c.nome}: ${nomeV[c.veredito]}${c.veredito === 'pouca_oferta' && c.faltam > 0 ? `, faltariam ${num(c.faltam)}` : ''} (${num(c.ativos)} hoje, ${num(c.populacao)} habitantes)` : 'Fora da comparação (porte escolhido ou poucas cidades parecidas)'));
    if (c) {
      caminho.setAttribute('tabindex', '0');
      const abrir = () => { location.hash = `#/radar?municipio=${c.id}&ramo=${ramoId}${sfx}`; };
      caminho.addEventListener('click', abrir);
      caminho.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') abrir(); });
    }
    svgUf.append(caminho);
  }
  area.replaceChildren(
    el('div', { class: 'mapa-legenda' },
      el('span', { class: 'leg leg-uf-pouca-forte', texto: 'falta 40% ou mais' }),
      el('span', { class: 'leg leg-uf-pouca', texto: 'pouca oferta' }),
      el('span', { class: 'leg leg-uf-media', texto: 'na média' }),
      el('span', { class: 'leg leg-uf-muita', texto: 'muita oferta' }),
      el('span', { class: 'leg leg-uf-fora', texto: minimo ? 'fora do porte escolhido' : 'sem comparação' })),
    el('div', { class: 'rolagem' }, svgUf),
    el('p', { class: 'miudo', texto: 'Passe o mouse sobre o município para ver os números; clique para abrir a análise dele, com os bairros e o mapa das ruas. Contorno: IBGE.' }));
}

async function mostrarRanking(raiz, uf, ramoId, minimo, opc) {
  const escopo = opc.escopo;
  const sfx = sufixoDe(opc);
  const onde = escopo === 'estado' ? `em ${uf}` : 'no Brasil todo';
  raiz.replaceChildren(el('p', { class: 'aviso aviso-info', texto: `Comparando cada cidade do estado com as parecidas ${onde}…` }));
  let r;
  try { r = await api(`/v1/radar/ranking?uf=${uf}&ramo=${ramoId}&min=${minimo}${sfx}&todas=1`); } catch (e) { raiz.replaceChildren(el('p', { class: 'aviso aviso-erro', texto: e.message })); return; }
  const areaMapaUf = el('div', { class: 'mapa-uf-area' }, el('p', { class: 'miudo', texto: 'Desenhando o mapa do estado…' }));
  desenharMapaUf(areaMapaUf, uf, ramoId, r, sfx, minimo);
  const nome = r.ramo.nome.toLowerCase();
  const porte = el('select', { id: 'radar-porte' }, ...PORTES.map(([v, t]) => el('option', { value: String(v), texto: t })));
  porte.value = String(minimo);
  porte.addEventListener('change', () => { location.hash = `#/radar?uf=${uf}&ramo=${ramoId}&min=${porte.value}${sfx}`; });
  const link = (c) => el('a', { href: `#/radar?municipio=${c.id}&ramo=${ramoId}${sfx}`, texto: c.nome });
  const sinal = (n) => (n > 0 ? '+' : '') + num(n);
  const top = r.oportunidades;
  raiz.replaceChildren(el('section', { class: 'painel' },
    el('h2', { texto: top.length ? `Em ${uf}, ${num(r.pouca)} de ${num(r.cidades)} cidades têm pouca oferta de ${nome}` : `Nenhuma cidade de ${uf} com pouca oferta de ${nome} neste porte` }),
    el('p', { texto: `Para cada cidade, o Radar calcula quantos estabelecimentos se esperam do tamanho e da renda dela, e compara com as de metade ao dobro do tamanho ${onde}${escopo === 'estado' ? ' (no Brasil todo, se o estado não tiver 15 delas)' : ''}. "Pouca oferta" quer dizer menos, em relação ao esperado, do que 3 em cada 4 delas, com diferença maior do que o acaso explica. ${num(r.media)} estão na média e ${num(r.muita)} têm muita oferta.` }),
    // Falta em quase todo o estado é traço da região (hábito, informalidade), não de uma cidade.
    escopo !== 'estado' && r.cidades >= 15 && r.pouca / r.cidades > 0.4 ? el('p', { class: 'aviso aviso-info' }, `A falta aparece em ${pct(r.pouca / r.cidades)} das cidades de ${uf}. Isso costuma ser um traço da região, como hábito de consumo ou comércio sem CNPJ, e não de uma cidade só. `,
      el('a', { href: `#/radar?uf=${uf}&ramo=${ramoId}&min=${minimo}`, texto: `Comparar só com cidades de ${uf}` }), ' mostra quais se destacam.') : null,
    el('label', { class: 'radar-porte' }, 'Tamanho da cidade', porte),
    areaMapaUf,
    top.length ? el('h3', { texto: 'Onde mais falta' }) : null,
    top.length ? barras(top.slice(0, 15).map((c) => ({ rotulo: c.nome, valor: c.faltam })), { formato: (n) => `faltariam ${num(n)}` }) : null,
    top.length ? tabela(['Cidade', 'Habitantes', 'Renda por pessoa', 'Têm hoje', 'Costumam ter', 'Faltariam', 'Cresce por ano', 'Saem por ano', 'Doações'],
      top.map((c) => [escopo === 'estado' && c.escopo === 'brasil' ? el('span', {}, link(c), ' (contra o Brasil)') : link(c), num(c.populacao), brl(c.rendaPorPessoa), num(c.ativos), num(c.tipico), num(c.faltam), pctSinal(c.ritmo?.crescimento), pct(c.ritmo?.saida), c.doadores ? `${c.doadores}` : '—']),
      `Cidades de ${uf} com pouca oferta de ${nome}, da maior falta para a menor`) : null,
    el('div', { class: 'acoes' }, el('button', { type: 'button', class: 'botao-secundario', texto: 'Baixar todas as cidades do estado (planilha)', onclick: async (ev) => {
      const b = ev.currentTarget; b.disabled = true;
      try {
        const t = await api(`/v1/radar/ranking?uf=${uf}&ramo=${ramoId}&min=${minimo}${sfx}&todas=1`);
        const nomeV = { pouca_oferta: 'pouca oferta', na_media: 'na média', muita_oferta: 'muita oferta' };
        baixarCsv(`radar-${uf}-${ramoId}${escopo === 'brasil' ? '-brasil' : ''}.csv`, [
          ['Cidade', 'Código IBGE', 'Habitantes', 'Renda mensal por pessoa (Censo)', 'Estabelecimentos ativos', 'Por 10 mil habitantes', 'Costumam ter (porte e renda)', 'Acima de quantas parecidas (%)', 'Faltariam', 'Crescimento por ano, 3 anos (%)', 'Saem por ano, 3 anos (%)', 'Abriram 12 meses', 'Fecharam 12 meses', 'Situação'],
          ...t.todas.map((c) => [c.nome, c.id, c.populacao, c.rendaPorPessoa == null ? '' : Math.round(c.rendaPorPessoa), c.ativos, +c.porDezMil.toFixed(2), +c.tipico.toFixed(1), Math.round(c.percentil * 100), c.faltam, c.ritmo?.crescimento == null ? '' : +(100 * c.ritmo.crescimento).toFixed(1), c.ritmo?.saida == null ? '' : +(100 * c.ritmo.saida).toFixed(1), c.abertos12m, c.baixados12m, nomeV[c.veredito]]),
          [], [`Fonte: Receita Federal (CNPJ ${t.fontes.cnpj}), IBGE (população ${t.fontes.populacao}, Censo ${t.fontes.renda || '-'}). Comparação: ${onde}, descontados porte e renda.`],
        ]);
      } catch (e) { b.after(el('p', { class: 'aviso aviso-erro', texto: e.message })); } finally { b.disabled = false; }
    } })),
    el('p', { class: 'miudo', texto: `Clique na cidade para ver os bairros, o mapa e o Street View. "Costumam ter" = o típico de cidades com esse tamanho e essa renda. "Cresce" e "saem" são a média dos últimos 3 anos; saem as que fecharam e as que a Receita declarou inaptas${r.ritmoBrasil ? `; no Brasil, este ramo cresce ${pctSinal(r.ritmoBrasil.crescimento)} e saem ${pct(r.ritmoBrasil.saida)} por ano` : ''}. Base: Receita Federal ${r.fontes.cnpj}, população IBGE ${r.fontes.populacao}. Traço = menos de 10 estabelecimentos, pouco para calcular taxa.` })));
}

// Quanto ainda resta de análises grátis (só com o site aberto).
const cotaLinha = el('p', { class: 'cota-linha', 'aria-live': 'polite' });
const atualizarCota = () => textoDaCota().then((t) => { cotaLinha.textContent = t; });

async function analisar(raiz, municipio, ramoId, ramos, opc = { escopo: 'estado' }) {
  raiz.replaceChildren(el('p', { class: 'aviso aviso-info', texto: 'Calculando…' }));
  let c;
  try { c = await api(`/v1/radar/cidade?municipio=${municipio}&ramo=${ramoId}${sufixoDe(opc)}`); } catch (e) {
    if (e.status === 402 && e.corpo?.precisa) { atualizarCota(); painelAcesso(raiz, e.corpo, () => { analisar(raiz, municipio, ramoId, ramos, opc); atualizarCota(); }); return; }
    raiz.replaceChildren(el('p', { class: 'aviso aviso-erro', texto: e.message })); return;
  }
  atualizarCota();
  if (c.semEmpresas) { raiz.replaceChildren(el('p', { class: 'aviso aviso-info', texto: 'Não há empresas ativas registradas para este município na base.' })); return; }
  const o = c.oferta, cmp = c.comparacao;
  const onde = cmp.escopo === 'estado' ? `em ${c.uf}` : 'no Brasil todo';
  const blocos = [];

  // 1. A resposta, em uma frase, e a régua contra as cidades parecidas
  const v = VEREDITO[cmp.veredito];
  const frase = o.ativos
    ? `${c.nome} tem ${num(o.ativos)} estabelecimentos de ${c.ramo.nome.toLowerCase()}: um para cada ${num(o.habitantesPorEstabelecimento)} habitantes.`
    : `${c.nome} não tem nenhum estabelecimento ativo de ${c.ramo.nome.toLowerCase()} registrado na Receita.`;
  const faltam = cmp.faltamParaMediana;
  const segura = cmp.cidades >= 15 && faltam != null;
  const manchete = !v ? 'Sem comparação segura' : cmp.veredito === 'na_media' ? 'Na média' : faltam > 0 ? `Faltariam ${num(faltam)}` : `${num(-faltam)} a mais que o típico`;
  blocos.push(el('section', { class: `resposta resposta-${cmp.veredito || 'sem'}` },
    el('div', { class: 'resposta-faixa' },
      el('p', { class: 'resposta-assunto', texto: `${c.ramo.nome} em ${c.nome} (${c.uf})` }),
      el('p', { class: 'resposta-manchete', texto: manchete }),
      el('h2', { texto: frase })),
    el('div', { class: 'resposta-corpo' },
      segura ? lojas(o.ativos, cmp.tipico) : null,
      el('div', {},
        v ? el('p', { texto: v[1] }) : el('p', { texto: 'Há poucas cidades de porte parecido para comparar com segurança.' }),
        leituraDoRitmo(c),
        segura ? regua(o.porDezMil, cmp, c.nome) : null)),
    el('p', { class: 'miudo resposta-nota', texto: `Comparado com ${num(cmp.cidades)} cidades de ${num(c.populacao / cmp.fator)} a ${num(c.populacao * cmp.fator)} habitantes, ${onde}, descontada a diferença de tamanho e de renda (${brl(c.rendaPorPessoa)} por pessoa ao mês aqui). A régua mostra estabelecimentos para cada 10 mil habitantes.` })));

  // 2. Os números da cidade
  blocos.push(el('section', { class: 'painel' },
    el('h2', { texto: 'O que tem, e para onde está indo' }),
    el('div', { class: 'numeros numeros-compactos' },
      numero(num(o.ativos), 'estabelecimentos ativos'),
      numero(num(o.abertos12m), 'abriram nos últimos 12 meses'),
      numero(num(o.baixados12m), 'fecharam nos últimos 12 meses'),
      o.inaptas12m ? numero(num(o.inaptas12m), 'declaradas inaptas pela Receita em 12 meses') : null,
      numero((o.saldo12m > 0 ? '+' : '') + num(o.saldo12m), 'saldo do ano'),
      numero(num(c.populacao), `habitantes (IBGE ${c.anoPopulacao})`),
      c.rendaPorPessoa ? numero(brl(c.rendaPorPessoa), `renda mensal por pessoa (Censo ${c.anoRenda})`) : null),
    el('p', { texto: tendencia(o) }),
    c.ritmo ? el('figure', {}, el('figcaption', { texto: `${c.ramo.nome} em ${c.nome}: estabelecimentos ativos em cada ano` }),
      barras([...c.ritmo.estoque].reverse().map((v, i) => { const d = [...c.ritmo.datas].reverse()[i]; return { rotulo: `${d.slice(4, 6)}/${d.slice(0, 4)}`, valor: v }; }))) : null,
    c.historico?.length >= 2 ? el('details', {}, el('summary', { texto: `Mês a mês: de ${num(c.historico[0].ativos)} em ${c.historico[0].mes} para ${num(c.historico.at(-1).ativos)} em ${c.historico.at(-1).mes}` }),
      tabela(['Mês da base', 'Estabelecimentos ativos', 'Empresas na cidade'], c.historico.map((h) => [h.mes, num(h.ativos), num(h.total)]))) : null,
    el('p', { class: 'miudo', texto: `Conta só a atividade principal declarada (CNAE ${c.ramo.cnaes.join(', ')}). Matriz e filial contam separado. ${num(c.empresasAtivas)} empresas ativas de todos os ramos na cidade.` })));

  // 3. Que negócio falta aqui: a mesma conta para todos os ramos
  if (c.ramos?.length) {
    const faltam_ = c.ramos.filter((x) => x.veredito === 'pouca_oferta');
    const linhaR = (x) => [el('a', { href: `#/radar?municipio=${c.id}&ramo=${x.id}${sufixoDe(opc)}`, texto: x.nome }), num(x.ativos), num(x.tipico), (x.faltam > 0 ? '+' : '') + num(x.faltam), pctSinal(x.ritmo?.crescimento), pct(x.ritmo?.saida), VEREDITO[x.veredito][0]];
    const cab = ['Tipo de negócio', 'Tem hoje', 'Costumam ter', 'Faltariam', 'Cresce por ano', 'Saem por ano', 'Situação'];
    blocos.push(el('section', { class: 'painel' }, el('h2', { texto: `Que negócio falta em ${c.nome}` }),
      el('p', { texto: faltam_.length ? `De ${num(c.ramos.length)} tipos de negócio, ${num(faltam_.length)} ${faltam_.length === 1 ? 'tem' : 'têm'} pouca oferta para o tamanho e a renda da cidade. Clique para abrir a análise; a cidade já está liberada e não conta de novo.` : `Nenhum dos ${num(c.ramos.length)} tipos de negócio tem falta clara para o tamanho e a renda da cidade.` }),
      barrasDeFalta(c, opc),
      el('details', {}, el('summary', { texto: 'Ver os números em tabela' }), tabela(cab, c.ramos.map(linhaR)))));
  }

  // 4. Bairros
  const b = c.bairros;
  if (b.oportunidades.length) {
    const linha = (x) => [x.nome, num(x.empresas), num(x.doRamo), num(x.esperado, 1), (x.lacuna > 0 ? '+' : '') + num(x.lacuna, 1)];
    blocos.push(el('section', { class: 'painel' },
      el('h2', { texto: 'Bairros com movimento e pouca oferta' }),
      el('p', { texto: `Em cada bairro, o Radar compara quantos estabelecimentos do ramo existem com quantos haveria se o bairro seguisse a proporção da cidade (${num((100 * o.ativos) / c.empresasAtivas, 2)}% das empresas). Bairro com muita empresa e pouco do ramo aparece no topo.` }),
      barras(b.oportunidades.filter((x) => x.lacuna > 0).map((x) => ({ rotulo: x.nome, valor: x.lacuna })), { formato: (n) => `faltam ${num(n, 1)}` }),
      verTabela(tabela(['Bairro', 'Empresas no bairro', 'Do ramo', 'Esperado', 'Diferença'], b.oportunidades.map(linha), 'Bairros com mais espaço')),
      b.saturados.length && b.saturados[0].lacuna < 0 ? el('details', {}, el('summary', { texto: 'Bairros já cheios deste ramo' }), tabela(['Bairro', 'Empresas no bairro', 'Do ramo', 'Esperado', 'Diferença'], b.saturados.filter((x) => x.lacuna < 0).map(linha))) : null,
      el('p', { class: 'miudo', texto: 'O nome do bairro vem como a empresa declarou na Receita. As abreviações comuns (SET, ST, JD, VL, PQ) já são juntadas; outras grafias do mesmo bairro podem aparecer separadas.' })));
  }

  // 4. Mapa
  // a base do mapa é local desde 09/12: sai em segundos, então carrega sozinho
  const areaMapa = el('div', { class: 'radar-mapa' }, el('p', { class: 'miudo', texto: 'Montando o mapa…' }));
  carregarMapa(areaMapa, municipio, ramoId, c);
  blocos.push(el('section', { class: 'painel' }, el('h2', { texto: 'No mapa: onde olhar primeiro' }), areaMapa));

  // 5. Interesse local
  blocos.push(blocoInteresse(c, ramos));

  // 6. Comparação
  const tabelaComp = el('div');
  const desenharComp = () => tabelaComp.replaceChildren(comparacao.length ? tabela(['Cidade', 'Ramo', 'Ativos', 'Habitantes por estab.', 'Acima de', 'Saldo 12 meses'],
    comparacao.map((x) => [x.cidade, x.ramo, num(x.ativos), num(x.hab), x.percentil == null ? '—' : pct(x.percentil), (x.saldo > 0 ? '+' : '') + num(x.saldo)]), 'Lado a lado') : el('p', { class: 'miudo', texto: 'Nenhuma cidade na comparação ainda.' }));
  blocos.push(el('section', { class: 'painel' }, el('h2', { texto: 'Comparar cidades' }),
    el('p', { texto: 'Junte até 6 cidades ou ramos para ver lado a lado. A lista some ao fechar a aba.' }),
    el('div', { class: 'acoes' }, el('button', { type: 'button', class: 'botao-secundario', texto: `Adicionar ${c.nome} · ${c.ramo.nome}`, onclick: () => {
      const chave = `${c.id}|${c.ramo.id}|${cmp.escopo}`;
      if (!comparacao.some((x) => x.chave === chave)) comparacao.push({ chave, cidade: `${c.nome} (${c.uf})`, ramo: c.ramo.nome + (cmp.escopo === 'brasil' ? ' (contra o Brasil)' : '') , ativos: o.ativos, hab: o.habitantesPorEstabelecimento, percentil: cmp.percentil, saldo: o.saldo12m });
      if (comparacao.length > 6) comparacao.shift();
      desenharComp();
    } })), tabelaComp));
  desenharComp();

  // 7. Método
  blocos.push(el('section', { class: 'painel' }, el('h2', { texto: 'De onde vem cada número' }),
    el('ul', { class: 'lista' },
      el('li', { texto: `Empresas: base aberta do CNPJ da Receita Federal, ${c.fontes.cnpj}. Ativa = situação cadastral "ativa". Aberturas pela data de início de atividade e fechamentos pela data da baixa, nos 12 meses antes de ${c.fontes.referencia?.slice(6, 8)}/${c.fontes.referencia?.slice(4, 6)}/${c.fontes.referencia?.slice(0, 4)}.` }),
      el('li', { texto: `População: estimativa do IBGE de ${c.fontes.populacao} (tabela 6579).` }),
      c.fontes.renda ? el('li', { texto: `Renda: rendimento domiciliar mensal por pessoa do Censo ${c.fontes.renda} (IBGE, tabela 10295), em reais de 2022. É a renda de quem mora na cidade; o PIB não serve, porque sede de empresa, usina ou mineração infla o PIB sem que o morador ganhe mais.` }) : null,
      el('li', { texto: 'O que se espera da cidade: uma regressão binomial negativa sobre todos os municípios do Brasil, com a população e a renda por pessoa. Comparar só pelo tamanho enganava: apontava falta em quase toda cidade pobre e em quase nenhuma rica.' }),
      el('li', { texto: `Cidades parecidas: as ${cmp.escopo === 'estado' ? `de ${c.uf}` : 'do Brasil'} com metade ao dobro da população; se não houver 15, de um quarto ao quádruplo${opc.escopo === 'estado' ? ', e só então o Brasil todo' : ''}. A posição é a razão entre o que a cidade tem e o que se espera dela.` }),
      c.ritmo ? el('li', { texto: 'Cinco anos: reconstruídos pelas datas de abertura e de baixa de cada empresa. Usam a atividade e o endereço de hoje, então quem mudou de ramo ou de cidade aparece onde está agora. Contam como saída as que deram baixa e as que a Receita declarou inaptas ou suspensas, em geral por falta de declaração. Ela faz isso em lotes (quase nenhuma em 2025, 717 mil no país em 2026); por isso, olhe a média de 3 anos, não um ano só.' }) : null,
      el('li', { texto: 'Já foi posto à prova: refizemos a conta com as empresas que existiam em dezembro de 2023, em 1.755 cidades com 20 mil habitantes ou mais. Onde ela apontava pouca oferta, o número de estabelecimentos cresceu 6,9% até dezembro de 2026; nas cidades na média, 5,9%; nas de muita oferta, 4,1%. Mas também saíram mais empresas em três anos: 53% das que havia, contra 48% na média. A falta ajuda a escolher onde olhar; não garante cliente.' }),
      el('li', { texto: 'Mapa: contorno do IBGE; comércio, serviços e concorrentes do OpenStreetMap, que é feito por voluntários e não tem todas as empresas. O mapa mostra onde olhar; a contagem oficial é a da Receita.' }),
      el('li', { texto: `Interesse: só doações feitas pelo Espelho, somadas, e mostradas a partir de ${c.interesse.minimo} pessoas na cidade.` }),
      el('li', { texto: 'O Radar aponta onde investigar; não substitui visitar o lugar, ver aluguel, fluxo de gente e concorrentes que não são empresa formal.' }))));

  raiz.replaceChildren(...blocos);
}

// As lojas uma a uma: cheia existe, vazia é a que faltaria para o típico, azul passa dele.
function lojas(tem, tipico) {
  const alvo = Math.round(tipico), maior = Math.max(tem, alvo, 1);
  const vale = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((n) => maior / n <= 100) || 10000;
  const nTem = Math.round(tem / vale), nAlvo = Math.round(alvo / vale), n = Math.max(nTem, nAlvo, 1);
  const colunas = n <= 10 ? 5 : n <= 40 ? 10 : 14, passo = 26, linhas = Math.ceil(n / colunas);
  const g = svg('svg', { viewBox: `0 0 ${colunas * passo} ${linhas * passo}`, class: 'lojas', role: 'img', 'aria-label': `Tem ${num(tem)}; cidades parecidas costumam ter ${num(alvo)}` });
  for (let i = 0; i < n; i++) g.append(svg('circle', { cx: (i % colunas) * passo + 13, cy: Math.floor(i / colunas) * passo + 13, r: i < nTem ? 9 : 8, class: i >= nTem ? 'loja-falta' : i >= nAlvo ? 'loja-sobra' : 'loja-tem' }));
  return el('figure', { class: 'lojas-figura' }, g,
    el('figcaption', {}, el('span', { class: 'loja-leg loja-leg-tem', texto: `tem ${num(tem)}` }),
      tem < alvo ? el('span', { class: 'loja-leg loja-leg-alvo', texto: `faltariam ${num(alvo - tem)} para os ${num(alvo)} de cidades parecidas` }) : null,
      tem > alvo ? el('span', { class: 'loja-leg loja-leg-sobra', texto: `${num(tem - alvo)} além dos ${num(alvo)} de cidades parecidas` }) : null,
      tem === alvo ? el('span', { texto: 'o mesmo que cidades parecidas' }) : null,
      vale > 1 ? el('span', { class: 'miudo', texto: `Cada círculo vale ${num(vale)}.` }) : null));
}

// Todos os ramos de uma vez: à esquerda do meio falta, à direita sobra.
function barrasDeFalta(c, opc) {
  const linhas = c.ramos.filter((x) => x.tipico >= 1).map((x) => ({ ...x, dif: x.ativos / x.tipico - 1 })).sort((a, b) => a.dif - b.dif);
  return el('div', { class: 'falta' },
    el('p', { class: 'falta-eixo', 'aria-hidden': 'true' }, el('span'), el('span', { class: 'falta-escala' }, el('span', { texto: 'falta' }), el('span', { texto: 'típico' }), el('span', { texto: 'sobra' })), el('span', { class: 'falta-num', texto: 'Tem' }), el('span', { class: 'falta-num', texto: 'Típico' })),
    el('ul', { class: 'falta-lista' }, linhas.map((x) => {
      const barra = el('span', { class: 'falta-barra' });
      const w = Math.min(1, Math.abs(x.dif)) * 50;
      barra.style.width = `${w}%`; barra.style.left = `${x.dif < 0 ? 50 - w : 50}%`;
      return el('li', {}, el('a', { href: `#/radar?municipio=${c.id}&ramo=${x.id}${sufixoDe(opc)}`, class: `falta-linha falta-${x.veredito}`, 'aria-current': x.id === c.ramo.id ? 'true' : null },
        el('span', { class: 'falta-nome', texto: x.nome }), el('span', { class: 'falta-trilho', 'aria-hidden': 'true' }, barra),
        el('span', { class: 'falta-num' }, el('span', { class: 'falta-rot', texto: 'tem ' }), num(x.ativos)), el('span', { class: 'falta-num falta-tipico' }, el('span', { class: 'falta-rot', texto: 'típico ' }), num(x.tipico))));
    })));
}

// Falta e ritmo juntos: a falta diz o tamanho do espaço; o ritmo, se a cidade está ocupando.
function leituraDoRitmo(c) {
  const t = c.ritmo;
  if (t?.crescimento == null || !t.brasil) return null;
  const mais = t.crescimento > t.brasil.crescimento;
  return el('p', { texto: `Nos últimos 3 anos o ramo ${t.crescimento >= 0 ? 'cresceu' : 'encolheu'} ${num(Math.abs(t.crescimento) * 100, 1)}% ao ano aqui, ${mais ? 'acima' : 'abaixo'} do Brasil (${pctSinal(t.brasil.crescimento)}), e saíram do mercado ${pct(t.saida)} por ano (${pct(t.brasil.saida)} no Brasil).` });
}

const numero = (n, r) => el('div', { class: 'numero' }, el('span', { class: 'numero-n', texto: n }), el('span', { class: 'numero-r', texto: r }));

function tendencia(o) {
  if (!o.ativos && !o.abertos12m) return 'Nenhuma abertura no último ano.';
  const saiu = o.baixados12m + (o.inaptas12m || 0);
  const giro = o.ativos >= 10 ? (o.abertos12m + saiu) / o.ativos : null;
  const t = o.saldo12m > 0 ? `O ramo cresceu no último ano: abriram ${num(o.abertos12m)} e saíram ${num(saiu)}.` : o.saldo12m < 0 ? `O ramo encolheu no último ano: saíram ${num(saiu)} e abriram ${num(o.abertos12m)}.` : 'No último ano, abriu e saiu o mesmo tanto.';
  return giro != null && giro > 0.4 ? `${t} O giro é alto (${pct(giro)} do total abriu ou saiu no ano): muita gente tenta, muita gente desiste.` : t;
}

// Régua: faixa das cidades parecidas (25% a 75%), o típico e onde esta cidade está.
function regua(d, cmp, nome) {
  const max = Math.max(d || 0, cmp.p75 * 1.6, cmp.mediana * 2, 0.1);
  const L = 640, x = (v) => 20 + (v / max) * (L - 40);
  const g = svg('svg', { viewBox: `0 0 ${L} 86`, class: 'regua', role: 'img', 'aria-label': `${nome}: ${num(d, 1)} por 10 mil habitantes; típico das cidades parecidas ${num(cmp.mediana, 1)}` });
  g.append(svg('line', { x1: 20, x2: L - 20, y1: 44, y2: 44, class: 'regua-eixo' }));
  g.append(svg('rect', { x: x(cmp.p25), y: 34, width: Math.max(2, x(cmp.p75) - x(cmp.p25)), height: 20, rx: 4, class: 'regua-faixa' }, svg('title', {}, `Metade das cidades parecidas fica entre ${num(cmp.p25, 1)} e ${num(cmp.p75, 1)}`)));
  g.append(svg('line', { x1: x(cmp.mediana), x2: x(cmp.mediana), y1: 30, y2: 58, class: 'regua-mediana' }));
  g.append(svg('text', { x: x(cmp.mediana), y: 74, 'text-anchor': 'middle', class: 'regua-texto' }, `típico: ${num(cmp.mediana, 1)}`));
  g.append(svg('circle', { cx: x(d || 0), cy: 44, r: 9, class: 'regua-cidade' }, svg('title', {}, `${nome}: ${num(d, 1)}`)));
  g.append(svg('text', { x: x(d || 0), y: 20, 'text-anchor': 'middle', class: 'regua-texto regua-texto-forte' }, `${nome}: ${num(d, 1)}`));
  return g;
}

async function carregarMapa(area, municipio, ramoId, c) {
  area.replaceChildren(el('p', { class: 'aviso aviso-info', texto: 'Buscando o comércio no OpenStreetMap e as placas nas fotos de rua…' }));
  let vivo = true;
  aoSair(() => { vivo = false; });
  for (let i = 0; i < 40 && vivo; i++) {
    let r;
    try { r = await api(`/v1/radar/mapa?municipio=${municipio}&ramo=${ramoId}`); } catch (e) {
      area.replaceChildren(el('p', { class: 'aviso aviso-erro', texto: e.message }), el('button', { type: 'button', class: 'botao-secundario', texto: 'Tentar de novo', onclick: () => carregarMapa(area, municipio, ramoId, c) }));
      return;
    }
    if (!r.processando) { desenharMapa(area, r, c); return; }
    await new Promise((ok) => setTimeout(ok, 5000));
  }
}

function comparacaoPlacas(destaques, areasPlacas, c) {
  const area = el('div', {});
  return el('div', { class: 'comparar-placas' },
    el('h3', { texto: 'O que dizem as placas dos lugares' }),
    el('p', { texto: `Lê as placas nas fotos de rua dos ${num(destaques.length)} lugares e compara: onde ${c.ramo.nome.toLowerCase()} já aparece nas fachadas e onde há placa de aluga-se.` }),
    el('button', { type: 'button', class: 'botao-secundario', texto: `Ler as placas dos ${num(destaques.length)} lugares`, onclick: (ev) => lerTodosOsLugares(ev.currentTarget, area, destaques, areasPlacas, c) }),
    area);
}

function desenharMapa(area, dados, c) {
  const m = calcularMapa(dados);
  if (!m) { area.replaceChildren(el('p', { class: 'miudo', texto: 'Sem contorno para este município.' })); return; }
  const W = 720, esc = W / Math.max(m.largura, 0.1), H = Math.max(200, m.altura * esc);
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'mapa-radar', role: 'img', 'aria-label': `Mapa de ${c.nome}: movimento de comércio em hexágonos, concorrentes em pontos e ${m.destaques.length} lugares numerados para olhar` });
  const contorno = m.aneis.map((a) => 'M' + a.map(([x, y]) => `${(x * esc).toFixed(1)},${(y * esc).toFixed(1)}`).join('L') + 'Z').join('');
  const idRecorte = `recorte-${c.id}`;
  g.append(svg('defs', {}, svg('clipPath', { id: idRecorte }, svg('path', { d: contorno, 'clip-rule': 'evenodd' }))));
  g.append(svg('path', { d: contorno, class: 'mapa-contorno', 'fill-rule': 'evenodd' }));
  const camada = svg('g', { 'clip-path': `url(#${idRecorte})` }); // hexágono não passa da divisa do município
  g.append(camada);
  const maxMov = Math.max(1, ...m.celulas.map((x) => x.atividade));
  const s = m.lado * esc;
  const hex = (cx, cy) => Array.from({ length: 6 }, (_, k) => { const a = Math.PI / 180 * (60 * k - 30); return `${(cx + s * Math.cos(a)).toFixed(1)},${(cy + s * Math.sin(a)).toFixed(1)}`; }).join(' ');
  for (const cel of m.celulas) {
    if (!cel.atividade) continue;
    camada.append(svg('polygon', { points: hex(cel.cx * esc, cel.cy * esc), class: 'mapa-hex', 'fill-opacity': (0.12 + 0.8 * Math.log1p(cel.atividade) / Math.log1p(maxMov)).toFixed(2) },
      svg('title', {}, `${num(cel.mov)} pontos de comércio no mapa e ${num(cel.placas)} placas de loja nas fotos de rua; concorrente mais perto a ${num(cel.dist, 1)} km`)));
  }
  for (const k of m.concorrentes) g.append(svg('circle', { cx: (k.xy[0] * esc).toFixed(1), cy: (k.xy[1] * esc).toFixed(1), r: 3.5, class: 'mapa-concorrente' }, svg('title', {}, k.nome || 'concorrente')));
  // nomes dos bairros: os rótulos que não se encostam, bairro antes de povoado
  // o espaço em volta de cada lugar fica para o número e o nome da rua
  const ocupado = m.destaques.map((d) => { const x = d.cx * esc, y = d.cy * esc; return [x - 80, y - 32, x + 80, y + 16]; });
  const prioridade = { suburb: 0, quarter: 1, neighbourhood: 2, village: 3, hamlet: 4 };
  for (const l of [...(m.lugares || [])].sort((a, b) => (prioridade[a.tipo] ?? 9) - (prioridade[b.tipo] ?? 9)).slice(0, 200)) {
    const x = l.xy[0] * esc, y = l.xy[1] * esc, w = l.nome.length * 6.2, h = 13;
    const caixa = [x - w / 2, y - h, x + w / 2, y + 3];
    if (ocupado.some((o) => !(caixa[2] < o[0] || caixa[0] > o[2] || caixa[3] < o[1] || caixa[1] > o[3]))) continue;
    ocupado.push(caixa);
    g.append(svg('text', { x: x.toFixed(1), y: y.toFixed(1), 'text-anchor': 'middle', class: `mapa-bairro${l.tipo === 'village' || l.tipo === 'hamlet' ? ' mapa-povoado' : ''}` }, l.nome));
  }
  m.destaques.forEach((d, i) => {
    const x = d.cx * esc, y = d.cy * esc;
    const titulo = svg('title', {}, `Lugar ${i + 1}`);
    const bola = svg('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: 12, class: 'mapa-destaque', tabindex: '0' }, titulo);
    d.titulo = titulo;
    const irParaLista = () => document.getElementById(`lugar-${i + 1}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    bola.addEventListener('click', irParaLista);
    bola.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') irParaLista(); });
    g.append(bola);
    g.append(svg('text', { x: x.toFixed(1), y: (y + 4.5).toFixed(1), 'text-anchor': 'middle', class: 'mapa-destaque-n' }, String(i + 1)));
    // nome da rua em cima do lugar, preenchido quando o endereço chega
    d.rotulo = svg('text', { x: x.toFixed(1), y: (y - 17).toFixed(1), 'text-anchor': 'middle', class: 'mapa-lugar-nome' });
    g.append(d.rotulo);
  });

  const ruas = dados.ruas || {};
  const comFotos = Array.isArray(ruas.placas);
  const areasPlacas = m.destaques.map(() => el('div', { class: 'fotos-rua' }));
  const lista = el('ol', { class: 'radar-lugares' }, ...m.destaques.map((d, i) => {
    const fotosAqui = el('div', { class: 'fotos-rua' }), placasAqui = areasPlacas[i];
    const onde = el('strong', { class: 'lugar-endereco', texto: 'Procurando o endereço… ' });
    api(`/v1/radar/endereco?lat=${d.lat.toFixed(6)}&lon=${d.lon.toFixed(6)}`).then((e) => {
      const txt = [e.rua, e.bairro].filter(Boolean).join(', ') || 'Endereço sem nome no mapa';
      onde.textContent = txt + '. ';
      if (d.titulo) d.titulo.textContent = `Lugar ${i + 1}: ${txt}`;
      if (d.rotulo) d.rotulo.textContent = e.rua || e.bairro || '';
    }).catch(() => { onde.textContent = ''; });
    return el('li', { id: `lugar-${i + 1}` }, onde,
      el('span', { texto: `${num(d.mov)} pontos de comércio no mapa${comFotos ? `, ${num(d.placas)} placas de loja e ${num(d.anuncios)} anúncios nas fotos de rua` : ''}; concorrente mais próximo a ${Number.isFinite(d.dist) ? num(d.dist, 1) + ' km' : 'mais de ' + num(m.raioKm, 1) + ' km'}. ` }),
      el('a', { href: linkStreetView(d.lat, d.lon), target: '_blank', rel: 'noopener noreferrer', texto: 'Ver no Street View' }), ' · ',
      el('a', { href: linkMapa(d.lat, d.lon), target: '_blank', rel: 'noopener noreferrer', texto: 'Abrir no mapa' }), ' · ',
      el('a', { href: linkWaze(d.lat, d.lon), target: '_blank', rel: 'noopener noreferrer', texto: 'Ir de carro (Waze)' }),
      comFotos ? [' · ', el('button', { type: 'button', class: 'botao-link', texto: 'Ver as fotos de rua daqui', onclick: (ev) => mostrarFotos(ev.currentTarget, fotosAqui, d) }),
        ' · ', el('button', { type: 'button', class: 'botao-link', texto: 'Ler as placas daqui', onclick: (ev) => lerPlacas(ev.currentTarget, placasAqui, d, c) })] : null,
      fotosAqui, placasAqui);
  }));
  const resumoRuas = comFotos
    ? `Nas fotos de rua do Mapillary${ruas.anoMin ? ` (${ruas.anoMin === ruas.anoMax ? ruas.anoMin : `${ruas.anoMin} a ${ruas.anoMax}`})` : ''}, o reconhecimento automático achou ${num(m.placas)} placas de loja e ${num(m.anuncios)} anúncios e faixas na cidade. As placas entram na conta do movimento junto com o OpenStreetMap.${ruas.cheios ? ' Em parte do centro havia mais placas do que o Mapillary entrega de uma vez; ali a contagem é um mínimo.' : ''}`
    : ruas.semChave ? 'A leitura das fotos de rua (Mapillary) está desligada neste nó: falta a chave. O mapa usa só o OpenStreetMap.'
      : ruas.erro ? `As fotos de rua não vieram desta vez (${ruas.erro}); o mapa usa só o OpenStreetMap.` : '';

  area.replaceChildren(
    el('div', { class: 'mapa-legenda' },
      el('span', { class: 'leg leg-hex', texto: comFotos ? 'movimento: comércio no mapa e placas nas fotos de rua' : 'movimento de comércio e serviços' }),
      el('span', { class: 'leg leg-conc', texto: `${c.ramo.nome.toLowerCase()} no mapa (${num(m.concorrentes.length)})` }),
      el('span', { class: 'leg leg-dest', texto: 'lugar para olhar' })),
    el('div', { class: 'rolagem' }, g),
    m.destaques.length ? el('div', {}, el('h3', { texto: 'Lugares para olhar, do mais forte ao mais fraco' }), lista) : el('p', { class: 'miudo', texto: 'Nenhum lugar com movimento e sem concorrente por perto.' }),
    comFotos && m.destaques.length ? comparacaoPlacas(m.destaques, areasPlacas, c) : null,
    resumoRuas ? el('p', { class: comFotos ? '' : 'miudo', texto: resumoRuas }) : null,
    el('p', { class: 'miudo', texto: `O OpenStreetMap tem ${num(m.concorrentes.length)} dos ${num(c.oferta.ativos)} estabelecimentos que a Receita conta: o mapa é uma amostra. Hexágonos de ${num(m.lado * 1000)} m de lado. Dados do mapa: OpenStreetMap, ${String(dados.osmEm || '').slice(0, 10)}.` }));
}

// Fotos de rua a até 50 m do lugar, para olhar a fachada, o fluxo e o que já existe.
async function mostrarFotos(botao, area, d) {
  botao.disabled = true;
  area.replaceChildren(el('p', { class: 'miudo', texto: 'Procurando fotos…' }));
  let r;
  try { r = await api(`/v1/radar/fotos?lat=${d.lat.toFixed(6)}&lon=${d.lon.toFixed(6)}`); } catch (e) { area.replaceChildren(el('p', { class: 'aviso aviso-erro', texto: e.message })); botao.disabled = false; return; }
  area.replaceChildren(r.fotos.length
    ? el('ul', { class: 'lista-fotos' }, ...r.fotos.map((f) => el('li', {}, el('a', { href: linkMapillary(f.id), target: '_blank', rel: 'noopener noreferrer', texto: `${f.pano ? 'Foto 360°' : 'Foto'} de ${f.em ? f.em.split('-').reverse().join('/') : 'data desconhecida'}` }))))
    : el('p', { class: 'miudo', texto: 'Ninguém fotografou estas ruas no Mapillary ainda. Use o Street View.' }));
}

// Lê o texto das placas nas fotos de rua perto do lugar e conta o que existe ali.
const NOME_RAMO = {};
const nomeRamo = (id) => (NOME_RAMO[id] || id).toLowerCase();
async function carregarNomesRamos() {
  if (Object.keys(NOME_RAMO).length) return;
  try { for (const x of (await api('/v1/radar/ramos')).ramos) NOME_RAMO[x.id] = x.nome; } catch { /* fica o id */ }
}
// Pede a leitura e espera ficar pronta (o servidor lê um lugar por vez: na fila, pode levar minutos).
async function buscarPlacas(d, vivo) {
  for (let i = 0; i < 200 && vivo(); i++) {
    const r = await api(`/v1/radar/placas?lat=${d.lat.toFixed(6)}&lon=${d.lon.toFixed(6)}`);
    if (!r.processando) return r;
    await new Promise((ok) => setTimeout(ok, 4000));
  }
  return null;
}
const periodoDe = (r) => (r.anoMin ? (r.anoMin === r.anoMax ? String(r.anoMin) : `${r.anoMin} a ${r.anoMax}`) : '');
const NOTA_LEITURA = 'Leitura automática do texto das fotos (RapidOCR): só entram palavras lidas com segurança, então conta o que foi lido, não tudo o que existe. O texto lido não é guardado, só as contagens.';

function mostrarLeitura(area, r, c) {
  if (!r.lidas) { area.replaceChildren(el('p', { class: 'miudo', texto: r.placasPerto ? 'As fotos das placas daqui não puderam ser lidas.' : 'O Mapillary não marcou nenhuma placa de loja a até 200 m daqui.' })); return; }
  const periodo = periodoDe(r) ? ` de ${periodoDe(r)}` : '';
  const doRamo = r.porRamo[c.ramo.id] || 0;
  const outros = Object.entries(r.porRamo).filter(([id]) => id !== c.ramo.id).sort((a, b) => b[1] - a[1]);
  area.replaceChildren(el('div', { class: 'leitura-placas' },
    el('p', { texto: `O Mapillary marcou ${num(r.placasPerto)} placas de loja e anúncios a até 200 m daqui. Recortei as placas de ${num(r.lidas)} fotos${periodo} e consegui ler ${num(r.placasLidas)}. ${doRamo ? `${c.ramo.nome} aparece em ${num(doRamo)} dessas fotos.` : `Nenhuma placa de ${c.ramo.nome.toLowerCase()} foi lida.`}${r.aluga ? ` Aluga-se ou vende-se em ${num(r.aluga)}.` : ''}` }),
    outros.length ? el('p', { texto: 'Outros negócios nas placas: ' + outros.map(([id, n]) => `${nomeRamo(id)} (${num(n)})`).join(', ') + '.' }) : null,
    r.exemplos.length ? el('ul', { class: 'lista-fotos' }, ...r.exemplos.slice(0, 8).map((x) => el('li', {}, el('a', { href: linkMapillary(x.id), target: '_blank', rel: 'noopener noreferrer', texto: [...x.ramos.map(nomeRamo), x.aluga ? 'aluga-se' : null].filter(Boolean).join(' + ') + (x.em ? ` (${x.em.split('-').reverse().join('/')})` : '') })))) : null,
    el('p', { class: 'miudo', texto: NOTA_LEITURA })));
}

async function lerPlacas(botao, area, d, c) {
  botao.disabled = true;
  area.replaceChildren(el('p', { class: 'miudo', texto: 'Lendo as placas nas fotos de rua… (cerca de 1 minuto)' }));
  let vivo = true;
  aoSair(() => { vivo = false; });
  await carregarNomesRamos();
  let r;
  try { r = await buscarPlacas(d, () => vivo); } catch (e) { area.replaceChildren(el('p', { class: 'aviso aviso-erro', texto: e.message })); botao.disabled = false; return; }
  if (r) mostrarLeitura(area, r, c);
}

// Lê as placas de todos os lugares, um depois do outro, e compara numa tabela:
// onde o ramo já aparece nas fachadas, onde há ponto para alugar, o que mais tem.
async function lerTodosOsLugares(botao, area, destaques, areasDosLugares, c) {
  botao.disabled = true;
  let vivo = true;
  aoSair(() => { vivo = false; });
  await carregarNomesRamos();
  const linhas = destaques.map(() => null);
  const desenhar = (lendo) => {
    const prontas = linhas.filter(Boolean).length;
    const corpo = destaques.map((d, i) => {
      const r = linhas[i];
      if (!r) return el('tr', {}, el('td', { texto: String(i + 1) }), el('td', { colspan: '6', class: 'miudo', texto: i === lendo ? 'lendo…' : 'na fila' }));
      if (r.erro) return el('tr', {}, el('td', { texto: String(i + 1) }), el('td', { colspan: '6', class: 'miudo', texto: r.erro }));
      const outros = Object.entries(r.porRamo).filter(([id]) => id !== c.ramo.id).sort((a, b) => b[1] - a[1]).slice(0, 3);
      return el('tr', {},
        el('td', { texto: String(i + 1) }),
        el('td', { class: 'num', texto: num(r.placasPerto) }),
        el('td', { class: 'num', texto: num(r.placasLidas || 0) }),
        el('td', { class: 'num', texto: num(r.porRamo[c.ramo.id] || 0) }),
        el('td', { class: 'num', texto: num(r.aluga || 0) }),
        el('td', { texto: outros.length ? outros.map(([id, n]) => `${nomeRamo(id)} (${num(n)})`).join(', ') : '—' }),
        el('td', { texto: periodoDe(r) || '—' }));
    });
    const terminou = prontas === destaques.length;
    const comRamo = linhas.filter((r) => r && !r.erro && r.porRamo[c.ramo.id]).length;
    const comAluga = linhas.map((r, i) => (r && r.aluga ? i + 1 : null)).filter(Boolean);
    area.replaceChildren(...[
      terminou ? null : el('p', { class: 'miudo', texto: `Lendo ${num(prontas + 1)} de ${num(destaques.length)}. Cada lugar leva cerca de 1 minuto na primeira vez; depois fica guardado por 90 dias.` }),
      el('div', { class: 'rolagem' }, el('table', {},
        el('thead', {}, el('tr', {}, ...['Lugar', 'Placas marcadas', 'Placas lidas', c.ramo.nome, 'Aluga-se', 'Outros negócios lidos', 'Fotos de'].map((t) => el('th', { texto: t })))),
        el('tbody', {}, ...corpo))),
      terminou ? el('p', { texto: `${c.ramo.nome} apareceu nas placas de ${num(comRamo)} dos ${num(destaques.length)} lugares.${comAluga.length ? ` Há placa de aluga-se ou vende-se ${comAluga.length === 1 ? 'no lugar' : 'nos lugares'} ${comAluga.join(', ')}: vale olhar as fotos, pode ser ponto disponível.` : ' Nenhuma placa de aluga-se foi lida.'} Um lugar sem placa do ramo e com movimento é o que o Radar procura; confira na rua antes de decidir.` }) : null,
      terminou ? el('p', { class: 'miudo', texto: NOTA_LEITURA }) : null].filter(Boolean));
  };
  for (let i = 0; i < destaques.length && vivo; i++) {
    desenhar(i);
    try { linhas[i] = (await buscarPlacas(destaques[i], () => vivo)) || { erro: 'demorou demais; tente de novo' }; } catch (e) { linhas[i] = { erro: e.message }; }
    if (!linhas[i].erro && areasDosLugares[i]) mostrarLeitura(areasDosLugares[i], linhas[i], c);
  }
  if (vivo) desenhar(-1);
  botao.disabled = false;
}

function blocoInteresse(c, ramos) {
  const it = c.interesse;
  if (!it.ramos) {
    return el('section', { class: 'painel' }, el('h2', { texto: 'O que as pessoas daqui procuram' }),
      el('p', { texto: `Ainda não dá para mostrar: ${num(it.doadores)} de ${num(it.minimo)} pessoas desta cidade doaram o seu interesse local. Abaixo de ${it.minimo}, uma doação poderia ser reconhecida.` }),
      el('p', {}, 'Para doar, abra o ', el('a', { href: '#/espelho', texto: 'Espelho' }), ', leia os seus dados e use "Doar o seu interesse local". Sai só uma contagem por ramo.'));
  }
  const nome = Object.fromEntries(ramos.map((r) => [r.id, r.nome]));
  const lista = Object.entries(it.ramos).filter(([, v]) => v.pessoas).sort((a, b) => b[1].parcela - a[1].parcela);
  const meu = it.ramos[c.ramo.id];
  return el('section', { class: 'painel' }, el('h2', { texto: 'O que as pessoas daqui procuram' }),
    el('p', { texto: `${num(meu.pessoas)} de ${num(it.doadores)} pessoas que doaram (${pct(meu.parcela)}) mostraram interesse por ${c.ramo.nome.toLowerCase()}, em média ${num(meu.porPessoaMes, 1)} pesquisas ou visitas por mês, e viram ${num(meu.anunciosPorPessoaMes, 1)} anúncios do ramo por mês.` }),
    barras(lista.map(([r, v]) => ({ rotulo: nome[r] || r, valor: v.parcela })), { formato: pct }));
}
