import { compararPares, anunciosPorFaixa, participacaoAnuncios, concentracaoAutores } from './lib/analise.mjs';
import { novoParAuditoria } from './lib/codigos.mjs';
import { lerDoacao } from './doacao.js';

const $ = (id) => document.getElementById(id);
const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);
const NOMES_CONTEXTO = { feed_inicial: 'Tela inicial', busca: 'Busca', videos_curtos: 'Shorts', outro: 'Outro' };

// Importadas ficam só nesta aba (memória). Não se misturam com as suas no armazenamento.
let importados = [];

function tabela(cabecalho, linhas) {
  const t = document.createElement('table');
  const th = t.createTHead().insertRow();
  for (const c of cabecalho) { const e = document.createElement('th'); e.textContent = c; th.appendChild(e); }
  const tb = t.createTBody();
  for (const l of linhas) {
    const r = tb.insertRow();
    for (const c of l) r.insertCell().textContent = c;
  }
  return t;
}

function vazio(texto) {
  const p = document.createElement('p');
  p.className = 'miudo';
  p.textContent = texto;
  return p;
}

async function desenhar() {
  const { lotes = {} } = await chrome.storage.local.get('lotes');
  const proprios = Object.values(lotes);
  // Uma sessão importada que é cópia de uma sua não conta duas vezes.
  const meus = new Set(proprios.map((l) => l.sessao));
  const todos = proprios.concat(importados.filter((l) => !meus.has(l.sessao)));
  $('n-proprios').textContent = proprios.length;
  $('n-importados').textContent = importados.length;

  const pares = compararPares(todos);
  $('pares').replaceChildren(pares.length
    ? tabela(['Tópico', 'Rede', 'Perfis', 'Semelhança', 'Mesma pessoa repetindo', 'Em comum no topo 10', 'Em todas as listas', 'Anúncios por perfil'],
      pares.map((p) => [p.topico, p.plataforma, p.perfis,
        p.perfis < 2 ? 'precisa de 2+ perfis' : pct(p.semelhanca),
        p.controle.pessoas ? pct(p.controle.semelhanca) : 'ninguém repetiu',
        p.perfis < 2 ? '—' : pct(p.comunsTopo10), p.emTodos,
        p.anunciosPorPerfil.map(pct).join(' · ')]))
    : vazio('Nenhuma rodada ainda. Combine um código e um tópico com outras pessoas, e importe as doações delas.'));

  const faixas = anunciosPorFaixa(todos);
  $('faixas').replaceChildren(todos.length
    ? tabela(['Posições', 'Itens vistos', 'Parte que era anúncio'],
      faixas.map((f) => [f.ate === Infinity ? `${f.de} em diante` : `${f.de} a ${f.ate}`, f.total, pct(f.parcela)]))
    : vazio('Sem sessões ainda.'));

  const ordenadas = [...proprios].sort((a, b) => b.inicio.localeCompare(a.inicio));
  $('sessoes').replaceChildren(ordenadas.length
    ? tabela(['Início (UTC)', 'Onde', 'Itens', 'Anúncios', 'Concentração', 'Par'],
      ordenadas.map((l) => [l.inicio.replace('T', ' ').replace('Z', ''), NOMES_CONTEXTO[l.contexto.tipo] || l.contexto.tipo,
        l.itens.length, pct(participacaoAnuncios(l.itens)), pct(concentracaoAutores(l.itens)),
        l.contexto.topico || '']))
    : vazio('Sem sessões. Com a extensão ativa, abra o YouTube e role a tela inicial ou uma busca.'));
}

$('importar').addEventListener('change', async (e) => {
  let aceitos = 0, recusados = 0, ilegiveis = 0;
  for (const f of e.target.files) {
    try {
      const r = lerDoacao(await f.text());
      importados.push(...r.aceitos);
      aceitos += r.aceitos.length; recusados += r.recusados;
    } catch { ilegiveis++; }
  }
  const m = $('msg-import');
  m.textContent = `${aceitos} sessões importadas` +
    (recusados ? `, ${recusados} recusadas pelo validador` : '') +
    (ilegiveis ? `, ${ilegiveis} arquivo(s) ilegível(is)` : '') + '.';
  m.hidden = false;
  e.target.value = '';
  desenhar();
});

$('limpar-importados').addEventListener('click', () => { importados = []; $('msg-import').hidden = true; desenhar(); });
$('nova-rodada').addEventListener('click', () => { $('codigo-rodada').textContent = novoParAuditoria(); });
chrome.storage.onChanged.addListener((mud) => { if (mud.lotes) desenhar(); });

desenhar();
