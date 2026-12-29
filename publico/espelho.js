// Espelho: lê arquivos do Google Takeout e mostra o que a combinação revela.
// Tudo roda neste navegador. Esta página não tem nenhum fetch nem envio: os
// arquivos são lidos por FileReader e somem ao fechar a aba.
import { el, svg, pct, num, colunas, barras, tabela, verTabela } from './comum.js';
import { montarEspelho } from '/js/espelho.mjs';
import { lerFonte, lerZip } from '/js/espelho-fontes.mjs';
import { analisarProfundo } from '/js/espelho-perfil.mjs';
import { recortar, extensao, consumoNoTempo, limitesDe } from '/js/espelho-periodo.mjs';
import { topoDePagina } from './paginas.js';
import { blocoDoacao, blocoDoacaoRede } from './doar-interesse.js';

const SITUACAO = { casa: 'Em casa', trabalho: 'No trabalho', em_transito: 'Em trânsito', outro_lugar: 'Em outro lugar', sem_dado: 'Sem localização' };
const MODO = { WALKING: 'a pé', IN_PASSENGER_VEHICLE: 'de carro', IN_VEHICLE: 'de carro', IN_BUS: 'de ônibus', CYCLING: 'de bicicleta', IN_SUBWAY: 'de metrô', IN_TRAIN: 'de trem', FLYING: 'de avião', MOTORCYCLING: 'de moto', desconhecido: 'por meio não identificado' };
const TIPOS = { atividade: 'Histórico de vídeos e pesquisas', localizacao: 'Linha do tempo do Maps', desconhecido: 'Formato não reconhecido', ilegivel: 'Não é um arquivo JSON' };
const HORAS = Array.from({ length: 24 }, (_, h) => `${h}h`);

// Guia de exportação: passos reais (é uma sequência) e o link que abre a página certa.
// Nenhum link leva dado daqui: só abre a página da plataforma, onde a pessoa já está logada.
const COMO_BAIXAR = [
  { nome: 'Google (pesquisas, YouTube, Chrome)', link: 'https://takeout.google.com/settings/takeout/custom/my_activity,youtube,chrome', botao: 'Abrir o Google Takeout já marcado', demora: 'O Google manda um e-mail com o link, em minutos ou algumas horas.', passos: [
    'Clique no botão abaixo: o Takeout abre com só “Minha atividade”, “YouTube” e “Chrome” marcados.',
    'Em “Minha atividade”, clique em “Vários formatos” e troque HTML por JSON (o Espelho lê os dois, mas o JSON é mais completo).',
    'Desça até o fim e clique em “Próxima etapa”. Deixe “Enviar link por e-mail”, “Exportar uma vez”, .zip e 2 GB.',
    'Clique em “Criar exportação”. Quando o e-mail chegar, baixe o .zip.',
    'Volte aqui e arraste o .zip inteiro para a caixa abaixo. Não precisa descompactar.'] },
  { nome: 'Instagram e Facebook', link: 'https://accountscenter.facebook.com/info_and_permissions/dyi/', botao: 'Abrir “Baixar suas informações”', demora: 'A Meta avisa por notificação e e-mail; costuma levar de minutos a 2 dias.', passos: [
    'Clique no botão abaixo e escolha “Baixar ou transferir informações”.',
    'Marque a conta (Instagram, Facebook ou as duas) e escolha “Algumas das suas informações”.',
    'Marque “Informações sobre anúncios”, “Atividade de pesquisa”, “Seus tópicos” e, se quiser, “Atividade de navegação”.',
    'Escolha “Baixar no dispositivo”, período “Desde o início” e formato JSON. Crie os arquivos.',
    'Quando ficar pronto, baixe o .zip e arraste aqui.'] },
  { nome: 'TikTok', link: 'https://www.tiktok.com/setting/download-your-data', botao: 'Abrir “Baixar seus dados”', demora: 'Fica pronto em algumas horas, na aba “Baixar dados” da mesma página.', passos: [
    'Clique no botão abaixo (ou no aplicativo: Perfil › Menu › Configurações › Conta › Baixar seus dados).',
    'Escolha o formato JSON e peça os dados.',
    'Quando ficar pronto, baixe o arquivo e arraste aqui.'] },
  { nome: 'X (Twitter)', link: 'https://x.com/settings/download_your_data', botao: 'Abrir “Baixar um arquivo dos seus dados”', demora: 'O X pede a senha e avisa por e-mail; pode levar 1 dia ou mais.', passos: [
    'Clique no botão abaixo e confirme a senha.',
    'Clique em “Solicitar arquivo”.',
    'Quando chegar o aviso, baixe o .zip e arraste aqui.'] },
  { nome: 'Edge, Chrome ou outro navegador', link: null, demora: 'Na hora.', passos: [
    'No Edge: abra o Histórico (Ctrl+H), clique em “…” e em “Exportar dados de navegação”. Sai um arquivo .csv.',
    'No Chrome, o histórico vem junto do Google Takeout (primeiro item desta lista).',
    'Arraste o .csv aqui.'] },
  { nome: 'Netflix e Spotify', link: 'https://www.netflix.com/account/getmyinfo', botao: 'Abrir o pedido da Netflix', link2: 'https://www.spotify.com/account/privacy/', botao2: 'Abrir a privacidade do Spotify', demora: 'Netflix e Spotify mandam por e-mail; costuma levar alguns dias.', passos: [
    'Netflix: clique no botão e peça uma cópia das suas informações. Do .zip, o Espelho usa o ViewingActivity.csv.',
    'Spotify: clique no botão, marque “Dados da conta” e peça. O Espelho usa os StreamingHistory*.json.',
    'Arraste os arquivos aqui.'] },
];
const linkExterno = (href, texto) => el('a', { href, target: '_blank', rel: 'noopener noreferrer', class: 'botao-secundario', texto });
const guiaDe = (g) => el('details', { class: 'como-baixar' }, el('summary', { texto: g.nome }),
  el('ol', { class: 'passos-baixar' }, ...g.passos.map((p) => el('li', { texto: p }))),
  g.link || g.link2 ? el('div', { class: 'acoes' }, g.link ? linkExterno(g.link, g.botao) : null, g.link2 ? linkExterno(g.link2, g.botao2) : null) : null,
  el('p', { class: 'miudo', texto: g.demora }));

