// Rodadas: criar (convite), acompanhar ao vivo, e os relatórios publicados,
// cada um com o botão que refaz a conta neste navegador.
import { el, api, pct, num, curto, quando, sha256, canonico, conferirAssinatura, assinar, ed25519Disponivel, barras, tabela, verTabela, copiar, aviso } from './comum.js';
import { calcularResultados, diferencas, normalizarFonte, VERSAO_METODOLOGIA } from '/js/relatorio.mjs';
import { linkDoConvite, recusaDoTopico } from '/js/convite.mjs';
import { topoDePagina } from './paginas.js';
import { aoSair } from './app.js';
import { identidadeOuNova, publicar, agoraIso } from './notas.js';

const sortearCodigo = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function montar(raiz, resto, params) {
  if (resto[0]) return rodada(raiz, resto[0], params);
  const listaRodadas = el('div', { class: 'lista-rodadas' }, el('p', { class: 'miudo', texto: 'Consultando o nó…' }));
  const listaRelatorios = el('div', { class: 'relatorios' }, el('p', { class: 'miudo', texto: 'Consultando o nó…' }));
  raiz.append(
    topoDePagina('Rodadas e relatórios', 'Numa rodada, várias pessoas fazem a mesma busca na mesma hora, cada uma na sua conta. O relatório mostra quanto as listas se parecem e onde entram os anúncios.'),
    el('div', { class: 'faixa' },
      el('div', { class: 'duas-colunas' },
        formularioNova(),
        el('section', { class: 'painel' }, el('h2', { texto: 'Rodadas na rede' }), listaRodadas))),
    el('div', { class: 'faixa faixa-clara' },
      el('div', { class: 'faixa-cabeca' },
        el('h2', { texto: 'Relatórios publicados' }),
        el('p', { texto: 'Cada relatório é assinado pelo autor e lista as sessões que usou. O nó refaz a conta ao receber, e você pode refazer aqui.' })),
      listaRelatorios));

  try {
    const r = await api('/v1/resumo');
    listaRodadas.replaceChildren(...(r.rodadas.length ? [tabela(['Tópico', 'Pessoas', 'Sessões', 'Última', ''],
      r.rodadas.map((x) => [x.topico || '—', num(x.perfis), num(x.sessoes), quando(x.ultima), el('a', { href: `#/rodada/${x.codigo}`, texto: x.temRelatorio ? 'Ver relatório' : 'Acompanhar' })]))]
      : [el('p', { texto: 'Nenhuma rodada recebeu sessões ainda. Crie a primeira ao lado e mande o convite.' })]));
  } catch { listaRodadas.replaceChildren(aviso('O nó não respondeu. Recarregue em instantes.', 'erro')); }
  try {
    const { relatorios } = await api('/v1/relatorios');
    listaRelatorios.replaceChildren(...(relatorios.length ? relatorios.map(cartaoRelatorio)
      : [el('p', { class: 'vazio', texto: 'Ainda não há relatório publicado neste nó. O primeiro sai da primeira rodada com pelo menos cinco pessoas.' })]));
  } catch { listaRelatorios.replaceChildren(aviso('Os relatórios não carregaram. Recarregue em instantes.', 'erro')); }
}

function formularioNova() {
  const topico = el('input', { id: 'nr-topico', required: true, maxlength: 60, placeholder: 'ex.: reforma tributária' });
  const data = el('input', { id: 'nr-quando', type: 'datetime-local', required: true });
  const saida = el('div', { 'aria-live': 'polite' });
  const form = el('form', { class: 'formulario', novalidate: true },
    el('label', { for: 'nr-topico', texto: 'O que todos vão buscar' }), topico,
    el('label', { for: 'nr-quando', texto: 'Quando (todos buscam na mesma hora)' }), data,
    el('button', { type: 'submit', class: 'botao', texto: 'Criar a rodada' }), saida);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!topico.value.trim() || !data.value) { saida.replaceChildren(aviso('Preencha o tópico e a hora.', 'erro')); return; }
    const recusa = recusaDoTopico(topico.value);
    if (recusa) { saida.replaceChildren(aviso(`Troque a busca: ${recusa}.`, 'erro')); return; }
    const codigo = sortearCodigo();
    const hora = new Date(data.value).toLocaleString('pt-BR', { dateStyle: 'full', timeStyle: 'short' });
    location.hash = `#/rodada/${codigo}?${new URLSearchParams({ topico: topico.value.trim(), quando: hora })}`;
  });
  return el('section', { class: 'painel painel-destaque' },
    el('h2', { texto: 'Criar uma rodada' }),
    el('p', { class: 'miudo', texto: 'O código é sorteado neste navegador. Nada vai para o nó até alguém enviar uma sessão com ele.' }),
    form);
}

