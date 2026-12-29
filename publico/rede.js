// Radar de acesso às redes: o que as pessoas de cada região fazem na internet,
// somando as doações do Espelho. Mapa do Brasil por estado e do estado por município,
// um indicador por vez, painel da região clicada e busca por palavra.
import { el, svg, api, num, pct, barras, tabela, verTabela, quantosDoaram } from './comum.js';
import { topoDePagina } from './paginas.js';
import { PLATAFORMAS, TIPOS, CONTEUDOS, ASSUNTOS } from '/js/rede-resumo.mjs';

const UFS = 'AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO'.split(' ');
const NOME_UF = { AC: 'Acre', AL: 'Alagoas', AM: 'Amazonas', AP: 'Amapá', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MG: 'Minas Gerais', MS: 'Mato Grosso do Sul', MT: 'Mato Grosso', PA: 'Pará', PB: 'Paraíba', PE: 'Pernambuco', PI: 'Piauí', PR: 'Paraná', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RO: 'Rondônia', RR: 'Roraima', RS: 'Rio Grande do Sul', SC: 'Santa Catarina', SE: 'Sergipe', SP: 'São Paulo', TO: 'Tocantins' };

// Indicadores: grupo, chave e o que se lê no mapa.
const INDICADORES = [
  ...Object.entries(ASSUNTOS).map(([k, n]) => ({ id: `assuntos.${k}`, grupo: 'Assunto pesquisado ou assistido', nome: n, campo: 'taxa', texto: (v) => `${num(Math.round(v * 1000) / 10, 1)} a cada 100 acessos` })),
  ...Object.entries(PLATAFORMAS).map(([k, n]) => ({ id: `plataformas.${k}`, grupo: 'Plataforma', nome: n, campo: 'parcela', texto: (v) => `${pct(v)} do uso` })),
  ...Object.entries(TIPOS).map(([k, n]) => ({ id: `tipos.${k}`, grupo: 'Tipo de acesso', nome: n, campo: 'parcela', texto: (v) => `${pct(v)} do acesso` })),
  ...Object.entries(CONTEUDOS).map(([k, n]) => ({ id: `conteudos.${k}`, grupo: 'Conteúdo dos sites', nome: n, campo: 'parcela', texto: (v) => `${pct(v)} das visitas` })),
];
const IND = Object.fromEntries(INDICADORES.map((i) => [i.id, i]));
const valorDe = (reg, ind) => { if (!reg || reg.pessoas == null || !reg.plataformas) return null; const [g, k] = ind.id.split('.'); return reg[g]?.[k]?.[ind.campo] ?? 0; };

const malhas = {};
const nomesMun = {};