export function montar(raiz) {
  const resultado = el('div', { class: 'espelho-resultado' });
  const lidos = el('div', { class: 'espelho-lidos', 'aria-live': 'polite' });
  const entrada = el('input', { type: 'file', id: 'arquivos', multiple: true, accept: '.json,.csv,.html,.htm,.js,.zip,application/json,text/csv,application/zip', class: 'visualmente-oculto' });
  const zona = el('label', { for: 'arquivos', class: 'zona-arquivos' },
    el('strong', { texto: 'Escolha ou arraste os seus arquivos' }),
    el('span', { texto: 'O .zip do Google Takeout, o histórico exportado do navegador (CSV), ou as exportações do Instagram, Facebook, TikTok, X, Netflix e Spotify. Pode misturar: o Espelho reconhece cada um pelo conteúdo.' }));

  const processar = async (arquivos) => {
    const dados = { eventos: [], visitas: [], trajetos: [], anunciantes: [], interesses: [] };
    const linhas = [];
    let ignorados = 0;
    const juntar = (nome, r) => {
      let n = 0;
      for (const k of ['eventos', 'visitas', 'trajetos', 'anunciantes', 'interesses']) if (r[k]) { for (const x of r[k]) dados[k].push(x); n += r[k].length; }
      if (r.tipo === 'desconhecido' || r.tipo === 'ilegivel' || !n) { ignorados++; if (!/\//.test(nome)) linhas.push([nome, r.tipo === 'ilegivel' ? 'Não deu para ler' : 'Formato não reconhecido', '0']); return; }
      linhas.push([nome, r.rotulo || TIPOS[r.tipo] || r.tipo, num(n)]);
    };
    for (const f of arquivos) {
      try {
        if (/\.zip$/i.test(f.name)) {
          lidos.replaceChildren(el('p', { class: 'aviso aviso-info', texto: `Abrindo ${f.name} neste navegador…` }));
          const dentro = await lerZip(f, (nome, i, tot) => { lidos.firstChild.textContent = `Abrindo ${f.name}: ${i} de ${tot} itens…`; });
          for (const x of dentro) juntar(`${f.name} › ${x.nome}`, lerFonte(x.nome, x.texto));
        } else juntar(f.name, lerFonte(f.name, await f.text()));
      } catch (e) { linhas.push([f.name, `Erro: ${e.message}`, '0']); }
    }
    lidos.replaceChildren(tabela(['Arquivo', 'Reconhecido como', 'Registros'], linhas, 'Arquivos lidos neste navegador'),
      ignorados ? el('p', { class: 'miudo', texto: `${num(ignorados)} arquivo(s) sem nada que o Espelho saiba ler foram deixados de lado.` }) : null);
    mostrarComPeriodo(resultado, dados, false);
  };
  entrada.addEventListener('change', () => { processar([...entrada.files]); entrada.value = ''; });
  zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('arrastando'); });
  zona.addEventListener('dragleave', () => zona.classList.remove('arrastando'));
  zona.addEventListener('drop', (e) => { e.preventDefault(); zona.classList.remove('arrastando'); processar([...e.dataTransfer.files]); });

  const exemplo = el('button', { type: 'button', class: 'botao-secundario', texto: 'Ver com dados de exemplo', onclick: () => {
    lidos.replaceChildren(el('p', { class: 'aviso aviso-info', texto: 'Dados de exemplo: uma pessoa inventada, 60 dias de rotina. Nada aqui é de alguém real.' }));
    mostrarComPeriodo(resultado, exemploSintetico(), true);
  } });

  raiz.append(
    topoDePagina('Espelho', 'As plataformas cruzam o que você assiste, pesquisa, navega e por onde anda, e montam um perfil para vender anúncios. O Espelho faz o mesmo cruzamento com os seus próprios dados, às claras, para você ver o que eles revelam.'),
    el('div', { class: 'faixa' },
      el('div', { class: 'espelho-passos' },
        el('div', {},
          el('h2', { class: 'h-pequeno', texto: 'Como baixar os seus dados' }),
          el('p', { class: 'miudo', texto: 'Escolha a plataforma, siga os passos e arraste o arquivo que ela mandar. Pode juntar várias: quanto mais plataformas, mais o Espelho mostra.' }),
          ...COMO_BAIXAR.map(guiaDe),
          el('details', { class: 'como-baixar' }, el('summary', { texto: 'Por que o Espelho não puxa os dados sozinho?' }),
            el('p', { texto: 'O Google tem uma ligação direta para outro site buscar os seus dados, mas em 2026 ela só vale para contas da Europa e do Reino Unido, por causa da lei europeia (DMA). No Brasil o caminho oferecido pelo próprio Google é o Takeout, o passo a passo acima. Instagram, TikTok, X, Netflix e Spotify não têm ligação direta para sites de fora; só o arquivo que eles mandam.' }),
            el('p', { class: 'miudo', texto: 'Tem um lado bom: como você baixa e arrasta, os seus dados nunca passam por um servidor nosso.' }))),
        el('p', { class: 'aviso aviso-bom', texto: 'Esta página não envia os seus arquivos: a leitura e as contas acontecem neste navegador, e você pode desligar a internet antes de escolher os arquivos. Ao fechar a aba, tudo some. A única coisa que pode sair são as doações opcionais no fim da página, só contagem, e só se você clicar em Doar.' })),
      zona, entrada,
      el('div', { class: 'acoes' }, exemplo),
      lidos,
      resultado));
}