// Fechar a rodada: este navegador baixa as sessões, faz a conta, assina e publica.
// É a mesma conta de bin/rodada.mjs, e qualquer pessoa pode refazer.
function formularioFechar(codigo, topico, depois) {
  const titulo = el('input', { id: 'fr-titulo', required: true, maxlength: 200, value: `${topico || 'Rodada'} no YouTube, ${new Date().toLocaleDateString('pt-BR')}` });
  const ciente = el('input', { id: 'fr-ciente', type: 'checkbox' });
  const botao = el('button', { type: 'submit', class: 'botao', texto: 'Fechar a rodada e publicar' });
  const saida = el('div', { 'aria-live': 'polite' });
  const form = el('form', { class: 'formulario', novalidate: true },
    el('label', { for: 'fr-titulo', texto: 'Título do relatório' }), titulo,
    el('label', { class: 'linha-marcar' }, ciente, ' Todos os participantes já enviaram. Sei que o relatório publicado não se apaga.'),
    botao, saida);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!titulo.value.trim() || !ciente.checked) { saida.replaceChildren(aviso('Preencha o título e marque a caixa de confirmação.', 'erro')); return; }
    botao.disabled = true;
    try {
      if (!(await ed25519Disponivel())) throw new Error('este navegador não assina; use um Chrome, Edge, Firefox ou Safari atualizado');
      saida.replaceChildren(aviso('Baixando as sessões e fazendo a conta…'));
      const r = await api(`/v1/rodadas/${codigo}`);
      const lotes = [];
      for (const h of r.lotes) {
        const o = await api(`/v1/objetos/${h}`);
        if ((await sha256(canonico(o))) !== h || o.tipo !== 'lote') throw new Error('o nó entregou uma sessão que não bate com o próprio código');
        lotes.push({ hash: h, lote: o.lote });
      }
      const id = await identidadeOuNova();
      await publicar(await assinar({ tipo: 'relatorio', titulo: titulo.value.trim(), rodada: codigo, lotes: r.lotes, metodologia: await metodologiaDoNavegador(), resultados: calcularResultados(lotes), autor: id.publica, criado: agoraIso() }, id));
      saida.replaceChildren();
      await depois();
    } catch (err) {
      saida.replaceChildren(aviso(`Não publicou: ${err.message}.`, 'erro'));
      botao.disabled = false;
    }
  });
  return el('section', { class: 'painel painel-destaque' }, el('h2', { texto: 'Fechar esta rodada' }),
    el('p', { texto: 'O seu navegador faz a conta e assina o relatório com a sua identidade de autor, a mesma das notas. Se você ainda não tem uma, ela é criada agora e fica só neste navegador.' }), form);
}

// Quem recebeu o link: três passos, sem código para digitar.
function passosDoConvidado(codigo, { topico, quando }) {
  return el('section', { class: 'painel painel-destaque' },
    el('h2', { texto: 'Como participar' }),
    quando ? el('p', {}, 'Quando: ', el('strong', { texto: quando }), '. Pode instalar antes e fazer a busca na hora.') : null,
    el('ol', { class: 'passos' },
      el('li', {}, 'Num computador, com Chrome ou Edge, ', el('a', { href: '#/instalar', target: '_blank', rel: 'noopener', texto: 'instale a extensão' }), '. Leva dois minutos, e só na primeira vez.'),
      el('li', { texto: 'Na hora marcada, clique no botão abaixo. A extensão abre a página da rodada e mostra o que fazer.' }),
      el('li', { texto: 'Faça a busca duas vezes e envie. Vão só essas duas buscas, sem nada que identifique você.' })),
    el('a', { class: 'botao', href: linkDoConvite(codigo, topico), target: '_blank', rel: 'noopener noreferrer', texto: 'Entrar na rodada' }),
    el('p', { class: 'miudo', texto: 'O YouTube aparece primeiro. Espere uns 15 segundos: a página da rodada abre sozinha. Se ficar só no YouTube, a extensão ainda não está instalada neste navegador. No celular não funciona.' }));
}

