import { novoContribuidor } from './lib/codigos.mjs';
import { baixarDoacao } from './doacao.js';
import { enviarDoacao, normalizarNo, NO_PADRAO } from './envio.js';

const $ = (id) => document.getElementById(id);
const VERSAO_CONSENTIMENTO = '0.2.0';

async function mostrar() {
  const { consentimento, lotes = {}, par, recusas = 0 } =
    await chrome.storage.local.get(['consentimento', 'lotes', 'par', 'recusas']);
  const ativo = !!consentimento?.aceito;
  $('sem-consentimento').hidden = ativo;
  $('com-consentimento').hidden = !ativo;
  if (!ativo) return;
  const ls = Object.values(lotes);
  $('n-sessoes').textContent = ls.length;
  $('n-itens').textContent = ls.reduce((s, l) => s + l.itens.length, 0);
  $('recusas').hidden = !recusas;
  $('recusas').textContent = `${recusas} leitura(s) recusadas pelo validador e não guardadas.`;
  const { noEscolhido, chaveDoNo = '' } = await chrome.storage.local.get(['noEscolhido', 'chaveDoNo']);
  if (!$('no-url').value) $('no-url').value = noEscolhido || NO_PADRAO;
  if (!$('no-chave').value) $('no-chave').value = chaveDoNo;
  $('par-codigo').value = par?.codigo || '';
  $('par-topico').value = par?.topico || '';
}

$('li').addEventListener('change', (e) => { $('aceitar').disabled = !e.target.checked; });

$('aceitar').addEventListener('click', async () => {
  const { consentimento } = await chrome.storage.local.get('consentimento');
  await chrome.storage.local.set({
    consentimento: {
      aceito: true,
      versao: VERSAO_CONSENTIMENTO,
      data: new Date().toISOString().slice(0, 10),
      plataformas: ['youtube'],
      // Mantém o pseudônimo se a pessoa só pausou; sorteia se é a primeira vez.
      contribuidor: consentimento?.contribuidor || novoContribuidor(),
    },
  });
  mostrar();
});

$('pausar').addEventListener('click', async () => {
  const { consentimento } = await chrome.storage.local.get('consentimento');
  await chrome.storage.local.set({ consentimento: { ...consentimento, aceito: false } });
  mostrar();
});

$('trocar').addEventListener('click', async () => {
  if (!confirm('Trocar o pseudônimo? O que já foi anotado fica com o antigo; o que vier depois, com o novo.')) return;
  const { consentimento } = await chrome.storage.local.get('consentimento');
  await chrome.storage.local.set({ consentimento: { ...consentimento, contribuidor: novoContribuidor() } });
});

$('apagar').addEventListener('click', async () => {
  if (!confirm('Apagar todas as sessões anotadas neste computador? Não dá para desfazer.')) return;
  await chrome.storage.local.set({ lotes: {}, recusas: 0, ultimaRecusa: [] });
  mostrar();
});

$('par-salvar').addEventListener('click', async () => {
  const codigo = $('par-codigo').value.trim().toLowerCase();
  const topico = $('par-topico').value.trim();
  const erro = $('par-erro');
  erro.hidden = true;
  if (!codigo && !topico) { await chrome.storage.local.remove('par'); return mostrar(); }
  if (!/^[0-9a-f]{16}$/.test(codigo)) { erro.textContent = 'O código tem 16 caracteres de 0-9 e a-f.'; erro.hidden = false; return; }
  if (!topico) { erro.textContent = 'Falta o tópico.'; erro.hidden = false; return; }
  await chrome.storage.local.set({ par: { codigo, topico } });
  mostrar();
});

$('painel').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('painel.html') }));
$('espelho').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('espelho.html') }));
$('baixar').addEventListener('click', async () => {
  const { lotes = {} } = await chrome.storage.local.get('lotes');
  baixarDoacao(Object.values(lotes));
});

$('enviar').addEventListener('click', async () => {
  const msg = $('envio-msg');
  let no;
  try { no = normalizarNo($('no-url').value); } catch (e) { msg.textContent = e.message; return; }
  const { lotes = {}, enviados = [] } = await chrome.storage.local.get(['lotes', 'enviados']);
  const lista = Object.values(lotes);
  if (!lista.length) { msg.textContent = 'Nada anotado ainda.'; return; }
  if (!confirm(`Enviar ${lista.length} sessão(ões) anonimizada(s) para ${no}? O que entra num nó fica público e não se apaga.`)) return;
  // O navegador pergunta à pessoa se a extensão pode falar com esse endereço.
  if (!(await chrome.permissions.request({ origins: [no + '/*'] }))) { msg.textContent = 'Permissão negada: nada foi enviado.'; return; }
  msg.textContent = 'Enviando…';
  try {
    const chave = $('no-chave').value.trim();
    const r = await enviarDoacao(no, lista, new Set(enviados), chave);
    await chrome.storage.local.set({ noEscolhido: no, chaveDoNo: chave, enviados: [...enviados, ...r.enviados].slice(-2000) });
    if (r.semAcesso) { msg.textContent = 'O nó é fechado e não aceitou a chave. Peça uma chave de acesso a quem cuida do nó.'; return; }
    msg.textContent = `${r.novos} enviada(s), ${r.jaExistiam} já estava(m) lá, ${r.enviadosAntes} já enviada(s) antes` + (r.recusados ? `, ${r.recusados} recusada(s)` : '') + '.';
  } catch (e) {
    msg.textContent = 'Falhou: ' + e.message;
  }
});

mostrar();