function secao(titulo, ...filhos) {
  return el('section', { class: 'painel' }, el('h2', { texto: titulo }), ...filhos);
}

// Raio de vida: desenho esquemático, sem mapa e sem coordenada.
function desenhoRaio(r) {
  const g = svg('svg', { viewBox: '0 0 300 220', class: 'raio', role: 'img', 'aria-label': `Esquema: raio de vida de ${num(r.raioKm, 1)} km${r.achouTrabalho ? `, trabalho a ${num(r.casaTrabalhoKm, 1)} km de casa` : ''}` });
  const cx = 150, cy = 110, R = 88;
  g.append(svg('circle', { cx, cy, r: R, class: 'raio-anel' }));
  g.append(svg('text', { x: cx, y: cy - R - 6, class: 'raio-texto', 'text-anchor': 'middle' }, `raio de vida: ${num(r.raioKm, 1)} km`));
  const casa = [cx - 26, cy + 12];
  g.append(svg('circle', { cx: casa[0], cy: casa[1], r: 7, class: 'raio-casa' }), svg('text', { x: casa[0], y: casa[1] + 22, class: 'raio-texto', 'text-anchor': 'middle' }, 'casa'));
  if (r.achouTrabalho) {
    const d = Math.min(R - 8, Math.max(24, (r.casaTrabalhoKm / Math.max(r.raioKm, 0.1)) * R * 0.6));
    const t = [casa[0] + d * 0.85, casa[1] - d * 0.5];
    g.append(svg('path', { d: `M${casa[0]} ${casa[1]} L${t[0]} ${t[1]}`, class: 'raio-linha' }));
    g.append(svg('circle', { cx: t[0], cy: t[1], r: 6, class: 'raio-trabalho' }), svg('text', { x: t[0], y: t[1] - 12, class: 'raio-texto', 'text-anchor': 'middle' }, 'trabalho'));
  }
  return g;
}

