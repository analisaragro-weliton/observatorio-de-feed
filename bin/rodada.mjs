#!/usr/bin/env node
// Ciclo de auditoria, do convite ao relatório publicado.
//
//   node bin/rodada.mjs nova --topico "reforma tributária" --quando "10/12 às 20h" [--no <url>]
//       sorteia o código da rodada e imprime o convite para mandar aos participantes
//
//   node bin/rodada.mjs fechar <codigo> --no <url> --chave minha-chave.json --titulo "…" [--seco]
//       junta no nó os lotes da rodada, faz a conta, assina e publica o relatório.
//       --seco mostra o resultado sem publicar (o que se publica não se apaga)
//
//   node bin/rodada.mjs conferir <url-do-no> <hash-do-relatorio>
//       refaz a conta de um relatório publicado com o SEU código
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { enderecoDe } from '../src/canonico.mjs';
import { assinar, conferirAssinatura } from '../src/assinatura.mjs';
import { calcularResultados } from '../src/relatorio.mjs';
import { metodologiaLocal, conferirRelatorio } from '../src/metodologia.mjs';
import { baixarLog } from '../src/verificar.mjs';
import { recusaDoTopico } from '../src/convite.mjs';

const [cmd, ...args] = process.argv.slice(2);
const opc = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const tem = (n) => args.includes(n);
const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);
const json = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`); return r.json(); };
const sair = (msg, cod = 2) => { console.error(msg); process.exit(cod); };

async function lotesDaRodada(no, codigo) {
  const entradas = (await baixarLog(no)).filter((e) => e.tipo === 'lote');
  const achados = [];
  for (const e of entradas) {
    const o = await json(new URL(`/v1/objetos/${e.objeto}`, no));
    if (enderecoDe(o) !== e.objeto) throw new Error(`o nó entregou ${e.objeto} adulterado`);
    if (o.lote.contexto?.par_auditoria === codigo) achados.push({ hash: e.objeto, lote: o.lote });
  }
  return achados;
}

function imprimir(res) {
  console.log(`lotes: ${res.lotes}`);
  for (const p of res.pares) {
    console.log(`rodada ${p.codigo} — "${p.topico}" (${p.plataforma}), ${p.perfis} perfis`);
    console.log(`  semelhança entre perfis: ${p.perfis < 2 ? 'precisa de 2+ perfis' : pct(p.semelhanca)}`);
    if (p.faixa) console.log(`  faixa de confiança: ${pct(p.faixa.de)} a ${pct(p.faixa.ate)}`);
    console.log(p.controle.pessoas ? `  controle (mesma pessoa repetindo): ${pct(p.controle.semelhanca)} em ${p.controle.pessoas} pessoa(s) → diferença atribuída à pessoa: ${pct(p.personalizacao)}` : '  sem controle: ninguém repetiu a busca, então não dá para separar personalização de variação normal');
    console.log(`  autores que somem para alguém: ${p.autores.somem.length} de ${p.autores.frequentes} frequentes (até a posição ${p.autores.profundidade})`);
    console.log(`  em comum no topo 10: ${pct(p.comunsTopo10)} · em todas as listas: ${p.emTodos}`);
    console.log(`  anúncios por perfil: ${p.anunciosPorPerfil.map(pct).join(' · ')}`);
  }
}

if (cmd === 'nova') {
  const topico = opc('--topico');
  if (!topico) sair('informe --topico');
  const recusa = recusaDoTopico(topico);
  if (recusa) sair(recusa);
  const codigo = randomBytes(8).toString('hex');
  const no = new URL(opc('--no') || 'https://observatorio.analisaragro.com.br').origin;
  console.log(`Código da rodada: ${codigo}\nSua página, para acompanhar e fechar (não mande aos participantes):\n${no}/#/rodada/${codigo}\n`);
  console.log('--- convite (copie e mande aos participantes) ---');
  const quando = opc('--quando') || '';
  console.log(`Você está convidado para uma rodada do Observatório de feed.

Várias pessoas fazem a mesma busca no YouTube, na mesma hora, cada uma na sua
conta de todo dia. É a diferença entre as contas que a rodada mede.

Busca: "${topico}"
${quando ? `Quando: ${quando}\n` : ''}Onde: num computador, com Chrome ou Edge

Abra o link no computador e siga os três passos:
${no}/#/rodada/${codigo}?${new URLSearchParams({ topico, quando, convite: '1' })}`);
} else if (cmd === 'fechar') {
  const [codigo] = args;
  const no = opc('--no');
  if (!/^[0-9a-f]{16}$/.test(codigo || '') || !no) sair('uso: fechar <codigo> --no <url> --chave arq --titulo "…" [--seco]');
  const lotes = await lotesDaRodada(no, codigo);
  if (!lotes.length) sair(`nenhum lote da rodada ${codigo} em ${no}`, 1);
  const resultados = calcularResultados(lotes);
  imprimir(resultados);
  if (tem('--seco')) { console.log('\n(--seco: nada publicado)'); process.exit(0); }
  if (!opc('--chave') || !opc('--titulo')) sair('para publicar: --chave e --titulo');
  const chave = JSON.parse(readFileSync(opc('--chave'), 'utf8'));
  const rel = assinar({
    tipo: 'relatorio', titulo: opc('--titulo'), rodada: codigo,
    lotes: lotes.map((l) => l.hash).sort(), metodologia: metodologiaLocal(), resultados,
    autor: chave.publica, criado: new Date().toISOString(),
  }, chave);
  const r = await fetch(new URL('/v1/objetos', no), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(rel) });
  const j = await r.json();
  if (!r.ok) sair(`RECUSADO (${r.status}): ${JSON.stringify(j.erros || j.erro)}`, 1);
  console.log(`\npublicado: ${j.hash}`);
} else if (cmd === 'conferir') {
  const [no, hash] = args;
  if (!no || !/^[0-9a-f]{64}$/.test(hash || '')) sair('uso: conferir <url-do-no> <hash>');
  const rel = await json(new URL(`/v1/objetos/${hash}`, no));
  if (enderecoDe(rel) !== hash) sair('o nó entregou um relatório que não bate com o hash', 1);
  if (rel.tipo !== 'relatorio') sair('esse hash não é de relatório', 1);
  console.log(`"${rel.titulo}" — ${rel.lotes.length} lotes, por ${rel.autor.slice(0, 10)}…`);
  console.log(`assinatura do autor: ${conferirAssinatura(rel) ? 'confere' : 'NÃO CONFERE'}`);
  const cache = new Map();
  for (const h of rel.lotes) {
    const o = await json(new URL(`/v1/objetos/${h}`, no));
    if (enderecoDe(o) === h) cache.set(h, o);
  }
  const c = conferirRelatorio(rel, (h) => cache.get(h) || null);
  console.log(`metodologia: ${c.metodologiaIgual ? 'a mesma do seu código' : 'DIFERENTE da do seu código (a conta pode divergir por isso)'}`);
  if (c.faltando.length) console.log(`lotes que o nó não entregou: ${c.faltando.length}`);
  console.log(c.confere ? 'a conta confere' : c.confere === false ? 'A CONTA NÃO CONFERE:' : 'não deu para refazer a conta');
  for (const d of c.diferencas) console.log('  ' + d);
  process.exit(c.confere && conferirAssinatura(rel) ? 0 : 1);
} else {
  sair('uso: node bin/rodada.mjs nova | fechar | conferir (ver o topo do arquivo)');
}