async function rodada(raiz, codigo, params) {
  if (!/^[0-9a-f]{16}$/.test(codigo)) { raiz.append(topoDePagina('Rodada não encontrada', 'O código de uma rodada tem 16 caracteres, de 0 a 9 e de a até f.')); return; }
  const vivo = el('div', { class: 'ao-vivo', 'aria-live': 'polite' });
  const relatorios = el('div', { class: 'relatorios' });
  const fechar = el('div');
  const partes = [];
  // Quem veio pelo convite não vê o botão de fechar: um clique adiantado publicaria o
  // relatório sem quem ainda não enviou. Quem organiza usa o endereço sem "convite".
  const convidado = !!params.convite && !recusaDoTopico(params.topico);
  const falta = convidado && params.convite !== 'enviado';
  if (falta) partes.push(passosDoConvidado(codigo, params));
  else if (params.topico && !convidado) {
    const link = `${location.origin}/#/rodada/${codigo}?${new URLSearchParams({ topico: params.topico, quando: params.quando || '', convite: '1' })}`;
    const convite = `Você está convidado para uma rodada do Observatório de feed.\n\nVárias pessoas fazem a mesma busca no YouTube, na mesma hora, cada uma na sua conta. Depois dá para ver o quanto a lista muda de uma pessoa para outra. Leva cinco minutos e ninguém é identificado.\n\nBusca: "${params.topico}"\n${params.quando ? `Quando: ${params.quando}\n` : ''}Onde: num computador, com Chrome ou Edge\n\nAbra o link no computador e siga os três passos:\n${link}`;
    const botao = el('button', { type: 'button', class: 'botao-secundario', texto: 'Copiar o convite' });
    botao.addEventListener('click', () => copiar(convite, botao));
    partes.push(el('section', { class: 'painel painel-destaque' },
      el('h2', { texto: 'Convite pronto' }),
      el('p', { texto: 'Mande este texto aos participantes. Guarde o endereço desta página: é por ela, e não pelo link do convite, que você acompanha e fecha a rodada.' }),
      el('pre', { class: 'convite', texto: convite }), botao));
  }
  raiz.append(
    falta
      ? topoDePagina('Você foi convidado para uma rodada', `Todos vão buscar “${params.topico}” no YouTube, cada um na sua conta. Depois dá para ver o quanto a lista muda de uma pessoa para outra.`)
      : topoDePagina(params.topico ? `Rodada: ${params.topico}` : 'Rodada de auditoria', `Código ${codigo}`),
    el('div', { class: 'faixa' }, ...partes, el('section', { class: 'painel' }, el('h2', { texto: 'Ao vivo' }), vivo)),
    el('div', { class: 'faixa faixa-clara' }, el('div', { class: 'faixa-cabeca' }, el('h2', { texto: 'Relatório' })), fechar, relatorios));

  let ultimo = -1;
  const consultar = async () => {
    try {
      const r = await api(`/v1/rodadas/${codigo}`);
      const prev = r.previa;
      if (r.topico && !params.topico) raiz.querySelector('h1').textContent = `Rodada: ${r.topico}`;
      vivo.replaceChildren(...[
        el('div', { class: 'numeros numeros-compactos' },
          el('div', { class: 'numero' }, el('span', { class: 'numero-n', texto: num(r.perfis) }), el('span', { class: 'numero-r', texto: r.perfis === 1 ? 'pessoa enviou' : 'pessoas enviaram' })),
          el('div', { class: 'numero' }, el('span', { class: 'numero-n', texto: num(r.sessoes) }), el('span', { class: 'numero-r', texto: 'sessões recebidas' })),
          el('div', { class: 'numero' }, el('span', { class: 'numero-n', texto: prev ? pct(prev.semelhanca) : '—' }), el('span', { class: 'numero-r', texto: 'semelhança média até agora' }))),
        el('div', { class: 'progresso', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 5, 'aria-valuenow': Math.min(5, r.perfis), 'aria-label': 'pessoas até o mínimo de cinco' }, larguraProgresso(r.perfis)),
        el('p', { class: 'miudo', texto: r.perfis >= 5 ? 'Mínimo de cinco pessoas atingido: a rodada pode ser fechada e o relatório publicado.' : `${r.perfis === 4 ? 'Falta 1 pessoa' : `Faltam ${5 - r.perfis} pessoas`} para o mínimo de cinco. Esta página se atualiza sozinha a cada 10 segundos.` }),
        prev ? el('p', { class: 'miudo', texto: 'A prévia muda a cada envio e não vale como resultado: o número oficial é o do relatório assinado.' }) : null].filter(Boolean));
      if (r.relatorios.length !== ultimo) {
        ultimo = r.relatorios.length;
        if (ultimo) fechar.replaceChildren();
        if (!r.relatorios.length) relatorios.replaceChildren(el('p', { class: 'vazio', texto: convidado ? 'Ainda sem relatório. Quem organizou a rodada publica quando todos tiverem enviado, e ele aparece aqui.' : 'Ainda sem relatório. Com cinco pessoas ou mais, o botão para fechar a rodada aparece aqui.' }));
        else {
          const { relatorios: todos } = await api('/v1/relatorios');
          relatorios.replaceChildren(...todos.filter((x) => r.relatorios.includes(x.hash)).map(cartaoRelatorio));
        }
      }
      if (r.perfis >= 5 && !r.relatorios.length && !fechar.childElementCount && !convidado) fechar.replaceChildren(formularioFechar(codigo, r.topico, consultar));
    } catch { vivo.replaceChildren(aviso('O nó não respondeu. Tento de novo em 10 segundos.', 'erro')); }
  };
  await consultar();
  const relogio = setInterval(() => { if (!document.hidden) consultar(); }, 10000);
  aoSair(() => clearInterval(relogio));
}

