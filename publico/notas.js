// Notas de contexto: buscar, ler o espectro de respaldo, escrever e avaliar.
// A identidade de autor é um par de chaves Ed25519 criado neste navegador e
// guardado só nele; quem quiser leva para outro aparelho pelo arquivo.
import { el, api, pct, curto, quando, gerarIdentidade, assinar, ed25519Disponivel, baixarJson, aviso } from './comum.js';
import { topoDePagina } from './paginas.js';

const CHAVE_LOCAL = 'observatorio:identidade';
const NIVEL = { forte: 'Respaldo forte', parcial: 'Respaldo parcial', fraco: 'Respaldo fraco', contesta: 'Contesta' };
const TIPO_EV = { fonte_primaria: 'Fonte primária', registro: 'Registro datado', dados: 'Dados auditáveis' };

export const identidade = () => { try { const i = JSON.parse(localStorage.getItem(CHAVE_LOCAL)); return i?.publica && i?.privada ? i : null; } catch { return null; } };
export const agoraIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, '.000Z');

export async function publicar(obj) {
  return api('/v1/objetos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(obj), credentials: 'omit' });
}

export async function montar(raiz, resto, params) {
  const lista = el('div', { class: 'notas' });
  const titulo = el('h2', { texto: 'Notas recentes' });
  const busca = el('input', { id: 'alvo', type: 'search', placeholder: 'https://www.youtube.com/watch?v=…', value: params.alvo || '' });
  const form = el('form', { class: 'busca', role: 'search' },
    el('label', { for: 'alvo', texto: 'Endereço de um vídeo ou página, ou código de 64 caracteres de um conteúdo, autor ou relatório' }),
    el('div', { class: 'busca-linha' }, busca, el('button', { type: 'submit', class: 'botao', texto: 'Buscar notas' })));
  form.addEventListener('submit', (e) => { e.preventDefault(); buscar(busca.value.trim(), lista, titulo); });

  raiz.append(
    topoDePagina('Notas de contexto', 'Uma nota não diz “verdadeiro” ou “falso”. Ela traz fonte, e quem lê registra quanto respaldo ela tem. Quem discorda contesta com evidência, e a contestação fica à vista.'),
    el('div', { class: 'faixa' },
      form,
      el('div', { class: 'duas-colunas duas-colunas-larga' },
        el('section', {}, titulo, lista),
        el('aside', {}, painelIdentidade(), formularioNota(() => buscar(busca.value.trim(), lista, titulo))))));

  if (params.alvo) buscar(params.alvo, lista, titulo);
  else recentes(lista);
}

// Usada ao fechar uma rodada: quem ainda não tem identidade ganha uma na hora.
export async function identidadeOuNova() {
  const i = identidade() || await gerarIdentidade();
  localStorage.setItem(CHAVE_LOCAL, JSON.stringify(i));
  return i;
}

async function recentes(lista) {
  try {
    const { notas } = await api('/v1/notas?recentes=1');
    lista.replaceChildren(...(notas.length ? notas.map(cartaoNota) : [el('p', { class: 'vazio', texto: 'Nenhuma nota publicada ainda neste nó. Escreva a primeira ao lado: basta um endereço, o texto e uma fonte.' })]));
  } catch { lista.replaceChildren(aviso('As notas não carregaram. Recarregue em instantes.', 'erro')); }
}

async function buscar(v, lista, titulo) {
  if (!v) { titulo.textContent = 'Notas recentes'; return recentes(lista); }
  const tipos = /^https:\/\//.test(v) ? ['endereco'] : /^[0-9a-f]{64}$/.test(v) ? ['conteudo', 'autor', 'relatorio'] : null;
  if (!tipos) { lista.replaceChildren(aviso('Cole um endereço que comece com https:// ou um código de 64 caracteres.', 'erro')); return; }
  titulo.textContent = 'Notas sobre este alvo';
  try {
    const todas = [];
    for (const t of tipos) todas.push(...(await api(`/v1/notas?alvo_tipo=${t}&alvo_valor=${encodeURIComponent(v)}`)).notas);
    lista.replaceChildren(...(todas.length ? todas.map(cartaoNota) : [el('p', { class: 'vazio', texto: 'Ninguém escreveu sobre isso ainda. Se você tem uma fonte, escreva a primeira nota ao lado.' })]));
  } catch { lista.replaceChildren(aviso('A busca falhou. Tente de novo em instantes.', 'erro')); }
}

function linkSeguro(ref) {
  if (/^https:\/\/\S+$/.test(ref)) return el('a', { href: ref, rel: 'noopener noreferrer nofollow', target: '_blank', texto: ref });
  return el('code', { texto: ref });
}

// Barra empilhada do espectro: quatro níveis, cada um com a sua parcela.
function barraEspectro(e) {
  const barra = el('div', { class: 'espectro', role: 'img', 'aria-label': Object.keys(NIVEL).map((k) => `${NIVEL[k]} ${pct(e.parcela[k])}`).join(', ') });
  for (const k of Object.keys(NIVEL)) {
    if (!e.parcela[k]) continue;
    const s = el('span', { class: `espectro-${k}`, title: `${NIVEL[k]}: ${pct(e.parcela[k])}` });
    s.style.flexGrow = String(e.parcela[k]);
    barra.append(s);
  }
  return el('div', {}, barra,
    el('ul', { class: 'legenda' }, Object.keys(NIVEL).map((k) => el('li', {}, el('span', { class: `chip espectro-${k}`, 'aria-hidden': 'true' }), `${NIVEL[k]}: ${pct(e.parcela[k])} (${e.contas[k]})`))));
}

function cartaoNota({ hash, nota: n, vigente, espectro: e }) {
  const alvo = n.alvo.tipo === 'endereco' ? linkSeguro(n.alvo.valor) : el('code', { texto: `${n.alvo.tipo} ${curto(n.alvo.valor, 16)}` });
  const c = el('article', { class: 'nota' + (vigente ? '' : ' nota-antiga') },
    el('p', { class: 'nota-alvo' }, 'Sobre ', alvo),
    vigente ? null : el('p', { class: 'miudo', texto: 'Versão anterior: o autor revisou esta nota.' }),
    el('p', { class: 'nota-texto', texto: n.texto }),
    el('ul', { class: 'evidencias' }, n.evidencias.map((x) => el('li', {}, el('span', { class: 'ev-tipo', texto: TIPO_EV[x.tipo] || x.tipo }), ' ', linkSeguro(x.ref), x.descricao ? `: ${x.descricao}` : ''))));
  if (e.avaliacoes) c.append(barraEspectro(e));
  c.append(el('p', { class: 'miudo', texto: `${e.avaliacoes} avaliação(ões)${e.contasEmBloco ? `, ${e.contasEmBloco} de contas que votam sempre juntas e pesam como bloco` : ''}. Escrita em ${quando(n.criado)} pelo autor ${curto(n.autor)}` }));
  for (const ct of e.contestacoes) {
    c.append(el('div', { class: 'contestacao' },
      el('p', {}, el('strong', { texto: 'Contestação: ' }), ct.justificativa),
      el('ul', { class: 'evidencias' }, (ct.evidencias || []).map((x) => el('li', {}, linkSeguro(x.ref))))));
  }
  if (vigente) c.append(formularioAvaliacao(hash, n.autor));
  return c;
}

function painelIdentidade() {
  const caixa = el('section', { class: 'painel', 'aria-live': 'polite' });
  const desenhar = async () => {
    const id = identidade();
    if (!(await ed25519Disponivel())) { caixa.replaceChildren(el('h2', { texto: 'Sua identidade de autor' }), aviso('Este navegador não cria assinaturas Ed25519. Use um Chrome, Edge, Firefox ou Safari atualizado para escrever e avaliar.', 'erro')); return; }
    if (!id) {
      const importar = el('input', { type: 'file', accept: '.json', id: 'imp-id', class: 'visualmente-oculto' });
      importar.addEventListener('change', async () => {
        try { const j = JSON.parse(await importar.files[0].text()); if (!j.publica || !j.privada) throw new Error(); localStorage.setItem(CHAVE_LOCAL, JSON.stringify({ publica: j.publica, privada: j.privada })); desenhar(); } catch { caixa.append(aviso('Esse arquivo não é uma identidade do observatório.', 'erro')); }
      });
      caixa.replaceChildren(el('h2', { texto: 'Sua identidade de autor' }),
        el('p', { texto: 'Para escrever ou avaliar, crie uma identidade. É um par de chaves gerado aqui: sem cadastro, sem e-mail. Fica guardada só neste navegador.' }),
        el('div', { class: 'acoes' },
          el('button', { type: 'button', class: 'botao', texto: 'Criar identidade', onclick: async () => { localStorage.setItem(CHAVE_LOCAL, JSON.stringify(await gerarIdentidade())); desenhar(); } }),
          el('label', { for: 'imp-id', class: 'botao-secundario', texto: 'Trazer de outro aparelho' }), importar));
    } else {
      caixa.replaceChildren(el('h2', { texto: 'Sua identidade de autor' }),
        el('p', {}, 'Você assina como ', el('code', { texto: curto(id.publica, 16) }), '.'),
        el('p', { class: 'miudo', texto: 'Se limpar os dados do navegador, ela se perde. Baixe uma cópia e guarde em lugar seguro: quem tiver o arquivo assina em seu nome.' }),
        el('div', { class: 'acoes' },
          el('button', { type: 'button', class: 'botao-secundario', texto: 'Baixar cópia', onclick: () => baixarJson('identidade-observatorio.json', id) }),
          el('button', { type: 'button', class: 'botao-texto', texto: 'Esquecer neste navegador', onclick: () => { if (confirm('Esquecer a identidade neste navegador? Sem a cópia, você não assina mais com ela.')) { localStorage.removeItem(CHAVE_LOCAL); desenhar(); } } })));
    }
  };
  desenhar();
  return caixa;
}

function campoEvidencia(prefixo) {
  return el('fieldset', { class: 'evidencia' },
    el('legend', { texto: 'Evidência' }),
    el('label', { for: `${prefixo}-ev-tipo`, texto: 'Tipo' }),
    el('select', { id: `${prefixo}-ev-tipo` }, Object.entries(TIPO_EV).map(([v, t]) => el('option', { value: v, texto: t }))),
    el('label', { for: `${prefixo}-ev-ref`, texto: 'Endereço da fonte' }),
    el('input', { id: `${prefixo}-ev-ref`, type: 'url', placeholder: 'https://…', maxlength: 500 }),
    el('label', { for: `${prefixo}-ev-desc`, texto: 'O que a fonte mostra (opcional)' }),
    el('input', { id: `${prefixo}-ev-desc`, maxlength: 300 }));
}
const lerEvidencia = (raiz, prefixo) => {
  const ref = raiz.querySelector(`#${prefixo}-ev-ref`).value.trim();
  if (!ref) return [];
  const desc = raiz.querySelector(`#${prefixo}-ev-desc`).value.trim();
  return [{ tipo: raiz.querySelector(`#${prefixo}-ev-tipo`).value, ref, ...(desc ? { descricao: desc } : {}) }];
};

function formularioNota(depois) {
  const saida = el('div', { 'aria-live': 'polite' });
  const form = el('form', { class: 'formulario', novalidate: true },
    el('label', { for: 'nn-alvo', texto: 'Endereço do vídeo ou página' }),
    el('input', { id: 'nn-alvo', type: 'url', required: true, placeholder: 'https://…' }),
    el('label', { for: 'nn-texto', texto: 'O contexto que falta (até 2.000 caracteres)' }),
    el('textarea', { id: 'nn-texto', rows: 5, maxlength: 2000, required: true }),
    campoEvidencia('nn'),
    el('button', { type: 'submit', class: 'botao', texto: 'Publicar a nota' }), saida);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = identidade();
    if (!id) { saida.replaceChildren(aviso('Crie a sua identidade de autor acima antes de publicar.', 'erro')); return; }
    const alvo = form.querySelector('#nn-alvo').value.trim(), texto = form.querySelector('#nn-texto').value.trim();
    const evidencias = lerEvidencia(form, 'nn');
    if (!/^https:\/\/\S{4,}$/.test(alvo)) { saida.replaceChildren(aviso('O endereço precisa começar com https://.', 'erro')); return; }
    if (!texto || !evidencias.length) { saida.replaceChildren(aviso('Escreva o texto e informe ao menos uma fonte.', 'erro')); return; }
    if (!confirm('O que entra no nó fica público e não se apaga. Publicar esta nota?')) return;
    try {
      const nota = await assinar({ tipo: 'nota', alvo: { tipo: 'endereco', valor: alvo }, texto, evidencias, autor: id.publica, criado: agoraIso() }, id);
      await publicar(nota);
      form.reset();
      saida.replaceChildren(aviso('Nota publicada. Ela já aparece na lista.', 'bom'));
      document.getElementById('alvo').value = alvo;
      depois();
    } catch (err) { saida.replaceChildren(aviso(`O nó recusou a nota: ${err.message}`, 'erro')); }
  });
  return el('section', { class: 'painel' }, el('h2', { texto: 'Escrever uma nota' }), form);
}

