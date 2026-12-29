// Service worker: recebe a leitura crua, transforma em lote anonimizado,
// valida e guarda. O cru não é guardado em lugar nenhum.
import { montarLote } from './lib/lote.mjs';
import { validarLoteCom } from './lib/validar-nucleo.mjs';
import { ESQUEMA } from './lib/esquema.mjs';
import { lerConvite } from './lib/convite.mjs';

const MAX_SESSOES = 200;

chrome.runtime.onMessage.addListener((msg, remetente, responder) => {
  // Só aceita recado vindo dos content scripts desta extensão.
  if (remetente.id !== chrome.runtime.id || !remetente.tab) return false;
  if (msg?.tipo === 'convite') { convidar(msg.ancora, remetente.tab.id); return false; }
  if (msg?.tipo !== 'leitura') return false;
  // Uma gravação por vez: duas abas lendo juntas não podem se sobrescrever.
  fila = fila.then(() => guardar(msg, remetente.tab.id)).then(responder, (e) => responder({ erro: String(e) }));
  return true;
});

let fila = Promise.resolve();

// O link só mostra o convite. Entrar na rodada depende do clique da pessoa.
// A página abre em aba nova e a do YouTube fecha: na primeira visita o YouTube recarrega
// sozinho e, na mesma aba, passaria por cima do convite. A recarga pode mandar o recado
// duas vezes; o segundo, logo em seguida, não abre outra aba.
let conviteEm = 0;
async function convidar(ancora, aba) {
  const convite = lerConvite(ancora);
  if (!convite) return;
  if (Date.now() - conviteEm < 5000) return;
  conviteEm = Date.now();
  const { par, consentimento } = await chrome.storage.local.get(['par', 'consentimento']);
  if (!(consentimento?.aceito && par?.codigo === convite.codigo)) await chrome.storage.local.set({ convite });
  await chrome.tabs.create({ url: chrome.runtime.getURL('rodada.html') });
  await chrome.tabs.remove(aba).catch(() => { /* a pessoa já fechou */ });
}

// Última sessão gravada em cada aba, para juntar a recarga automática do YouTube.
const naAba = new Map();
const RECARGA_MS = 60000;

async function guardar(msg, aba) {
  const { consentimento, lotes = {}, recusas = 0 } =
    await chrome.storage.local.get(['consentimento', 'lotes', 'recusas']);
  if (!consentimento?.aceito || !consentimento.contribuidor) return { ignorado: 'sem consentimento' };

  const lote = await montarLote({
    contribuidor: consentimento.contribuidor,
    sessao: msg.sessao,
    plataforma: msg.plataforma,
    contexto: msg.contexto,
    inicioMs: msg.inicioMs,
    itensBrutos: msg.itens,
  });

  const erros = validarLoteCom(ESQUEMA, lote);
  if (erros.length) {
    // Lote que não passa não é guardado. Conta, para aparecer no painel.
    await chrome.storage.local.set({ recusas: recusas + 1, ultimaRecusa: erros.slice(0, 5) });
    return { recusado: erros };
  }

  const antes = naAba.get(aba);
  if (msg.recarregou && antes && antes.sessao !== lote.sessao && Date.now() - antes.quando < RECARGA_MS) delete lotes[antes.sessao];
  naAba.set(aba, { sessao: lote.sessao, quando: Date.now() });
  lotes[lote.sessao] = lote;
  const chaves = Object.keys(lotes);
  if (chaves.length > MAX_SESSOES) {
    chaves.sort((a, b) => lotes[a].inicio.localeCompare(lotes[b].inicio));
    for (const k of chaves.slice(0, chaves.length - MAX_SESSOES)) delete lotes[k];
  }
  await chrome.storage.local.set({ lotes });
  return { ok: lote.itens.length };
}
