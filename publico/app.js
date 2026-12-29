// Roteador por âncora (#/espelho, #/rodada/<código>…) e a página inicial.
import { el, svg, api, pct, num, $ } from './comum.js';
import { criarCeu, fraseDoCeu, legendaDoCeu } from './ceu.js';
import { rbo, jaccardTopo } from '/js/analise.mjs';

const PAGINAS = {
  espelho: () => import('./espelho.js'),
  radar: () => import('./radar.js'),
  rede: () => import('./rede.js'),
  rodadas: () => import('./rodadas.js'),
  rodada: () => import('./rodadas.js'),
  notas: () => import('./notas.js'),
  verificar: () => import('./verificar.js'),
  sobre: () => import('./paginas.js').then((m) => ({ montar: m.sobre })),
  formacao: () => import('./paginas.js').then((m) => ({ montar: m.formacao })),
  faq: () => import('./paginas.js').then((m) => ({ montar: m.faq })),
  apoiar: () => import('./paginas.js').then((m) => ({ montar: m.apoiar })),
  privacidade: () => import('./paginas.js').then((m) => ({ montar: m.privacidade })),
  instalar: () => import('./paginas.js').then((m) => ({ montar: m.instalar })),
  participar: () => import('./paginas.js').then((m) => ({ montar: m.participar })),
};
const SECOES_DO_INICIO = { ferramentas: 'ferramentas', areas: 'areas' };

const paradas = []; // o que a página anterior deixou rodando (relógios, consultas)
export const aoSair = (fn) => paradas.push(fn);