function desenhar(raiz, m, f, exemplo, doacao = null) {
  const r = m.rotina, d = m.deslocamento, a = m.assistidos, p = m.pesquisas;
  const blocos = [...blocosProfundos(f)];

  if (r) {
    const frases = [`Em ${num(m.periodoDias)} dias, o celular registrou ${num(r.lugares)} lugares diferentes.`];
    if (r.achouCasa) frases.push('Dá para saber onde você dorme: é o lugar onde o celular passa a maior parte das noites.');
    if (r.achouTrabalho) frases.push(`Dá para saber onde você trabalha: o lugar fora de casa onde passa o horário comercial, a ${num(r.casaTrabalhoKm, 1)} km de casa.`);
    frases.push(`Em geral, você está a ${num(r.raioKm, 1)} km do centro da sua rotina. É o seu raio de vida (raio de giração).`);
    if (d) frases.push(`Você passa ${num(d.horasPorDia, 1)} h por dia se deslocando e percorre ${num(d.kmPorDia, 1)} km por dia, principalmente ${d.modos.slice(0, 2).map(([k]) => MODO[k] || k.toLowerCase()).join(' e ')}.`);
    blocos.push(secao('O que a localização revela',
      el('div', { class: 'painel-duplo' }, el('div', {}, ...frases.map((f) => el('p', { texto: f })), el('p', { class: 'miudo', texto: 'O desenho é um esquema: não mostra o mapa nem os endereços. Quem tem estes dados, tem os endereços.' })), desenhoRaio(r))));
  } else {
    blocos.push(secao('O que a localização revela', el('p', { class: 'miudo', texto: 'Sem a linha do tempo do Maps, esta parte e o cruzamento com o consumo ficam vazios.' })));
  }

  if (a.total || p.total) {
    const consumo = [el('div', { class: 'numeros numeros-compactos' },
      el('div', { class: 'numero' }, el('span', { class: 'numero-n', texto: num(a.total) }), el('span', { class: 'numero-r', texto: `vídeos assistidos, ${num(a.porDia, 1)} por dia` })),
      el('div', { class: 'numero' }, el('span', { class: 'numero-n', texto: num(p.total) }), el('span', { class: 'numero-r', texto: `pesquisas, ${num(p.porDia, 1)} por dia` })),
      a.concentracao5 != null ? el('div', { class: 'numero' }, el('span', { class: 'numero-n', texto: pct(a.concentracao5) }), el('span', { class: 'numero-r', texto: 'do que você assiste vem de só 5 canais' })) : null)];
    if (a.topoCanais.length) consumo.push(el('h3', { texto: 'Canais mais assistidos' }), barras(a.topoCanais.map(([rotulo, valor]) => ({ rotulo, valor })), { total: a.total }));
    if (p.palavras.length) consumo.push(el('h3', { texto: 'Palavras que mais aparecem nas suas pesquisas' }), barras(p.palavras.map(([rotulo, valor]) => ({ rotulo, valor }))));
    blocos.push(secao('O que você consome', ...consumo));

    blocos.push(secao('A que horas',
      el('div', { class: 'painel-duplo' },
        el('figure', {}, el('figcaption', { texto: 'Vídeos assistidos por hora do dia' }), colunas(a.porHora, HORAS, { destaque: a.porHora.indexOf(Math.max(...a.porHora)) })),
        el('figure', {}, el('figcaption', { texto: 'Pesquisas por hora do dia' }), colunas(p.porHora, HORAS, { destaque: p.porHora.indexOf(Math.max(...p.porHora)) }))),
      verTabela(tabela(['Hora', 'Vídeos', 'Pesquisas'], HORAS.map((h, i) => [h, a.porHora[i], p.porHora[i]]).filter(([, x, y]) => x || y)))));
  }

  if (m.ligacao) {
    const sit = Object.keys(SITUACAO).filter((s) => m.ligacao.assistidos[s] || m.ligacao.pesquisas[s]);
    blocos.push(secao('O cruzamento: onde você estava quando',
      el('p', { texto: 'Este é o passo que as plataformas dão e que quase ninguém vê: cada vídeo e cada pesquisa ganha um “onde”. Juntos, dizem o que você consome em casa, no trabalho e no caminho.' }),
      el('div', { class: 'painel-duplo' },
        el('figure', {}, el('figcaption', { texto: 'Vídeos, por lugar' }), barras(sit.map((s) => ({ rotulo: SITUACAO[s], valor: m.ligacao.assistidos[s] })), { total: a.total || 1 })),
        el('figure', {}, el('figcaption', { texto: 'Pesquisas, por lugar' }), barras(sit.map((s) => ({ rotulo: SITUACAO[s], valor: m.ligacao.pesquisas[s] })), { total: p.total || 1 })))));
  }

  if (doacao) blocos.push(doacao);
  blocos.push(el('p', { class: 'aviso aviso-info', texto: exemplo
    ? 'Para ver os seus próprios dados, use o Takeout e escolha os arquivos acima.'
    : 'Ao fechar esta aba, tudo o que foi lido aqui desaparece. Nada foi gravado nem enviado, a não ser o resumo que você mesmo tenha doado acima.' }));
  raiz.replaceChildren(...blocos);
  raiz.firstChild?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

// Pessoa inventada: casa, trabalho a ~7 km, 60 dias.
function exemploSintetico() {
  let s = 42;
  const al = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const H = 3600e3, DIA = 24 * H;
  const t0 = Date.UTC(2026, 8, 1, 3); // 00h em Brasília
  const casa = { lat: -15.79, lon: -47.88 }, trab = { lat: -15.75, lon: -47.83 };
  const outros = [{ lat: -15.81, lon: -47.9 }, { lat: -15.77, lon: -47.95 }, { lat: -15.72, lon: -47.86 }];
  const visitas = [], trajetos = [], eventos = [];
  const visita = (ini, fim, p, lugar) => visitas.push({ ini, fim, ...p, lugar, rotulo: null });
  const canais = ['Canal de Notícias', 'Futebol Hoje', 'Receitas da Vó', 'Tecnologia Sem Mistério', 'Música Ao Vivo', 'Finanças Pessoais', 'Humor Diário', 'Política em Pauta'];
  const sites = ['youtube.com', 'google.com', 'instagram.com', 'mail.google.com', 'g1.globo.com', 'mercadolivre.com.br', 'nubank.com.br', 'web.whatsapp.com', 'tuasaude.com', 'serasa.com.br', 'betano.com', 'gov.br'];
  const termos = ['previsão do tempo', 'resultado do jogo', 'receita de bolo de cenoura', 'preço da gasolina', 'farmácia aberta perto de mim', 'como declarar imposto de renda', 'notícias da reforma tributária', 'horário do ônibus', 'sintomas de dengue', 'promoção de celular'];
  for (let d = 0; d < 60; d++) {
    const dia = t0 + d * DIA, util = new Date(dia).getUTCDay() % 6 !== 0;
    if (util) {
      visita(dia, dia + 7.5 * H, casa, 'casa');
      trajetos.push({ ini: dia + 7.5 * H, fim: dia + 8.3 * H, metros: 7200, modo: al() < 0.6 ? 'IN_BUS' : 'IN_PASSENGER_VEHICLE' });
      visita(dia + 8.3 * H, dia + 17.5 * H, trab, 'trabalho');
      trajetos.push({ ini: dia + 17.5 * H, fim: dia + 18.4 * H, metros: 7300, modo: 'IN_BUS' });
      visita(dia + 18.4 * H, dia + DIA, casa, 'casa');
    } else {
      visita(dia, dia + 10 * H, casa, 'casa');
      const o = outros[Math.floor(al() * outros.length)];
      trajetos.push({ ini: dia + 10 * H, fim: dia + 10.5 * H, metros: 4000, modo: 'IN_PASSENGER_VEHICLE' });
      visita(dia + 10.5 * H, dia + 15 * H, o, `outro${outros.indexOf(o)}`);
      trajetos.push({ ini: dia + 15 * H, fim: dia + 15.5 * H, metros: 4000, modo: 'WALKING' });
      visita(dia + 15.5 * H, dia + DIA, casa, 'casa');
    }
    const nv = 3 + Math.floor(al() * 9);
    for (let k = 0; k < nv; k++) {
      const h = al() < 0.6 ? 19 + al() * 4.5 : al() < 0.5 ? 7.6 + al() * 0.6 : 12 + al() * 1.2;
      const c = canais[Math.min(canais.length - 1, Math.floor(al() ** 2 * canais.length))];
      eventos.push({ t: dia + h * H, tipo: 'assistido', canal: c, titulo: 'vídeo' });
    }
    const np = 1 + Math.floor(al() * 5);
    for (let k = 0; k < np; k++) eventos.push({ t: dia + (8 + al() * 14) * H, tipo: 'pesquisa', fonte: 'google', termo: termos[Math.floor(al() * termos.length)] });
    const nn = 10 + Math.floor(al() * 25);
    for (let k = 0; k < nn; k++) {
      const h = al() < 0.04 ? al() * 1.5 : 7 + al() * 16.5;
      eventos.push({ t: dia + h * H, tipo: 'navegacao', fonte: 'navegador', dominio: sites[Math.min(sites.length - 1, Math.floor(al() ** 1.8 * sites.length))], titulo: '' });
    }
  }
  for (const e of eventos) e.fonte ||= 'youtube';
  const anunciantes = ['Loja de Eletrônicos X', 'Banco Digital Y', 'Financeira Z', 'Farmácia Popular W', 'Imobiliária K'].map((nome) => ({ nome, fonte: 'instagram' }));
  const interesses = ['Futebol', 'Culinária', 'Empréstimos', 'Smartphones', 'Saúde e bem-estar', 'Notícias políticas'].map((nome) => ({ nome, fonte: 'instagram' }));
  return { eventos, visitas, trajetos, anunciantes, interesses };
}

// ---------- análise profunda ----------
const FONTES = { youtube: 'YouTube', google: 'Google', chrome: 'Chrome', navegador: 'Navegador', tiktok: 'TikTok', instagram: 'Instagram', facebook: 'Facebook', netflix: 'Netflix', spotify: 'Spotify', x: 'X' };
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const hora = (h) => (h == null ? '—' : `${String(Math.floor(h) % 24).padStart(2, '0')}h${String(Math.round((h % 1) * 60)).padStart(2, '0')}`);
const dataBr = (t) => new Date(t).toLocaleDateString('pt-BR');
const numero = (n, rotulo) => el('div', { class: 'numero' }, el('span', { class: 'numero-n', texto: n }), el('span', { class: 'numero-r', texto: rotulo }));

// Mapa de calor dia da semana × hora. Cada célula tem <title> (aparece ao passar o mouse).
function calorSemana(semana) {
  const max = Math.max(1, ...semana.flat());
  const L = 26, A = 20, X0 = 34, Y0 = 18;
  const g = svg('svg', { viewBox: `0 0 ${X0 + 24 * L} ${Y0 + 7 * A + 4}`, class: 'calor', role: 'img', 'aria-label': 'Atividade por dia da semana e hora do dia' });
  for (let h = 0; h < 24; h += 3) g.append(svg('text', { x: X0 + h * L + L / 2, y: 12, class: 'calor-eixo', 'text-anchor': 'middle' }, `${h}h`));
  const ordem = [1, 2, 3, 4, 5, 6, 0];
  ordem.forEach((d, i) => {
    g.append(svg('text', { x: X0 - 6, y: Y0 + i * A + A * 0.68, class: 'calor-eixo', 'text-anchor': 'end' }, DIAS[d]));
    for (let h = 0; h < 24; h++) {
      const n = semana[d][h];
      g.append(svg('rect', { x: X0 + h * L + 1, y: Y0 + i * A + 1, width: L - 2, height: A - 2, rx: 3, class: n ? 'calor-celula' : 'calor-vazia', 'fill-opacity': n ? (0.12 + 0.88 * (n / max)).toFixed(2) : null },
        svg('title', {}, `${DIAS[d]}, ${h}h: ${num(n)} registro(s)`)));
    }
  });
  return g;
}

function blocosProfundos(f) {
  if (!f.total) return [];
  const b = [];
  const fontes = f.porFonte.map(([k, n]) => `${FONTES[k] || k} (${num(n)})`).join(', ');
  b.push(secao('Em resumo',
    el('div', { class: 'numeros numeros-compactos' },
      numero(num(f.total), `registros de ${dataBr(f.periodo.inicio)} a ${dataBr(f.periodo.fim)}`),
      numero(num(f.ritmo.diasAtivos), `dias com atividade em ${num(Math.ceil(f.periodo.dias))}`),
      numero(`${num(f.ativoHorasPorDia, 1)} h`, 'de tela ativa por dia, em média (estimativa)'),
      f.sites.distintos ? numero(num(f.sites.distintos), 'sites diferentes visitados') : null),
    el('p', { class: 'miudo', texto: `Fontes lidas: ${fontes}.` })));

  const r = f.ritmo;
  const frases = [];
  if (r.comecaHora != null) frases.push(`O seu dia digital costuma começar por volta de ${hora(r.comecaHora)} e terminar por volta de ${hora(r.paraHora)}. Para quem tem estes dados, é também a hora em que você acorda e vai dormir.`);
  if (r.madrugada) frases.push(`${num(r.madrugada)} registros caíram entre meia-noite e 5h (${pct(r.madrugada / f.total)} do total). Atividade de madrugada é um sinal usado para inferir insônia, trabalho noturno ou ansiedade.`);
  const pico = r.porHora.indexOf(Math.max(...r.porHora));
  frases.push(`O horário de maior atividade é ${pico}h. É quando um anúncio tem mais chance de ser visto por você.`);
  b.push(secao('O seu ritmo',
    ...frases.map((x) => el('p', { texto: x })),
    el('figure', { class: 'rolagem' }, el('figcaption', { texto: 'Registros por dia da semana e hora (mais escuro = mais atividade)' }), calorSemana(r.semana)),
    f.linhaDoTempo.length > 2 ? el('figure', {}, el('figcaption', { texto: 'Registros por dia' }), colunas(f.linhaDoTempo.map(([, n]) => n), f.linhaDoTempo.map(([d]) => d.slice(8, 10) + '/' + d.slice(5, 7)))) : null));

  if (f.sites.distintos) {
    const tot = f.sites.categorias.reduce((s, [, n]) => s + n, 0);
    b.push(secao('Por onde você navega',
      el('div', { class: 'painel-duplo' },
        el('figure', {}, el('figcaption', { texto: 'Categorias de site' }), barras(f.sites.categorias.map(([rotulo, valor]) => ({ rotulo, valor })), { total: tot })),
        el('figure', {}, el('figcaption', { texto: 'Sites mais visitados' }), barras(f.sites.dominios.slice(0, 12).map(([rotulo, valor]) => ({ rotulo, valor })), { total: tot }))),
      verTabela(tabela(['Site', 'Visitas'], f.sites.dominios.map(([d, n]) => [d, num(n)])))));
  }

  if (f.consumo.ouvidos.length) b.push(secao('O que você ouve', barras(f.consumo.ouvidos.map(([rotulo, valor]) => ({ rotulo, valor })))));

  // O que dá para deduzir
  const cartoes = f.sensiveis.map((s) => el('div', { class: 'sensivel' },
    el('h3', { texto: s.nome }),
    el('p', { class: 'sensivel-n', texto: `${num(s.n)} sinal(is)` }),
    el('p', { class: 'miudo', texto: s.porque }),
    s.exemplos.length ? el('details', {}, el('summary', { texto: 'Ver de onde saiu' }), el('ul', {}, ...s.exemplos.map((x) => el('li', { texto: x })))) : null));
  b.push(secao('O que dá para deduzir de você',
    el('p', { texto: 'Uma regra simples, de palavras e sites, aplicada às suas pesquisas, títulos e endereços. Os sistemas das plataformas são muito mais finos do que isto. Os exemplos ficam fechados: abra só se ninguém estiver olhando a sua tela.' }),
    cartoes.length ? el('div', { class: 'sensiveis' }, ...cartoes) : el('p', { class: 'miudo', texto: 'Nenhum assunto sensível apareceu pela regra simples. Isso não quer dizer que um sistema de verdade não encontraria.' }),
    f.sitesSensiveis.length ? el('p', { texto: `Sites de categorias delicadas: ${f.sitesSensiveis.map(([c, n]) => `${c} (${num(n)} visitas)`).join(', ')}.` }) : null));

  if (f.perfil.length) b.push(secao('O perfil que um anunciante montaria',
    el('p', { texto: 'Juntando as categorias de site e os assuntos acima, é assim que você apareceria num painel de público-alvo:' }),
    el('ul', { class: 'perfil' }, ...f.perfil.map((x) => el('li', {}, el('strong', { texto: x.nome }), el('span', { class: 'miudo', texto: ` (${x.base})` }))))));

  if (f.anuncios.total || f.interessesDeclarados.length) b.push(secao('Quem diz ter os seus dados',
    f.anuncios.total ? el('p', { texto: `${num(f.anuncios.total)} anunciante(s) aparecem nos seus arquivos, como quem enviou sua lista de clientes à plataforma ou quem pagou para aparecer para você. Você viu ${num(f.anuncios.vistos)} anúncio(s) registrados.` }) : null,
    f.anuncios.quem.length ? barras(f.anuncios.quem.slice(0, 15).map(([rotulo, valor]) => ({ rotulo, valor }))) : null,
    f.interessesDeclarados.length ? el('div', {}, el('h3', { texto: 'O que a plataforma acha que você gosta' }), el('ul', { class: 'etiquetas' }, ...f.interessesDeclarados.slice(0, 60).map((i) => el('li', { texto: `${i.nome} · ${FONTES[i.fonte] || i.fonte}` })))) : null));

  const bo = f.bolha;
  const itensBolha = [
    bo.topo5Sites != null ? numero(pct(bo.topo5Sites), 'da sua navegação cai em só 5 sites') : null,
    bo.diversidadeSites != null ? numero(num(bo.diversidadeSites, 1), 'sites “efetivos”: quantos sites com o mesmo peso dariam esta concentração') : null,
    bo.topo5Canais != null ? numero(pct(bo.topo5Canais), 'do que você assiste vem de 5 canais') : null,
    numero(num(bo.fontesDeNoticia), bo.fontesDeNoticia === 1 ? 'fonte de notícia visitada' : 'fontes de notícia visitadas'),
  ].filter(Boolean);
  b.push(secao('A sua bolha', el('div', { class: 'numeros numeros-compactos' }, ...itensBolha),
    bo.topoNoticia ? el('p', { texto: `A fonte de notícia que mais aparece é ${bo.topoNoticia[0]}. Quem lê poucas fontes recebe do algoritmo mais do mesmo.` }) : null));
  return b;
}

// ---------- período: de/até, atalhos, e o consumo de cada plataforma no tempo ----------
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const rotuloPeriodo = (p) => (/^\d{4}$/.test(p) ? p : `${MESES[+p.slice(5, 7) - 1]}/${p.slice(2, 4)}`);
const isoBr = (s) => s.split('-').reverse().join('/');
const menosDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) - n * 864e5).toISOString().slice(0, 10);