export async function montar(raiz, _resto, params) {
  const nivel = UFS.includes(params.uf) ? 'uf' : 'brasil';
  const uf = nivel === 'uf' ? params.uf : null;
  const ind = IND[params.ind] || IND['assuntos.politica'];
  const exemplo = params.exemplo === '1';
  const palavra = params.palavra || '';
  const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
  const de = MES.test(params.de || '') ? params.de : '', ate = MES.test(params.ate || '') ? params.ate : '';
  const ir = (mudar) => {
    const q = new URLSearchParams({ ...(uf ? { uf } : {}), ind: ind.id, ...(de ? { de } : {}), ...(ate ? { ate } : {}), ...(exemplo ? { exemplo: '1' } : {}), ...(palavra ? { palavra } : {}), ...mudar });
    for (const [k, v] of [...q]) if (v === '' || v == null) q.delete(k);
    location.hash = `#/rede?${q}`;
  };

  const selUf = el('select', { id: 'rede-uf' }, el('option', { value: '', texto: 'Brasil (por estado)' }), ...UFS.map((u) => el('option', { value: u, texto: `${NOME_UF[u]} (por cidade)` })));
  selUf.value = uf || '';
  selUf.addEventListener('change', () => ir({ uf: selUf.value }));
  const selInd = el('select', { id: 'rede-ind' }, ...[...new Set(INDICADORES.map((i) => i.grupo))].map((g) => el('optgroup', { label: g }, ...INDICADORES.filter((i) => i.grupo === g).map((i) => el('option', { value: i.id, texto: i.nome })))));
  selInd.value = ind.id;
  selInd.addEventListener('change', () => ir({ ind: selInd.value, palavra: '' }));
  const busca = el('input', { type: 'search', id: 'rede-palavra', placeholder: 'ex.: eleição, emprego, dengue', value: palavra, maxlength: '24' });
  const formBusca = el('form', { class: 'rede-busca' }, el('label', {}, 'Procurar uma palavra ', busca), el('button', { type: 'submit', class: 'botao-secundario', texto: 'Procurar' }));
  formBusca.addEventListener('submit', (ev) => { ev.preventDefault(); ir({ palavra: busca.value.trim() }); });

  const caixaPeriodo = el('div', { class: 'rede-periodo' });
  const area = el('div', { class: 'rede-area' }, el('p', { class: 'aviso aviso-info', texto: 'Somando as doações…' }));
  raiz.replaceChildren(
    topoDePagina('Radar de acesso às redes', 'O que as pessoas de cada região fazem na internet: em que plataforma, de que jeito (pesquisando, assistindo, navegando), que tipo de conteúdo e que assuntos procuram, como política, saúde, religião e emprego. Tudo vem de quem doou o próprio resumo pelo Espelho, só em contagem, e cada região só aparece com 5 ou mais pessoas.'),
    el('div', { class: 'faixa' },
      exemplo ? el('p', { class: 'aviso aviso-erro', texto: 'Dados de exemplo, sorteados para mostrar a tela. Não representam ninguém.' }) : null,
      el('div', { class: 'radar-form rede-form' }, el('label', {}, 'Onde', selUf), el('label', {}, 'O que medir', selInd)),
      caixaPeriodo,
      formBusca,
      area));

  let r, achou = null;
  try {
    const sfx = exemplo ? '&exemplo=1' : '';
    [r, achou] = await Promise.all([
      api(`/v1/rede/regioes?nivel=${nivel}${uf ? `&uf=${uf}` : ''}${de ? `&de=${de}` : ''}${ate ? `&ate=${ate}` : ''}${sfx}`),
      palavra ? api(`/v1/rede/palavra?q=${encodeURIComponent(palavra)}${sfx}`).catch((e) => ({ erro: e.message })) : null,
    ]);
    if (nivel === 'uf') nomesMun[uf] ||= Object.fromEntries((await api(`/v1/radar/municipios?uf=${uf}`)).municipios.map((m) => [m.id, m.nome]));
  } catch (e) { area.replaceChildren(el('p', { class: 'aviso aviso-erro', texto: e.message })); return; }

  // período: meses que existem nas doações
  if (r.meses.length) {
    const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    const rot = (m) => `${MESES[+m.slice(5) - 1]}/${m.slice(0, 4)}`;
    const opcoes = (sel) => r.meses.map((m) => { const o = el('option', { value: m, texto: rot(m) }); if (m === sel) o.selected = true; return o; });
    const selDe = el('select', { id: 'rede-de' }, ...opcoes(de || r.meses[0]));
    const selAte = el('select', { id: 'rede-ate' }, ...opcoes(ate || r.meses.at(-1)));
    const aplicar = (a, b) => { if (a > b) [a, b] = [b, a]; ir(a === r.meses[0] && b === r.meses.at(-1) ? { de: '', ate: '' } : { de: a, ate: b }); };
    selDe.addEventListener('change', () => aplicar(selDe.value, selAte.value));
    selAte.addEventListener('change', () => aplicar(selDe.value, selAte.value));
    const ult = r.meses.at(-1), anos = [...new Set(r.meses.map((m) => m.slice(0, 4)))];
    const menos = (m, n) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 - n, 1)); return d.toISOString().slice(0, 7); };
    const atalho = (t, a, b) => el('button', { type: 'button', class: 'botao-link', texto: t, onclick: () => aplicar(a < r.meses[0] ? r.meses[0] : a, b) });
    caixaPeriodo.replaceChildren(
      el('div', { class: 'periodo-campos' }, el('label', {}, 'De ', selDe), el('label', {}, 'Até ', selAte)),
      el('p', { class: 'periodo-atalhos' }, 'Período: ', ...[atalho('tudo', r.meses[0], ult), atalho('último mês', ult, ult), atalho('últimos 3 meses', menos(ult, 2), ult), atalho('últimos 12 meses', menos(ult, 11), ult),
        ...anos.map((y) => atalho(y, `${y}-01`, r.meses.filter((m) => m.startsWith(y)).at(-1)))].flatMap((b, i) => (i ? [' · ', b] : [b]))));
  }
  const textoPeriodo = de || ate ? ` de ${de || r.meses[0]} a ${ate || r.meses.at(-1)}`.replace(/(\d{4})-(\d{2})/g, '$2/$1') : '';
  const nomeDe = (id) => (nivel === 'uf' ? nomesMun[uf]?.[id] || id : NOME_UF[id] || id);
  const onde = nivel === 'uf' ? NOME_UF[uf] : 'Brasil';
  const total = r.total;
  const comDados = Object.entries(r.regioes).filter(([, v]) => v.plataformas);
  const vazio = (total.pessoas || 0) < r.minimo;

  if (vazio && !exemplo) {
    area.replaceChildren(el('section', { class: 'painel' },
      el('h2', { texto: `Ainda faltam doações ${nivel === 'uf' ? `em ${onde}` : 'no Brasil'}` }),
      el('p', { texto: `Até agora ${quantosDoaram(total.pessoas)}${nivel === 'uf' ? ` em ${onde}` : ''}. O mapa começa a aparecer com ${r.minimo}. Para doar: abra o Espelho, carregue os seus dados e, no fim da página, escolha a sua cidade em "Doar seus hábitos para o Radar de acesso".` }),
      el('div', { class: 'acoes' },
        el('a', { class: 'botao', href: '#/espelho', texto: 'Abrir o Espelho e doar' }),
        el('button', { type: 'button', class: 'botao-secundario', texto: 'Ver a tela com dados de exemplo', onclick: () => ir({ exemplo: '1' }) }))));
    return;
  }

  // mapa
  const painelRegiao = el('div', { class: 'rede-regiao' });
  const abrirRegiao = (id) => {
    const reg = r.regioes[id];
    if (nivel === 'brasil' && reg) { ir({ uf: id }); return; }
    painelRegiao.replaceChildren(detalhe(nomeDe(id), reg, r.minimo));
    painelRegiao.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const achouAlgo = achou && !achou.erro && achou.brasil;
  const valores = achouAlgo
    ? Object.fromEntries(Object.entries(nivel === 'uf' ? achou.municipios : achou.ufs).filter(([k]) => nivel === 'brasil' || nomesMun[uf]?.[k]).map(([k, v]) => [k, v.parcela]))
    : Object.fromEntries(comDados.map(([k, v]) => [k, valorDe(v, ind)]));
  const titulo = achouAlgo ? `Onde aparece "${achou.palavra}"` : `${ind.nome}: ${ind.grupo.toLowerCase()}${textoPeriodo}`;
  const textoValor = achouAlgo ? (v) => `${pct(v)} das pessoas pesquisaram` : ind.texto;
  const areaMapa = el('div', { class: 'mapa-uf-area' }, el('p', { class: 'miudo', texto: 'Desenhando o mapa…' }));
  desenharMapa(areaMapa, nivel, uf, valores, r.regioes, nomeDe, textoValor, abrirRegiao, r.minimo);

  const ranking = Object.entries(valores).filter(([, v]) => v != null).sort((a, b) => b[1] - a[1]);
  area.replaceChildren(
    el('section', { class: 'painel' },
      el('h2', { texto: titulo }),
      achou?.erro ? el('p', { class: 'aviso aviso-erro', texto: achou.erro }) : null,
      achouAlgo ? el('p', {}, el('a', { href: '#', texto: `Voltar ao mapa de ${ind.nome}`, onclick: (ev) => { ev.preventDefault(); ir({ palavra: '' }); } })) : null,
      achouAlgo ? el('p', { texto: `No Brasil, ${pct(achou.brasil.parcela)} de quem doou pesquisou "${achou.palavra}"${achou.parecidas.some((p) => p !== achou.palavra) ? ` ou palavras que começam assim (${achou.parecidas.join(', ')})` : ''}: ${num(achou.brasil.pessoas)} pessoas. A região só aparece quando 5 ou mais pessoas de lá a pesquisaram.` }) : null,
      achou && !achou.erro && !achou.brasil ? el('div', { class: 'aviso aviso-info' },
        el('p', { texto: `"${achou.palavra}" ainda não foi pesquisada por 5 ou mais pessoas que doaram. Abaixo, o mapa de ${ind.nome}.` }),
        achou.sugestoes.length ? el('p', {}, 'Palavras que já aparecem: ', ...achou.sugestoes.flatMap((p, i) => [i ? ' ' : '', el('a', { href: '#', class: 'etiqueta', texto: p, onclick: (ev) => { ev.preventDefault(); ir({ palavra: p }); } })])) : null) : null,
      el('p', { class: 'miudo', texto: `${num(total.pessoas || 0)} pessoas doaram ${nivel === 'uf' ? `em ${onde}` : 'no Brasil'}; ${num(comDados.length)} ${nivel === 'uf' ? 'cidades' : 'estados'} já têm 5 ou mais. Clique ${nivel === 'brasil' ? 'num estado para ver as cidades dele' : 'numa cidade para ver o retrato dela'}.` }),
      areaMapa,
      ranking.length ? el('h3', { texto: `${nivel === 'uf' ? 'Cidades' : 'Estados'} do maior para o menor` }) : null,
      ranking.length ? barras(ranking.slice(0, 15).map(([k, v]) => ({ rotulo: nomeDe(k), valor: Math.round(v * 1000) / 10 })), { formato: (n) => `${num(n)}%` }) : null,
      ranking.length ? verTabela(tabela([nivel === 'uf' ? 'Cidade' : 'Estado', 'Valor', 'Pessoas'], ranking.map(([k, v]) => [nomeDe(k), textoValor(v), num(r.regioes[k]?.pessoas || 0)]))) : null,
      nivel === 'uf' ? el('p', {}, el('a', { href: `#/rede?ind=${ind.id}${exemplo ? '&exemplo=1' : ''}`, texto: 'Voltar ao Brasil' })) : null),
    painelRegiao,
    detalhe(nivel === 'uf' ? `${onde} (o estado todo)` : 'Brasil (todos os que doaram)', total, r.minimo),
    el('p', { class: 'miudo', texto: 'Período: vale para plataformas, tipo de acesso, conteúdo e assuntos. A hora do dia e as palavras pesquisadas não têm mês na doação e contam o período todo de cada pessoa.' }),
    el('p', { class: 'miudo', texto: 'Como ler: cada pessoa pesa igual, quem usa muito não puxa a média sozinho. "Assunto" conta quem tocou no assunto em pesquisa, vídeo ou site, sem dizer o lado: política é "pesquisou sobre política", não a favor ou contra ninguém. Saúde, religião, política e vida sexual são dados sensíveis pela LGPD, por isso só aparecem somados e com o mínimo de 5 pessoas.' }));
}