async function rotear() {
  for (const f of paradas.splice(0)) f();
  const [caminho, busca = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const [nome, ...resto] = caminho.split('/');
  const params = Object.fromEntries(new URLSearchParams(busca));
  const raiz = $('#vista');
  for (const a of document.querySelectorAll('#menu a')) {
    const alvo = a.getAttribute('href').slice(2);
    a.toggleAttribute('aria-current', alvo === nome || (nome === 'rodada' && alvo === 'rodadas'));
  }
  fecharMenu();
  document.body.dataset.pagina = PAGINAS[nome] ? nome : 'inicio';
  raiz.replaceChildren();
  try {
    if (PAGINAS[nome]) {
      const alvo = await (await PAGINAS[nome]()).montar(raiz, resto, params);
      // Quem pediu uma análise cai direto na resposta, não no formulário.
      if (alvo instanceof Element) alvo.scrollIntoView({ block: 'start' }); else window.scrollTo(0, 0);
      $('#conteudo').focus({ preventScroll: true });
    } else {
      await inicio(raiz);
      const secao = SECOES_DO_INICIO[nome] && document.getElementById(SECOES_DO_INICIO[nome]);
      if (secao) secao.scrollIntoView(); else window.scrollTo(0, 0);
    }
  } catch (e) {
    // Arquivo que não veio quase sempre é sessão vencida: o nó fechado responde 401
    // e o navegador só diz "Failed to fetch". Confere e manda para a tela de entrar.
    try { if ((await fetch('/v1/sessao', { cache: 'no-store' })).status === 401) { location.replace('/entrar'); return; } } catch { /* sem rede: mostra o aviso */ }
    raiz.replaceChildren(el('div', { class: 'faixa' }, el('p', { class: 'aviso aviso-erro', texto: `Esta página não carregou: ${e.message}. Recarregue para tentar de novo.` })));
  }
}

// ---------- menu no celular ----------
const botaoMenu = $('.menu-botao');
function fecharMenu() { botaoMenu.setAttribute('aria-expanded', 'false'); $('#menu').classList.remove('aberto'); }
botaoMenu.addEventListener('click', () => {
  const abrir = botaoMenu.getAttribute('aria-expanded') !== 'true';
  botaoMenu.setAttribute('aria-expanded', String(abrir));
  $('#menu').classList.toggle('aberto', abrir);
});

// ---------- capa: o par de feeds ----------
// Duas pessoas fazem a mesma busca. `personalizacao` (0 a 1) diz quanto a
// segunda lista se afasta da primeira. A semelhança é a mesma conta (RBO) dos
// relatórios de verdade.
const ACERVO = 'ABCDEFGHJKLMNPQRSTUVWXYZ'.split('');
const N = 8;

function sortearPar(personalizacao, semente) {
  let s = semente;
  const aleat = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pool = [...ACERVO];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(aleat() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const a = pool.slice(0, N), reserva = pool.slice(N);
  let b = [...a];
  for (let k = 0; k < Math.round(personalizacao * N * 1.2); k++) {
    const i = Math.floor(aleat() * N);
    if (aleat() < 0.5 && reserva.length) b[i] = reserva.shift();
    else { const j = Math.floor(aleat() * N); [b[i], b[j]] = [b[j], b[i]]; }
  }
  b = [...new Set(b)];
  while (b.length < N) b.push(reserva.shift());
  // O anúncio é um item como os outros: onde ele aparecer, nas duas listas, é anúncio.
  const anuncio = a[2 + Math.floor(aleat() * 3)];
  return { a: a.map((id) => ({ id, anuncio: id === anuncio })), b: b.map((id) => ({ id, anuncio: id === anuncio })) };
}

function desenharPar(par) {
  const lin = 40, larg = 190, colB = 330, alto = 34 + N * lin;
  const g = svg('svg', { viewBox: `-26 0 ${colB + larg + 30} ${alto}`, class: 'par', role: 'img', 'aria-label': 'Duas listas de resultados para a mesma busca, ligadas onde o item é o mesmo' });
  g.append(svg('text', { x: 0, y: 14, class: 'par-titulo' }, 'Pessoa 1'), svg('text', { x: colB, y: 14, class: 'par-titulo' }, 'Pessoa 2'));
  const y = (i) => 28 + i * lin;
  const posB = new Map(par.b.map((x, i) => [x.id, i]));
  par.a.forEach((x, i) => {
    if (!posB.has(x.id)) return;
    const y1 = y(i) + 15, y2 = y(posB.get(x.id)) + 15;
    g.append(svg('path', { d: `M${larg},${y1} C${larg + 70},${y1} ${colB - 70},${y2} ${colB},${y2}`, class: 'ligacao' + (i === posB.get(x.id) ? ' igual' : '') }));
  });
  const lado = (lista, x0, outra) => lista.forEach((x, i) => {
    const grupo = svg('g', { class: 'item' + (outra.has(x.id) ? ' comum' : ' so-um') + (x.anuncio ? ' anuncio' : '') });
    grupo.append(svg('text', { x: x0 - 8, y: y(i) + 20, class: 'pos', 'text-anchor': 'end' }, String(i + 1)));
    grupo.append(svg('rect', { x: x0, y: y(i), width: larg, height: 30, rx: 5, class: 'caixa' }));
    grupo.append(svg('text', { x: x0 + 12, y: y(i) + 20, class: 'rotulo' }, x.anuncio ? `Anúncio ${x.id}` : `Vídeo ${x.id}`));
    g.append(grupo);
  });
  lado(par.a, 0, new Set(par.b.map((x) => x.id)));
  lado(par.b, colB, new Set(par.a.map((x) => x.id)));
  return g;
}

async function capa() {
  const ceu = criarCeu({ aoEscolher: (id) => { location.hash = `#/radar?municipio=${id}&ramo=${frase.escolha.value}`; } });
  aoSair(() => ceu.fechar());
  const { ramos } = await api('/v1/radar/ramos').catch(() => ({ ramos: [] }));
  const frase = fraseDoCeu(ceu, ramos, 'padaria');
  frase.mostrar();
  return el('section', { class: 'capa' },
    el('div', { class: 'capa-dentro' },
      el('div', { class: 'capa-texto' },
        el('h1', {}, el('span', { texto: 'O que falta na sua cidade.' }), ' ', el('span', { texto: 'O que muda no seu feed.' })),
        el('p', { class: 'capa-lead', texto: 'O Observatório conta o que existe em cada cidade do Brasil e compara o que cada pessoa recebe na tela. São dados abertos, ninguém é identificado, e você mesmo pode refazer as contas.' }),
        el('div', { class: 'acoes' },
          el('a', { class: 'botao-claro', href: '#/radar', texto: 'Analisar a minha cidade' }),
          el('a', { class: 'botao-contorno', href: '#/instalar', texto: 'Comparar o meu feed' }))),
      el('div', { class: 'capa-mapa' }, frase.raiz, ceu.raiz, legendaDoCeu(),
        el('p', { class: 'capa-nota', texto: 'Cada luz é uma cidade. Conta feita com a base aberta do CNPJ, a população e a renda do IBGE.' }))));
}

// ---------- os dois feeds, lado a lado ----------
function doisFeeds() {
  let personalizacao = 0.45, semente = 11;
  const figura = el('div', { class: 'capa-figura' });
  const numero = el('span', { class: 'capa-numero' });
  const explica = el('span', { class: 'capa-explica' });
  const regua = el('input', { type: 'range', min: 0, max: 100, value: 45, id: 'regua' });
  const atualizar = () => {
    const par = sortearPar(personalizacao, semente);
    const ids = (l) => l.map((x) => x.id);
    figura.replaceChildren(desenharPar(par));
    numero.textContent = pct(rbo(ids(par.a), ids(par.b)));
    explica.textContent = ` de semelhança entre as duas listas. ${Math.round(jaccardTopo(ids(par.a), ids(par.b)) * 100)}% dos itens aparecem nas duas, mas a ordem pesa: o topo vale mais, porque é o que quase todo mundo vê.`;
  };
  regua.addEventListener('input', () => { personalizacao = regua.value / 100; atualizar(); });
  atualizar();
  return el('section', { class: 'feeds', 'aria-labelledby': 'feeds-t' },
    el('div', { class: 'feeds-dentro' },
      el('div', { class: 'feeds-texto' },
        el('h2', { id: 'feeds-t', texto: 'Duas pessoas buscam a mesma coisa. Recebem a mesma lista?' }),
        el('p', { texto: 'O algoritmo decide, para cada pessoa, o que aparece e em que ordem. Aqui um grupo faz a mesma busca na mesma hora, e o Observatório mede três coisas: quanto as listas se parecem, onde entram os anúncios e quais canais somem para alguns.' }),
        el('div', { class: 'acoes' },
          el('a', { class: 'botao-noite', href: '#/rodadas', texto: 'Criar uma rodada' }),
          el('a', { class: 'link-noite', href: '#/espelho', texto: 'Ver o que o Google sabe de mim' }))),
      el('figure', { class: 'capa-demo' },
        figura,
        el('figcaption', { 'aria-live': 'polite' }, numero, explica),
        el('div', { class: 'capa-controle' },
          el('label', { for: 'regua', texto: 'Quanto o algoritmo personaliza' }),
          regua,
          el('button', { type: 'button', class: 'botao-texto', texto: 'Sortear outro par', onclick: () => { semente = (semente * 7919 + 17) % 2147483647; atualizar(); } })),
        el('p', { class: 'capa-nota', texto: 'Ilustração com listas sorteadas. Nos relatórios, a mesma conta é feita sobre buscas reais.' }))));
}

// ---------- ilustrações das ferramentas (SVG desenhado, sem foto) ----------
export function ilustracao(nome) {
  const g = svg('svg', { viewBox: '0 0 320 150', class: 'ilustra', 'aria-hidden': 'true' });
  if (nome === 'espelho') {
    for (const [r, o] of [[62, 0.18], [42, 0.3], [22, 0.5]]) g.append(svg('circle', { cx: 160, cy: 75, r, class: 'il-anel', opacity: o }));
    const pontos = [[160, 75, 7], [196, 52, 5], [131, 96, 4], [205, 104, 3], [118, 58, 3], [176, 122, 3], [232, 70, 2.5], [96, 88, 2.5]];
    for (const [x, y, r] of pontos) g.append(svg('circle', { cx: x, cy: y, r, class: 'il-ponto' }));
    g.append(svg('path', { d: 'M160 75 L196 52 M160 75 L131 96', class: 'il-linha' }));
  } else if (nome === 'radar') {
    // hexágonos de movimento, pontos de concorrente e um alvo onde não há nenhum
    const s = 14;
    for (let r = 0; r < 5; r++) for (let q = 0; q < 9; q++) {
      const cx = 52 + s * Math.sqrt(3) * (q + (r % 2) / 2), cy = 24 + s * 1.5 * r;
      const forca = Math.max(0, 1 - Math.hypot(q - 5, r - 2) / 5);
      if (forca < 0.1) continue;
      const pts = Array.from({ length: 6 }, (_, k) => { const a = Math.PI / 180 * (60 * k - 30); return `${(cx + (s - 1.5) * Math.cos(a)).toFixed(1)},${(cy + (s - 1.5) * Math.sin(a)).toFixed(1)}`; }).join(' ');
      g.append(svg('polygon', { points: pts, class: 'il-anel', opacity: (0.15 + 0.6 * forca).toFixed(2) }));
    }
    for (const [x, y] of [[96, 40], [110, 88], [150, 112], [236, 46]]) g.append(svg('circle', { cx: x, cy: y, r: 4, class: 'il-ponto' }));
    g.append(svg('circle', { cx: 186, cy: 66, r: 13, class: 'il-alvo' }), svg('circle', { cx: 186, cy: 66, r: 4, class: 'il-alvo-centro' }));
  } else if (nome === 'rede') {
    // mapa em mosaico com tons de um azul, e uma lupa
    const tons = [0.15, 0.35, 0.6, 0.85, 0.45, 0.25, 0.7, 0.5, 0.3, 0.9, 0.2, 0.55];
    tons.forEach((o, i) => g.append(svg('rect', { x: 70 + (i % 4) * 38, y: 22 + Math.floor(i / 4) * 36, width: 34, height: 32, rx: 4, class: 'il-anel', opacity: o })));
    g.append(svg('circle', { cx: 238, cy: 70, r: 20, class: 'il-alvo' }), svg('path', { d: 'M252 84 l16 16', class: 'il-linha' }));
  } else if (nome === 'rodadas') {
    for (let i = 0; i < 5; i++) {
      g.append(svg('rect', { x: 40, y: 14 + i * 26, width: 80, height: 16, rx: 3, class: 'il-barra' }));
      g.append(svg('rect', { x: 200, y: 14 + i * 26, width: 80, height: 16, rx: 3, class: i === 2 ? 'il-barra il-ambar' : 'il-barra' }));
    }
    for (const [a, b] of [[0, 1], [1, 0], [3, 4], [4, 3]]) g.append(svg('path', { d: `M120 ${22 + a * 26} C160 ${22 + a * 26} 160 ${22 + b * 26} 200 ${22 + b * 26}`, class: 'il-linha' }));
  } else if (nome === 'notas') {
    const partes = [[0.42, 'il-forte'], [0.28, 'il-parcial'], [0.12, 'il-fraco'], [0.18, 'il-contesta']];
    let x = 30;
    for (const [f, c] of partes) { const w = 260 * f - 3; g.append(svg('rect', { x, y: 58, width: w, height: 34, rx: 3, class: c })); x += 260 * f; }
    g.append(svg('rect', { x: 30, y: 22, width: 170, height: 10, rx: 2, class: 'il-texto' }), svg('rect', { x: 30, y: 108, width: 120, height: 8, rx: 2, class: 'il-texto' }));
  } else if (nome === 'verificar') {
    for (let i = 0; i < 5; i++) {
      g.append(svg('rect', { x: 18 + i * 60, y: 55, width: 44, height: 40, rx: 5, class: i === 4 ? 'il-bloco il-ultimo' : 'il-bloco' }));
      if (i) g.append(svg('path', { d: `M${18 + i * 60 - 16} 75 h16`, class: 'il-linha' }));
    }
    g.append(svg('path', { d: 'M262 40 l8 8 l16 -18', class: 'il-visto' }));
  }
  return g;
}

const FERRAMENTAS = [
  ['radar', 'Radar de oportunidades', 'Escolha a cidade e veja que negócios faltam nela, descontados o tamanho e a renda. Mostra os bairros, onde olhar primeiro no mapa e como o ramo andou nos últimos 5 anos.'],
  ['espelho', 'Espelho', 'O que o seu histórico do YouTube, do Google e do Maps revela de você: onde dorme, onde trabalha, o que pesquisa em cada lugar. A conta roda no seu computador e nada é enviado.'],
  ['rede', 'Radar de acesso às redes', 'O mapa do que cada estado e cidade faz na internet: plataforma, tipo de conteúdo e assuntos como política, saúde e emprego. Vem de doações somadas, com 5 pessoas ou mais por lugar.'],
  ['rodadas', 'Rodadas de auditoria', 'Um grupo faz a mesma busca na mesma hora. O Observatório compara as listas, acha os anúncios e os canais que somem, e publica um relatório que qualquer um refaz.'],
  ['notas', 'Notas de contexto', 'Escreva uma nota com fonte sobre um vídeo ou uma página, avalie as dos outros e conteste com evidência. Ninguém carimba verdadeiro ou falso.'],
  ['verificar', 'Verificar o nó', 'Confira que este servidor não apagou nem reescreveu o próprio registro. Guarde a prova de hoje e compare amanhã.'],
];

function ferramentas() {
  return el('section', { class: 'faixa', id: 'ferramentas', 'aria-labelledby': 'ferr-t' },
    el('div', { class: 'faixa-cabeca' }, el('h2', { id: 'ferr-t', texto: 'Seis ferramentas, direto no navegador' })),
    el('ul', { class: 'indice' }, FERRAMENTAS.map(([id, nome, texto]) =>
      el('li', {}, el('a', { href: `#/${id}`, class: 'indice-item' },
        el('span', { class: 'indice-nome', texto: nome }),
        el('span', { class: 'indice-texto', texto }),
        el('span', { class: 'indice-figura' }, ilustracao(id)))))));
}

// Áreas de estudo: as perguntas que a rede quer responder, com o que já dá
// para medir hoje e o que depende de mais gente.
const AREAS = [
  ['Busca e recomendação', 'A mesma busca devolve a mesma lista para todo mundo? Quanto muda por região, por idade da conta, por histórico?', 'Semelhança das listas (RBO), itens em comum no topo 10, concentração em poucos canais.', 'Pronta para rodar'],
  ['Publicidade', 'Onde entram os anúncios, quantos são e quem vê mais? Conteúdo pago aparece mais no topo para alguns perfis?', 'Parcela de anúncios por faixa de posição e por perfil.', 'Pronta para rodar'],
  ['Desinformação e contexto', 'Que vídeos e páginas circulam sem contexto, e quanto respaldo tem cada explicação que aparece sobre eles?', 'Espectro de respaldo das notas, contestações com fonte, votos em bloco.', 'Pronta para rodar'],
  ['Rastro pessoal', 'O que o cruzamento de histórico, pesquisa e localização revela de uma pessoa, e quanto disso ela sabe?', 'Raio de vida, casa e trabalho inferidos, consumo por lugar e por hora.', 'Só no seu computador'],
  ['Eleições e debate público', 'Em período eleitoral, eleitores de lugares diferentes recebem o mesmo noticiário quando buscam o nome de um candidato?', 'Rodadas por cidade e por tópico, com o mesmo método das demais.', 'Precisa de mais participantes'],
  ['Saúde e consumo', 'Buscas sobre remédio, dieta ou crédito mostram as mesmas fontes para todos, ou quem parece mais vulnerável vê mais oferta?', 'Fontes no topo, anúncios por perfil, comparação entre grupos.', 'Precisa de mais participantes'],
];

function areas() {
  return el('section', { class: 'faixa faixa-escura', id: 'areas', 'aria-labelledby': 'areas-t' },
    el('div', { class: 'faixa-cabeca' },
      el('h2', { id: 'areas-t', texto: 'Áreas de estudo' }),
      el('p', { texto: 'As perguntas que a rede quer responder, e o que já dá para medir.' })),
    el('div', { class: 'areas' }, AREAS.map(([nome, pergunta, mede, estado]) =>
      el('article', { class: 'area' },
        el('h3', { texto: nome }),
        el('p', { class: 'area-pergunta', texto: pergunta }),
        el('p', { class: 'area-mede' }, el('strong', { texto: 'O que se mede: ' }), mede),
        el('p', { class: 'area-estado estado-' + (estado.startsWith('Pronta') ? 'pronta' : estado.startsWith('Só') ? 'local' : 'falta'), texto: estado })))));
}

async function rede() {
  const corpo = el('div', { class: 'numeros' }, el('p', { class: 'miudo', texto: 'Consultando o nó…' }));
  const cabeca = el('div', { class: 'faixa-cabeca' }, el('h2', { id: 'rede-t', texto: 'O que já tem aqui' }));
  const bloco = el('section', { class: 'faixa', 'aria-labelledby': 'rede-t' }, cabeca, corpo);
  const fato = (n, texto) => el('div', { class: 'numero' }, el('span', { class: 'numero-n', texto: num(n) }), el('span', { class: 'numero-r', texto }));
  try {
    const [r, { ramos, base }] = await Promise.all([api('/v1/resumo'), api('/v1/radar/ramos')]);
    const t = r.porTipo, conta = (n, um, varios) => (n ? fato(n, n === 1 ? um : varios) : null);
    corpo.replaceChildren(...[
      base ? fato(base.ativos, 'empresas ativas contadas') : null,
      base ? fato(base.municipios, 'cidades') : null,
      fato(ramos.length, 'tipos de negócio comparados'),
      conta(t.lote, 'sessão de feed doada', 'sessões de feed doadas'),
      conta(t.relatorio, 'relatório publicado', 'relatórios publicados'),
      conta(t.nota, 'nota de contexto', 'notas de contexto'),
      conta(r.pares, 'outro nó na rede', 'outros nós na rede')].filter(Boolean));
    if (!t.lote) bloco.append(el('p', { class: 'numeros-vazio' }, 'A parte do feed ainda não recebeu doações. A primeira rodada precisa de cinco pessoas com a extensão. ', el('a', { href: '#/participar', texto: 'Veja como participar' }), '.'));
  } catch {
    corpo.replaceChildren(el('p', { class: 'aviso aviso-erro', texto: 'O nó não respondeu agora. Os números voltam quando ele responder.' }));
  }
  return bloco;
}

export const TRILHAS = [
  ['Doar o seu feed', '20 minutos', 'Instalar a extensão, entender o que ela anota e o que nunca sai do seu computador, e enviar a primeira doação.'],
  ['Conduzir uma rodada', '1 hora', 'Escolher o tópico, combinar a hora, convidar participantes e publicar o relatório assinado.'],
  ['Escrever notas com fonte', '40 minutos', 'O que conta como evidência, como avaliar sem virar torcida e como contestar sem apagar ninguém.'],
  ['Operar um nó', '2 horas', 'Subir um servidor, sincronizar com os outros, guardar a chave e provar que nada foi reescrito.'],
];

function formacao() {
  return el('section', { class: 'faixa faixa-clara', 'aria-labelledby': 'form-t' },
    el('div', { class: 'faixa-cabeca' },
      el('h2', { id: 'form-t', texto: 'Formação' }),
      el('p', { texto: 'Trilhas gratuitas para quem quer auditar, e não só ler auditoria.' })),
    el('ol', { class: 'trilhas' }, TRILHAS.map(([nome, tempo, texto]) =>
      el('li', { class: 'trilha' }, el('h3', { texto: nome }), el('p', { class: 'trilha-tempo', texto: tempo }), el('p', { texto })))),
    el('p', { class: 'faixa-pe' }, el('a', { class: 'link-acao', href: '#/formacao', texto: 'Ver as trilhas completas' })));
}

const COMPROMISSOS = [
  ['Não identifica ninguém', 'Nenhum nome, conta, e-mail ou endereço entra na rede. A busca que você digitou não sai do seu computador.'],
  ['Não pede confiança', 'Todo relatório lista as sessões que usou e o código que fez a conta. Qualquer pessoa refaz e compara.'],
  ['Não modera nem julga', 'Não apaga conteúdo e não diz o que é verdade. Mostra respaldo, fontes e contestações lado a lado.'],
  ['Não tem dono único', 'Cada nó copia os outros. Para esconder um dado, seria preciso convencer todos os donos ao mesmo tempo.'],
];

function compromissos() {
  return el('section', { class: 'faixa', 'aria-labelledby': 'comp-t' },
    el('div', { class: 'faixa-cabeca' },
      el('h2', { id: 'comp-t', texto: 'Compromissos' }),
      el('p', {}, 'O que o projeto garante, escrito no ', el('a', { href: '#/sobre', texto: 'manifesto' }), '.')),
    el('div', { class: 'compromissos' }, COMPROMISSOS.map(([t, p]) => el('div', { class: 'compromisso' }, el('h3', { texto: t }), el('p', { texto: p })))));
}

function chamada() {
  return el('section', { class: 'chamada' },
    el('div', { class: 'chamada-dentro' },
      el('h2', { texto: 'O algoritmo vê todo mundo. Quem vê o algoritmo?' }),
      el('p', { texto: 'Doe o seu feed, conduza uma rodada, escreva notas ou rode um nó. Cada pessoa a mais torna a medida mais difícil de contestar.' }),
      el('a', { class: 'botao-claro', href: '#/participar', texto: 'Quero participar' })));
}

async function inicio(raiz) {
  raiz.append(...await Promise.all([capa(), doisFeeds(), ferramentas(), areas(), rede(), formacao(), compromissos(), chamada()]));
}

async function rodape() {
  api('/v1/contato').then(({ email }) => {
    if (!email) return;
    const a = $('#rodape-contato');
    a.href = `mailto:${email}`; a.textContent = `Contato: ${email}`; a.hidden = false;
  }).catch(() => { /* sem contato no rodapé */ });
  try {
    const [n, s] = await Promise.all([api('/v1/no'), api('/v1/sessao')]);
    $('#rodape-no').textContent = `Você está no nó ${n.id}, versão ${n.versao}.` + (s.usuario ? ` Conectado como ${s.usuario}.` : '');
    if (s.usuario) {
      const sair = $('#sair');
      sair.hidden = false;
      sair.addEventListener('click', async () => {
        await fetch('/v1/sair', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
        location.replace('/entrar');
      });
    }
  } catch { /* o rodapé fica sem a identidade */ }
}

window.addEventListener('hashchange', rotear);
rotear();
rodape();