function quadroConsumo(eventos, escala, de, ate, aoEscolher) {
  const q = consumoNoTempo(eventos, escala);
  if (!q.colunas.length) return el('p', { class: 'miudo', texto: 'Nenhum registro com data para montar o quadro.' });
  const LAB = 130, CEL = escala === 'ano' ? 46 : 30, ALT = 26, TOPO = escala === 'ano' ? 22 : 36;
  const W = LAB + q.colunas.length * CEL + 70, H = TOPO + q.linhas.length * ALT + 4;
  const max = Math.max(1, ...q.linhas.flatMap((l) => l.valores));
  const dentro = (c) => { const [a, b] = limitesDe(c); return (!de || b >= de) && (!ate || a <= ate); };
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'quadro-consumo', role: 'img', 'aria-label': `Registros por plataforma e ${escala === 'ano' ? 'ano' : 'mês'}, de ${rotuloPeriodo(q.colunas[0])} a ${rotuloPeriodo(q.colunas.at(-1))}` });
  q.colunas.forEach((c, j) => {
    const mostrar = escala === 'ano' || c.endsWith('-01') || j === 0;
    if (mostrar) g.append(svg('text', { x: LAB + j * CEL + 2, y: 14, class: 'qc-rotulo' }, escala === 'ano' ? c : (c.endsWith('-01') || j === 0 ? c.slice(0, 4) : '')));
    if (escala !== 'ano') g.append(svg('text', { x: LAB + j * CEL + (CEL - 2) / 2, y: 30, 'text-anchor': 'middle', class: 'qc-mes' }, MESES[+c.slice(5, 7) - 1]));
  });
  q.linhas.forEach((l, i) => {
    const y = TOPO + i * ALT;
    g.append(svg('text', { x: 0, y: y + 16, class: 'qc-nome' }, l.nome));
    l.valores.forEach((v, j) => {
      const c = q.colunas[j];
      const cel = svg('rect', { x: LAB + j * CEL, y, width: CEL - 2, height: ALT - 4, rx: 3, class: `qc-cel${v ? '' : ' qc-vazia'}${dentro(c) ? '' : ' qc-fora'}`, 'fill-opacity': v ? (0.15 + 0.85 * Math.log1p(v) / Math.log1p(max)).toFixed(2) : 1, tabindex: '0' },
        svg('title', {}, `${l.nome}, ${rotuloPeriodo(c)}: ${num(v)} registro${v === 1 ? '' : 's'}. Clique para ver só este período.`));
      const ir = () => aoEscolher(...limitesDe(c));
      cel.addEventListener('click', ir);
      cel.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') ir(); });
      g.append(cel);
    });
    g.append(svg('text', { x: LAB + q.colunas.length * CEL + 6, y: y + 16, class: 'qc-total' }, num(l.total)));
  });
  return el('div', {},
    el('div', { class: 'rolagem' }, g),
    el('p', { class: 'miudo', texto: 'Cor mais forte, mais registros naquele período. Cinza claro: nenhum registro (a plataforma não mandou ou você não usou). Clique num quadrinho para ver o Espelho só daquele período.' }),
    verTabela(tabela(['Plataforma', ...q.colunas.map(rotuloPeriodo), 'Total'], q.linhas.map((l) => [l.nome, ...l.valores.map((v) => num(v)), num(l.total)]))));
}