function desenharMapa(area, nivel, uf, valores, regioes, nomeDe, textoValor, abrir, minimo) {
  const carregar = nivel === 'uf'
    ? (malhas[uf] ||= api(`/v1/radar/malha-uf?uf=${uf}`).then((g) => g.municipios))
    : (malhas.BR ||= api('/v1/radar/malha-br').then((g) => g.ufs));
  carregar.then((formas) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const aneis = (m) => (m.tipo === 'MultiPolygon' ? m.coords.flat() : m.coords);
    for (const m of formas) for (const a of aneis(m)) for (const [lo, la] of a) { x0 = Math.min(x0, lo); x1 = Math.max(x1, lo); y0 = Math.min(y0, la); y1 = Math.max(y1, la); }
    const k = Math.cos(((y0 + y1) / 2) * Math.PI / 180);
    const W = 720, esc = W / ((x1 - x0) * k), H = Math.max(200, (y1 - y0) * esc);
    const pt = ([lo, la]) => `${((lo - x0) * k * esc).toFixed(1)},${((y1 - la) * esc).toFixed(1)}`;
    const lista = Object.values(valores).filter((v) => v != null);
    const max = Math.max(...lista, 1e-9), min = Math.min(...lista, max);
    const faixa = (v) => (max === min ? 3 : Math.min(4, Math.floor(((v - min) / (max - min)) * 5)));
    const g = svg('svg', { viewBox: `0 0 ${W} ${H.toFixed(0)}`, class: 'mapa-uf mapa-rede', role: 'img', 'aria-label': `Mapa ${nivel === 'uf' ? `de ${uf} por cidade` : 'do Brasil por estado'}` });
    for (const m of formas) {
      const v = valores[m.id], reg = regioes[m.id];
      const classe = v != null ? `rede-f${faixa(v)}` : reg ? 'rede-pouco' : 'rede-nada';
      const dica = v != null ? `${nomeDe(m.id)}: ${textoValor(v)} (${num(reg?.pessoas || 0)} pessoas)` : reg ? `${nomeDe(m.id)}: ${quantosDoaram(reg.pessoas)}; o mapa mostra a partir de ${num(minimo)}` : `${nomeDe(m.id)}: ninguém doou ainda`;
      const c = svg('path', { d: aneis(m).map((a) => 'M' + a.map(pt).join('L') + 'Z').join(''), class: `uf-mun ${classe}`, 'fill-rule': 'evenodd' }, svg('title', {}, dica));
      if (reg && (nivel === 'brasil' || reg.plataformas)) {
        c.setAttribute('tabindex', '0');
        c.addEventListener('click', () => abrir(m.id));
        c.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') abrir(m.id); });
      }
      g.append(c);
    }
    const leg = (cls, t) => el('span', { class: `leg leg-${cls}`, texto: t });
    area.replaceChildren(
      el('div', { class: 'mapa-legenda' },
        leg('rede-f0', lista.length ? `menos (${textoValor(min)})` : 'menos'), leg('rede-f2', 'meio'), leg('rede-f4', lista.length ? `mais (${textoValor(max)})` : 'mais'),
        leg('rede-pouco', 'menos de 5 pessoas'), leg('rede-nada', 'ninguém doou')),
      el('div', { class: 'rolagem' }, g),
      el('p', { class: 'miudo', texto: 'Passe o mouse para ver o número; cor mais escura, mais. Contornos: IBGE.' }));
  }).catch((e) => area.replaceChildren(el('p', { class: 'miudo', texto: `O mapa não veio (${e.message}).` })));
}