function larguraProgresso(n) {
  const b = el('span', { class: 'progresso-barra' });
  b.style.width = `${Math.min(100, (n / 5) * 100)}%`;
  return b;
}

// O que o número permite dizer, em frases. Relatório antigo não traz estes campos.
function leituraDoPar(p) {
  const f = [];
  if (p.perfis < 2) return el('p', { class: 'miudo', texto: 'Só um perfil enviou: não há com quem comparar.' });
  if (p.faixa) f.push(`Com ${num(p.perfis)} perfis, a semelhança fica entre ${pct(p.faixa.de)} e ${pct(p.faixa.ate)}. Quanto mais gente, mais estreita a faixa.`);
  if (p.controle) {
    f.push(p.controle.pessoas
      ? `Quando a mesma pessoa repetiu a busca, a lista ficou ${pct(p.controle.semelhanca)} igual (${p.controle.pessoas === 1 ? '1 pessoa repetiu' : `${num(p.controle.pessoas)} pessoas repetiram`}). Trocar de pessoa mudou ${num(p.personalizacao * 100)} pontos a mais: essa é a parte que pode ser personalização.`
      : 'Ninguém repetiu a busca, então não dá para separar o que é personalização do que muda sozinho a cada busca.');
  }
  if (p.autores?.profundidade && p.perfis >= 3) {
    const s = p.autores.somem;
    f.push(s.length
      ? `Nas ${num(p.autores.profundidade)} primeiras posições, ${num(s.length)} de ${num(p.autores.frequentes)} canais vistos por metade das pessoas ou mais não apareceram para alguém. O mais visto deles apareceu para ${num(s[0].viram)} e faltou para ${num(s[0].naoViram)}.`
      : `Nas ${num(p.autores.profundidade)} primeiras posições, nenhum canal frequente faltou para ninguém.`);
  }
  return f.length ? el('ul', { class: 'lista' }, ...f.map((texto) => el('li', { texto }))) : null;
}

const ROTULO_FAIXA = (f) => (f.ate == null ? `${f.de}º em diante` : `${f.de}º a ${f.ate}º`);