function mostrarComPeriodo(resultado, dados, exemplo) {
  const ext = extensao(dados);
  const area = el('div');
  const desenharRecorte = (d) => {
    const f = analisarProfundo(d);
    desenhar(area, montarEspelho(d), f, exemplo, !exemplo && f.total ? el('div', {}, blocoDoacaoRede(d.eventos, f.periodo.dias), blocoDoacao(d.eventos, f.periodo.dias)) : null);
  };
  if (!ext) { resultado.replaceChildren(area); desenharRecorte(dados); return; }
  const inDe = el('input', { type: 'date', id: 'periodo-de', min: ext.de, max: ext.ate, value: ext.de });
  const inAte = el('input', { type: 'date', id: 'periodo-ate', min: ext.de, max: ext.ate, value: ext.ate });
  const escala = el('select', { id: 'periodo-escala' }, el('option', { value: 'mes', texto: 'Mês a mês' }), el('option', { value: 'ano', texto: 'Ano a ano' }));
  const quadro = el('div');
  const resumo = el('p', { class: 'periodo-resumo', 'aria-live': 'polite' });
  const aplicar = (de, ate) => {
    de = de < ext.de ? ext.de : de; ate = ate > ext.ate ? ext.ate : ate;
    if (de > ate) [de, ate] = [ate, de];
    inDe.value = de; inAte.value = ate;
    const d = recortar(dados, de, ate);
    resumo.textContent = `Mostrando de ${isoBr(de)} a ${isoBr(ate)}: ${num(d.eventos.length)} registros${de === ext.de && ate === ext.ate ? ' (tudo o que você carregou)' : ` de ${num(dados.eventos.length)}`}.`;
    quadro.replaceChildren(quadroConsumo(dados.eventos, escala.value, de, ate, aplicar));
    desenharRecorte(d);
  };
  inDe.addEventListener('change', () => aplicar(inDe.value || ext.de, inAte.value || ext.ate));
  inAte.addEventListener('change', () => aplicar(inDe.value || ext.de, inAte.value || ext.ate));
  escala.addEventListener('change', () => aplicar(inDe.value, inAte.value));
  const atalho = (texto, de, ate) => el('button', { type: 'button', class: 'botao-link', texto, onclick: () => aplicar(de, ate) });
  resultado.replaceChildren(
    el('section', { class: 'painel periodo' },
      el('h2', { texto: 'Seu consumo ao longo do tempo' }),
      el('div', { class: 'periodo-campos' },
        el('label', {}, 'De ', inDe), el('label', {}, 'Até ', inAte), el('label', {}, 'Ver ', escala)),
      el('p', { class: 'periodo-atalhos' }, 'Atalhos: ',
        ...[atalho('tudo', ext.de, ext.ate), atalho('últimos 30 dias', menosDias(ext.ate, 29), ext.ate), atalho('últimos 12 meses', menosDias(ext.ate, 364), ext.ate),
          ...ext.anos.map((y) => atalho(String(y), `${y}-01-01`, `${y}-12-31`))].flatMap((b, i) => (i ? [' · ', b] : [b]))),
      resumo, quadro),
    area);
  aplicar(ext.de, ext.ate);
}