function detalhe(nome, reg, minimo) {
  if (!reg?.plataformas) {
    return el('section', { class: 'painel' }, el('h2', { texto: nome }), el('p', { texto: `Aqui ${quantosDoaram(reg?.pessoas)}; os números aparecem a partir de ${minimo}.` }));
  }
  const bloco = (titulo, obj, nomes, campo, fmt) => {
    const linhas = Object.entries(obj).filter(([, v]) => v[campo] > 0).sort((a, b) => b[1][campo] - a[1][campo]);
    return linhas.length ? el('div', { class: 'rede-bloco' }, el('h3', { texto: titulo }), barras(linhas.map(([k, v]) => ({ rotulo: nomes[k], valor: Math.round(v[campo] * 1000) / 10 })), { formato: fmt })) : null;
  };
  const pc = (n) => `${num(n, 1)}%`;
  const horas = reg.horas.map((v, h) => ({ rotulo: `${h}h`, valor: Math.round(v * 1000) / 10 }));
  const pico = reg.horas.indexOf(Math.max(...reg.horas));
  return el('section', { class: 'painel rede-detalhe' },
    el('h2', { texto: nome }),
    el('p', { texto: `${num(reg.pessoas)} pessoas doaram. Horário de mais uso: perto das ${pico}h.` }),
    el('div', { class: 'rede-grade' },
      bloco('Plataformas (parte do uso)', reg.plataformas, PLATAFORMAS, 'parcela', pc),
      bloco('Tipo de acesso (média)', reg.tipos, TIPOS, 'parcela', pc),
      bloco('Conteúdo dos sites visitados', reg.conteudos, CONTEUDOS, 'parcela', pc),
      bloco('Assuntos (a cada 100 acessos)', reg.assuntos, ASSUNTOS, 'taxa', (n) => num(n, 1))),
    el('h3', { texto: 'Hora do dia (parte do uso)' }),
    graficoHoras(reg.horas),
    verTabela(tabela(['Hora', 'Parte do uso'], horas.map((h) => [h.rotulo, pc(h.valor)]))),
    reg.palavras.length
      ? el('div', {}, el('h3', { texto: 'Palavras mais pesquisadas (5 ou mais pessoas)' }),
        el('p', { class: 'rede-palavras' }, ...reg.palavras.flatMap((p, i) => [i ? ' ' : '', el('a', { href: `${location.hash.replace(/&?palavra=[^&]*/, '')}&palavra=${encodeURIComponent(p.palavra)}`, class: 'etiqueta', texto: `${p.palavra} (${pct(p.pessoas)})` })])))
      : el('p', { class: 'miudo', texto: 'Nenhuma palavra pesquisada por 5 ou mais pessoas daqui.' }));
}

// 24 colunas finas, uma por hora; rótulo a cada 3 horas.
function graficoHoras(horas) {
  const W = 720, H = 140, B = 22, larg = W / 24, max = Math.max(...horas, 1e-9);
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'rede-horas', role: 'img', 'aria-label': `Uso por hora do dia; mais uso perto das ${horas.indexOf(max)}h` });
  g.append(svg('line', { x1: 0, x2: W, y1: H - B, y2: H - B, class: 'rede-horas-eixo' }));
  horas.forEach((v, h) => {
    const alt = Math.max(v > 0 ? 2 : 0, ((H - B - 8) * v) / max);
    g.append(svg('rect', { x: (h * larg + 2).toFixed(1), y: (H - B - alt).toFixed(1), width: (larg - 4).toFixed(1), height: alt.toFixed(1), rx: 3, class: 'rede-horas-barra' },
      svg('title', {}, `${h}h: ${num(Math.round(v * 1000) / 10)}% do uso`)));
    if (h % 3 === 0) g.append(svg('text', { x: (h * larg + larg / 2).toFixed(1), y: H - 6, 'text-anchor': 'middle', class: 'qc-rotulo' }, `${h}h`));
  });
  return el('div', { class: 'rolagem' }, g);
}
