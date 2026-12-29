// A página da rodada: aceita o convite do link, guia as duas buscas e envia só elas.
import { aceitar } from './consentir.js';
import { doar } from './doar.js';
import { NO_PADRAO } from './envio.js';

const $ = (id) => document.getElementById(id);
const MINIMO = 20;

const daRodada = (lotes, codigo) => Object.values(lotes)
  .filter((l) => l.contexto.par_auditoria === codigo)
  .sort((a, b) => a.inicio.localeCompare(b.inicio));

// Lista curta é página fechada cedo. Comparada com uma inteira, pareceria que o
// YouTube mostrou outra coisa; por isso não vai.
const completa = (l) => l.itens.length >= MINIMO;

function passo(n, lote) {
  const total = lote ? lote.itens.length : 0;
  $(`passo-${n}`).classList.toggle('feito', total >= MINIMO);
  $(`conta-${n}`).textContent = !lote ? 'Ainda não anotada.'
    : total >= MINIMO ? `Anotada: ${total} itens.`
      : `Anotada: ${total} itens. Role mais um pouco, até chegar a ${MINIMO}.`;
}

async function mostrar() {
  const { consentimento, convite, par, lotes = {}, enviados = [], noEscolhido } =
    await chrome.storage.local.get(['consentimento', 'convite', 'par', 'lotes', 'enviados', 'noEscolhido']);
  const ativo = !!consentimento?.aceito;
  const convidado = convite || (par && !ativo ? par : null);
  $('sem-rodada').hidden = !!(convidado || par);
  $('convite').hidden = !convidado;
  $('andamento').hidden = !!convidado || !par;
  if (convidado) {
    $('convite-topico').textContent = convidado.topico;
    $('consentimento').hidden = ativo;
    $('entrar').disabled = !ativo && !$('li').checked;
    $('troca').hidden = !(par && par.codigo !== convidado.codigo);
    $('troca').textContent = par ? `Você está na rodada “${par.topico}”. Ao entrar nesta, sai da outra.` : '';
    return;
  }
  if (!par) return;
  $('titulo').textContent = `Rodada: ${par.topico}`;
  const ls = daRodada(lotes, par.codigo);
  // As duas melhores: uma lista curta (página fechada cedo) não ocupa o lugar de uma boa.
  const boas = [...ls].sort((a, b) => b.itens.length - a.itens.length);
  passo(1, boas[0]);
  passo(2, boas[1]);
  const no = noEscolhido || NO_PADRAO;
  const prontas = ls.filter(completa);
  const foi = prontas.length > 0 && prontas.every((l) => enviados.includes(`${no}|${l.sessao}|${l.itens.length}`));
  $('passo-3').classList.toggle('feito', foi);
  $('enviar-rodada').disabled = !prontas.length;
  $('acompanhar').hidden = !foi;
  $('acompanhar-link').href = `${no}/#/rodada/${par.codigo}?${new URLSearchParams({ topico: par.topico, convite: 'enviado' })}`;
}

$('li').addEventListener('change', mostrar);

$('entrar').addEventListener('click', async () => {
  const { consentimento, convite } = await chrome.storage.local.get(['consentimento', 'convite']);
  if (!consentimento?.aceito) { if (!$('li').checked) return; await aceitar(); }
  if (convite) { await chrome.storage.local.set({ par: convite }); await chrome.storage.local.remove('convite'); }
});

$('recusar').addEventListener('click', () => chrome.storage.local.remove('convite'));

for (const n of [1, 2]) {
  $(`buscar-${n}`).addEventListener('click', async () => {
    const { par } = await chrome.storage.local.get('par');
    chrome.tabs.create({ url: `https://www.youtube.com/results?${new URLSearchParams({ search_query: par.topico })}` });
  });
}

$('enviar-rodada').addEventListener('click', async () => {
  const { par, lotes = {}, noEscolhido, chaveDoNo = '' } = await chrome.storage.local.get(['par', 'lotes', 'noEscolhido', 'chaveDoNo']);
  const r = await doar(daRodada(lotes, par.codigo).filter(completa), noEscolhido || NO_PADRAO, chaveDoNo);
  $('envio-msg').textContent = r.texto;
  $('envio-msg').className = r.ok ? 'bom' : 'aviso';
  mostrar();
});

$('sair').addEventListener('click', async () => {
  if (confirm('Sair da rodada? As buscas já anotadas continuam guardadas neste computador.')) await chrome.storage.local.remove('par');
});

chrome.storage.onChanged.addListener(mostrar);
mostrar();
