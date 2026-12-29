// Mandar sessões a um nó. Só é chamada de dentro de um clique (um teste confere),
// e o navegador pergunta à pessoa se a extensão pode falar com aquele endereço.
import { enviarDoacao, normalizarNo } from './envio.js';

export function fraseDoEnvio(r) {
  const n = (q, um, varias) => (q === 1 ? um : varias.replace('N', q));
  const antes = r.jaExistiam + r.enviadosAntes, partes = [];
  if (r.novos) partes.push(n(r.novos, 'Pronto: 1 sessão enviada.', 'Pronto: N sessões enviadas.'));
  if (antes) partes.push(n(antes, '1 já tinha sido enviada antes.', 'N já tinham sido enviadas antes.'));
  if (r.recusados) partes.push(n(r.recusados, 'O observatório recusou 1 sessão.', 'O observatório recusou N sessões.'));
  return partes.join(' ');
}

// → a frase que a pessoa lê. Não envia nada sem o "sim" dela nas duas perguntas.
export async function doar(lista, endereco, chave = '') {
  let no;
  try { no = normalizarNo(endereco); } catch (e) { return { ok: false, texto: e.message }; }
  if (!lista.length) return { ok: false, texto: 'Nada anotado ainda.' };
  const quantas = lista.length === 1 ? '1 sessão anonimizada' : `${lista.length} sessões anonimizadas`;
  try {
    // A permissão vem primeiro: o navegador só aceita o pedido logo depois do clique, e
    // quem demora lendo a pergunta de baixo perderia esse prazo.
    if (!(await chrome.permissions.request({ origins: [no + '/*'] }))) return { ok: false, texto: 'Permissão negada: nada foi enviado.' };
    if (!confirm(`Enviar ${quantas} para ${no}? O que entra num nó fica público e não se apaga.`)) return { ok: false, texto: 'Nada foi enviado.' };
    const { enviados = [] } = await chrome.storage.local.get('enviados');
    const r = await enviarDoacao(no, lista, new Set(enviados), chave);
    await chrome.storage.local.set({ noEscolhido: no, chaveDoNo: chave, enviados: [...enviados, ...r.enviados].slice(-2000) });
    if (r.semAcesso) return { ok: false, texto: 'O nó é fechado e não aceitou a chave. Peça uma chave de acesso a quem cuida do nó.' };
    return { ok: r.novos + r.jaExistiam + r.enviadosAntes > 0, texto: fraseDoEnvio(r) };
  } catch (e) {
    return { ok: false, texto: `Não consegui falar com o observatório (${e.message}). Tente de novo em instantes.` };
  }
}