export function cartaoRelatorio({ hash, relatorio: r, conferenciaDoNo: c }) {
  const selo = c.confere ? ['bom', 'O nó refez a conta: confere'] : c.confere === false ? ['ruim', 'O nó refez a conta: NÃO confere'] : ['neutro', 'O nó não tem todas as sessões para refazer a conta'];
  const res = r.resultados || {};
  const corpo = el('article', { class: 'relatorio' },
    el('div', { class: 'relatorio-cabeca' },
      el('h3', { texto: r.titulo }),
      el('p', { class: `selo selo-${selo[0]}`, texto: selo[1] + (c.metodologiaIgual === false ? ', com código de análise diferente do deste nó' : '') })),
    el('p', { class: 'miudo', texto: `Publicado em ${quando(r.criado)}. ${num(r.lotes.length)} sessões doadas, autor ${curto(r.autor)}, código ${curto(hash)}` }));
  if (res.pares?.length) {
    for (const p of res.pares) {
      corpo.append(el('div', { class: 'numeros numeros-compactos' },
        el('div', { class: 'numero' }, el('span', { class: 'numero-n', texto: p.perfis < 2 ? '—' : pct(p.semelhanca) }), el('span', { class: 'numero-r', texto: `de semelhança entre ${p.perfis} perfis buscando “${p.topico}”` })),
        el('div', { class: 'numero' }, el('span', { class: 'numero-n', texto: p.perfis < 2 ? '—' : pct(p.comunsTopo10) }), el('span', { class: 'numero-r', texto: 'dos 10 primeiros itens em comum' })),
        el('div', { class: 'numero' }, el('span', { class: 'numero-n', texto: num(p.emTodos) }), el('span', { class: 'numero-r', texto: 'itens que todos receberam' }))),
        leituraDoPar(p) || '');
    }
  }
  if (res.anunciosPorFaixa?.some((f) => f.total)) {
    const faixas = res.anunciosPorFaixa.filter((f) => f.total);
    corpo.append(el('figure', {}, el('figcaption', { texto: 'Parcela de anúncios em cada faixa de posição' }),
      barras(faixas.map((f) => ({ rotulo: ROTULO_FAIXA(f), valor: f.parcela || 0 })), { formato: pct })));
  }
  if (res.pares?.length) {
    corpo.append(verTabela(tabela(['Tópico', 'Rede', 'Perfis', 'Semelhança', 'Em comum no topo 10', 'Anúncios por perfil'],
      res.pares.map((p) => [p.topico, p.plataforma, p.perfis, p.perfis < 2 ? '—' : pct(p.semelhanca), p.perfis < 2 ? '—' : pct(p.comunsTopo10), p.anunciosPorPerfil.map(pct).join(', ')]))));
  }
  const saida = el('ol', { class: 'conferencia', 'aria-live': 'polite' });
  const botao = el('button', { type: 'button', class: 'botao', texto: 'Refazer a conta no meu navegador' });
  botao.addEventListener('click', () => refazer(hash, r, saida, botao));
  corpo.append(el('div', { class: 'relatorio-pe' }, botao), saida);
  return corpo;
}

async function metodologiaDoNavegador() {
  const textos = await Promise.all(['/js/analise.mjs', '/js/relatorio.mjs'].map(async (u) => normalizarFonte(await (await fetch(u)).text())));
  return { versao: VERSAO_METODOLOGIA, codigo: await sha256(textos.join('\n---\n')) };
}

async function refazer(hash, r, saida, botao) {
  botao.disabled = true;
  const passos = [];
  const passo = (texto, estado = 'ok') => { passos.push([texto, estado]); mostrar(); return passos.length - 1; };
  const mostrar = () => saida.replaceChildren(...passos.map(([t, e]) => el('li', { class: `passo-${e}`, texto: t })));
  try {
    passo((await sha256(canonico(r))) === hash ? 'O relatório bate com o próprio código: ninguém mexeu nele depois de assinado.' : 'O relatório NÃO bate com o próprio código.', (await sha256(canonico(r))) === hash ? 'ok' : 'erro');
    const sig = await conferirAssinatura(r, r.autor);
    passo(sig === null ? 'Este navegador não confere assinaturas Ed25519. Use um Chrome, Edge ou Firefox atualizado.' : sig ? 'A assinatura do autor confere.' : 'A assinatura do autor NÃO confere.', sig === null ? 'aviso' : sig ? 'ok' : 'erro');
    const i = passo(`Baixando as sessões: 0 de ${r.lotes.length}…`, 'andando');
    const lotes = [];
    let ruins = 0;
    for (const [k, h] of r.lotes.entries()) {
      const o = await api(`/v1/objetos/${h}`);
      if ((await sha256(canonico(o))) !== h || o.tipo !== 'lote') ruins++;
      else lotes.push({ hash: h, lote: o.lote });
      if (k % 10 === 0) { passos[i][0] = `Baixando as sessões: ${k + 1} de ${r.lotes.length}…`; mostrar(); }
    }
    passos[i] = [`${lotes.length} sessões baixadas, cada uma conferida pelo próprio código${ruins ? `; ${ruins} não bateram` : ''}.`, ruins ? 'erro' : 'ok'];
    mostrar();
    const met = await metodologiaDoNavegador();
    passo(met.codigo === r.metodologia.codigo ? 'O código de análise é o mesmo que o autor usou.' : 'O código de análise deste nó é diferente do que o autor usou; a conta pode divergir por isso.', met.codigo === r.metodologia.codigo ? 'ok' : 'aviso');
    const difs = diferencas(r.resultados, calcularResultados(lotes));
    passo(difs.length ? `A conta NÃO confere em ${difs.length} ponto(s): ${difs.slice(0, 3).join('; ')}` : 'Seu navegador refez a conta: os números conferem.', difs.length ? 'erro' : 'ok');
  } catch (e) {
    passo('A conferência parou: ' + e.message, 'erro');
  }
  botao.disabled = false;
}
