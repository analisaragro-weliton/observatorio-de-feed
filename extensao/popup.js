import { novoContribuidor } from './lib/codigos.mjs';
import { recusaDoTopico } from './lib/convite.mjs';
import { baixarDoacao } from './doacao.js';
import { aceitar } from './consentir.js';
import { doar } from './doar.js';
import { NO_PADRAO } from './envio.js';

const $ = (id) => document.getElementById(id);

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
  $('na-rodada').hidden = !par;
  $('par-atual').textContent = par?.topico || '';
  $('par-codigo').value = par?.codigo || '';
  $('par-topico').value = par?.topico || '';
}

$('li').addEventListener('change', (e) => { $('aceitar').disabled = !e.target.checked; });

$('aceitar').addEventListener('click', async () => { await aceitar(); mostrar(); });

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
  const recusa = recusaDoTopico(topico);
  if (recusa) { erro.textContent = recusa[0].toUpperCase() + recusa.slice(1) + '.'; erro.hidden = false; return; }
  await chrome.storage.local.set({ par: { codigo, topico } });
  mostrar();
});

$('abrir-rodada').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('rodada.html') }));
$('painel').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('painel.html') }));
$('espelho').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL('espelho.html') }));
$('baixar').addEventListener('click', async () => {
  const { lotes = {} } = await chrome.storage.local.get('lotes');
  baixarDoacao(Object.values(lotes));
});

$('enviar').addEventListener('click', async () => {
  const { lotes = {} } = await chrome.storage.local.get('lotes');
  $('envio-msg').textContent = 'Enviando…';
  $('envio-msg').textContent = (await doar(Object.values(lotes), $('no-url').value, $('no-chave').value.trim())).texto;
});

mostrar();
