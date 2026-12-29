// Service worker: recebe a leitura crua, transforma em lote anonimizado,
// valida e guarda. O cru não é guardado em lugar nenhum.
import { montarLote } from './lib/lote.mjs';
import { validarLoteCom } from './lib/validar-nucleo.mjs';
import { ESQUEMA } from './lib/esquema.mjs';

const MAX_SESSOES = 200;

chrome.runtime.onMessage.addListener((msg, remetente, responder) => {
  if (msg?.tipo !== 'leitura') return false;
  // Só aceita leitura vinda dos content scripts desta extensão.
  if (remetente.id !== chrome.runtime.id || !remetente.tab) return false;
  // Uma gravação por vez: duas abas lendo juntas não podem se sobrescrever.
  fila = fila.then(() => guardar(msg)).then(responder, (e) => responder({ erro: String(e) }));
  return true;
});

let fila = Promise.resolve();

async function guardar(msg) {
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

  lotes[lote.sessao] = lote;
  const chaves = Object.keys(lotes);
  if (chaves.length > MAX_SESSOES) {
    chaves.sort((a, b) => lotes[a].inicio.localeCompare(lotes[b].inicio));
    for (const k of chaves.slice(0, chaves.length - MAX_SESSOES)) delete lotes[k];
  }
  await chrome.storage.local.set({ lotes });
  return { ok: lote.itens.length };
}