function formularioAvaliacao(hashNota, autorDaNota) {
  if (identidade()?.publica === autorDaNota) return el('p', { class: 'miudo avaliar', texto: 'Esta nota é sua. Quem escreve não avalia a própria nota: o espectro só conta a opinião de outras pessoas.' });
  const p = `av-${hashNota.slice(0, 8)}`;
  const saida = el('div', { 'aria-live': 'polite' });
  const nivel = el('select', { id: `${p}-nivel` }, Object.entries(NIVEL).map(([v, t]) => el('option', { value: v, texto: t })));
  const form = el('form', { class: 'formulario formulario-compacto', novalidate: true },
    el('label', { for: `${p}-nivel`, texto: 'Quanto respaldo esta nota tem?' }), nivel,
    el('label', { for: `${p}-just`, texto: 'Por quê (até 1.000 caracteres)' }),
    el('textarea', { id: `${p}-just`, rows: 3, maxlength: 1000 }),
    campoEvidencia(p),
    el('p', { class: 'miudo', texto: 'Para contestar, a evidência é obrigatória.' }),
    el('button', { type: 'submit', class: 'botao', texto: 'Publicar a avaliação' }), saida);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = identidade();
    if (!id) { saida.replaceChildren(aviso('Crie a sua identidade de autor antes de avaliar.', 'erro')); return; }
    const justificativa = form.querySelector(`#${p}-just`).value.trim();
    const evidencias = lerEvidencia(form, p);
    if (!justificativa) { saida.replaceChildren(aviso('Explique o motivo da avaliação.', 'erro')); return; }
    if (nivel.value === 'contesta' && !evidencias.length) { saida.replaceChildren(aviso('Para contestar, informe a fonte que contradiz a nota.', 'erro')); return; }
    if (!confirm('A avaliação fica pública e não se apaga. Publicar?')) return;
    try {
      const av = await assinar({ tipo: 'avaliacao', nota: hashNota, nivel: nivel.value, justificativa, ...(evidencias.length ? { evidencias } : {}), autor: id.publica, criado: agoraIso() }, id);
      await publicar(av);
      saida.replaceChildren(aviso('Avaliação publicada.', 'bom'));
      setTimeout(() => document.querySelector('.busca')?.requestSubmit(), 900); // redesenha com o espectro novo
    } catch (err) { saida.replaceChildren(aviso(`O nó recusou a avaliação: ${err.message}`, 'erro')); }
  });
  return el('details', { class: 'avaliar' }, el('summary', { texto: 'Avaliar esta nota' }), form);
}

