import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { canonico, enderecoDe } from '../src/canonico.mjs';
import { gerarChaves, assinar, conferirAssinatura } from '../src/assinatura.mjs';
import { validarObjeto } from '../src/objetos.mjs';
import { espectro, blocos, votosVigentes } from '../src/espectro.mjs';
import { verificarNo, compararNos } from '../src/verificar.mjs';
import { criarNo } from '../servidor/no.mjs';

const lote = JSON.parse(readFileSync(new URL('../exemplos/lote-valido.json', import.meta.url), 'utf8'));
const H = (c) => c.repeat(64);
const nada = () => null;
const ev = [{ tipo: 'fonte_primaria', ref: 'https://www.gov.br/exemplo', descricao: 'texto da lei' }];

function nota(chave, extra = {}) {
  return assinar({ tipo: 'nota', alvo: { tipo: 'conteudo', valor: lote.itens[0].conteudo }, texto: 'Contexto: a lei foi alterada.',
    evidencias: ev, autor: chave.publica, criado: '2026-12-08T12:00:00Z', ...extra }, chave);
}
function aval(chave, hashNota, nivel, extra = {}) {
  return assinar({ tipo: 'avaliacao', nota: hashNota, nivel, justificativa: 'conferi a fonte',
    ...(nivel === 'contesta' ? { evidencias: ev } : {}), autor: chave.publica, criado: '2026-12-08T13:00:00Z', ...extra }, chave);
}

// ---------- peças ----------

test('forma canônica não depende da ordem das chaves', () => {
  assert.equal(canonico({ b: 1, a: [{ d: 2, c: 3 }] }), canonico({ a: [{ c: 3, d: 2 }], b: 1 }));
  assert.equal(enderecoDe({ x: 1, y: undefined }), enderecoDe({ x: 1 }));
});

test('assinatura: confere, e qualquer alteração quebra', () => {
  const c = gerarChaves();
  const n = nota(c);
  assert.ok(conferirAssinatura(n));
  assert.ok(!conferirAssinatura({ ...n, texto: 'outro texto' }));
  assert.ok(!conferirAssinatura({ ...n, autor: gerarChaves().publica }));
  assert.throws(() => assinar({ autor: gerarChaves().publica }, c), /dono da chave/);
});

test('nota sem evidência é recusada; contestação sem evidência também', () => {
  const c = gerarChaves();
  assert.match(validarObjeto(nota(c, { evidencias: [] }), nada).erros.join(), /pelo menos 1/);
  const n = nota(c);
  const h = enderecoDe(n);
  const a = assinar({ tipo: 'avaliacao', nota: h, nivel: 'contesta', justificativa: 'discordo', autor: c.publica, criado: '2026-12-08T13:00:00Z' }, c);
  assert.match(validarObjeto(a, (x) => (x === h ? n : null)).erros.join(), /pelo menos 1/);
  // dar respaldo não exige evidência
  assert.deepEqual(validarObjeto(aval(c, h, 'forte'), (x) => (x === h ? n : null)).erros, []);
});

test('revisão só pelo autor; dependência ausente é "falta", não erro', () => {
  const c = gerarChaves(), outro = gerarChaves();
  const n1 = nota(c), h1 = enderecoDe(n1);
  const ler = (x) => (x === h1 ? n1 : null);
  assert.deepEqual(validarObjeto(nota(c, { anterior: h1, texto: 'versão 2' }), ler).erros, []);
  assert.match(validarObjeto(nota(outro, { anterior: h1 }), ler).erros.join(), /só o autor revisa/);
  assert.equal(validarObjeto(nota(c, { anterior: H('a') }), nada).falta, H('a'));
});

test('campo extra e data no futuro são recusados', () => {
  const c = gerarChaves();
  assert.match(validarObjeto(assinar({ ...nota(c), nome_real: 'Fulano' }, c), nada).erros.join(), /não permitido/);
  assert.match(validarObjeto(nota(c, { criado: '2099-01-01T00:00:00Z' }), nada).erros.join(), /futuro/);
});

test('espectro: bloco coordenado pesa √n, e o dissenso aparece com evidência', () => {
  const autorNota = gerarChaves();
  const notas = [0, 1, 2, 3].map((i) => nota(autorNota, { texto: 'nota ' + i }));
  const hs = notas.map(enderecoDe);
  const robos = Array.from({ length: 9 }, gerarChaves);
  const pessoas = Array.from({ length: 3 }, gerarChaves);
  const avs = [];
  // nove contas votam igual em todas as quatro notas: um bloco de 9
  for (const r of robos) for (const h of hs) avs.push(aval(r, h, 'fraco'));
  // três pessoas independentes, que discordam entre si em alguma nota
  pessoas.forEach((p, i) => hs.forEach((h, j) => avs.push(aval(p, h, j === i ? 'contesta' : 'forte'))));
  // o autor tentando avaliar a própria nota não conta
  avs.push(aval(autorNota, hs[0], 'forte'));

  const pesos = blocos(votosVigentes(avs));
  assert.equal(pesos.get(robos[0].publica).bloco, 9);
  assert.equal(pesos.get(pessoas[0].publica).bloco, 1);

  const e = espectro(notas[3], hs[3], avs);
  assert.equal(e.avaliacoes, 12);
  assert.equal(e.contasEmBloco, 9);
  // 9 contas do bloco = 3 votos; 3 pessoas "forte" = 3 votos → metade a metade
  assert.ok(Math.abs(e.parcela.fraco - 0.5) < 1e-9);
  assert.ok(Math.abs(e.parcela.forte - 0.5) < 1e-9);
  const e0 = espectro(notas[0], hs[0], avs);
  assert.equal(e0.contestacoes.length, 1);
  assert.equal(e0.contestacoes[0].evidencias[0].tipo, 'fonte_primaria');
});

test('vale a avaliação mais recente de cada autor', () => {
  const a = gerarChaves(), autorNota = gerarChaves();
  const n = nota(autorNota), h = enderecoDe(n);
  const e = espectro(n, h, [aval(a, h, 'forte'), aval(a, h, 'fraco', { criado: '2026-12-09T00:00:00Z' })]);
  assert.equal(e.contas.fraco, 1);
  assert.equal(e.contas.forte, 0);
});

// ---------- rede de três nós ----------

const nos = [];
const dirs = [];
const url = (i) => `http://127.0.0.1:${nos[i].servidor.address().port}`;
const post = (i, o) => fetch(url(i) + '/v1/objetos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o) });
const get = async (i, p) => (await fetch(url(i) + p)).json();

before(async () => {
  for (let i = 0; i < 3; i++) {
    const dir = mkdtempSync(join(tmpdir(), 'no-obs-'));
    dirs.push(dir);
    const no = criarNo({ dir });
    await new Promise((ok) => no.servidor.listen(0, '127.0.0.1', ok));
    nos.push(no);
  }
  for (let i = 0; i < 3; i++) nos[i].definirPares([0, 1, 2].filter((j) => j !== i).map(url));
});

after(() => {
  for (const n of nos) if (n.servidor.listening) n.servidor.close();
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const sincronizarTodos = async () => { for (const n of nos) if (n.servidor.listening) await n.sincronizar(); };

test('rede: cada nó recebe uma coisa, todos acabam com tudo', async () => {
  const autor = gerarChaves(), leitor = gerarChaves();
  const n = nota(autor), hn = enderecoDe(n);

  assert.equal((await post(0, { tipo: 'lote', lote })).status, 201);
  assert.equal((await post(1, n)).status, 201);
  // avaliação chega ao nó 2 antes da nota: ele avisa o que falta, não recusa para sempre
  const r409 = await post(2, aval(leitor, hn, 'parcial'));
  assert.equal(r409.status, 409);
  assert.equal((await r409.json()).falta, hn);

  await sincronizarTodos();
  assert.equal((await post(2, aval(leitor, hn, 'parcial'))).status, 201);
  await sincronizarTodos();
  await sincronizarTodos();

  const tamanhos = await Promise.all([0, 1, 2].map(async (i) => (await get(i, '/v1/no')).objetos));
  assert.deepEqual(tamanhos, [3, 3, 3]);

  const c = await compararNos([0, 1, 2].map(url));
  assert.equal(c.totalNaRede, 3);
  assert.ok(c.nos.every((x) => x.faltam.length === 0));

  // a nota e o espectro dela são vistos de qualquer nó
  const { notas } = await get(0, `/v1/notas?alvo_tipo=conteudo&alvo_valor=${lote.itens[0].conteudo}`);
  assert.equal(notas.length, 1);
  assert.equal(notas[0].espectro.contas.parcial, 1);

  // relatório diz sobre qual estado foi calculado
  const rel = await get(2, '/v1/relatorio');
  assert.equal(rel.lotes, 1);
  assert.equal(rel.calculadoSobre.seq, 3);
});

test('rede: mesmo objeto enviado de novo não duplica', async () => {
  const r = await post(1, { tipo: 'lote', lote });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).novo, false);
});

test('rede: objeto inválido é recusado com o motivo', async () => {
  const r = await post(0, { tipo: 'lote', lote: { ...lote, email: 'x@y.z' } });
  assert.equal(r.status, 422);
  assert.match((await r.json()).erros.join(), /não permitido/);
});

test('rede: auditoria de fora passa em todos os nós', async () => {
  for (let i = 0; i < 3; i++) {
    const r = await verificarNo(url(i));
    assert.deepEqual(r.problemas, [], `nó ${i}`);
    assert.equal(r.objetosConferidos, 3);
  }
});

async function reabrir(i) {
  nos[i].servidor.close();
  const novo = criarNo({ dir: dirs[i] });
  await new Promise((ok) => novo.servidor.listen(0, '127.0.0.1', ok));
  nos[i] = novo;
  novo.definirPares([0, 1, 2].filter((j) => j !== i).map(url));
}

function adulterar(i, recalcularCorrente) {
  const arq = join(dirs[i], 'log.jsonl');
  const linhas = readFileSync(arq, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  linhas[0].origem = 'adulterado';
  if (recalcularCorrente) for (let k = 1; k < linhas.length; k++) linhas[k].anterior = enderecoDe(linhas[k - 1]);
  writeFileSync(arq, linhas.map((l) => JSON.stringify(l)).join('\n') + '\n');
}

test('rede: adulteração grosseira quebra a corrente do log', async () => {
  adulterar(1, false);
  await reabrir(1);
  const r = await verificarNo(url(1), { baixarObjetos: false });
  assert.ok(r.problemas.some((p) => /não aponta para a anterior/.test(p)));
});

test('rede: adulterador cuidadoso (refaz a corrente) é pego pela cabeça guardada', async () => {
  adulterar(1, true); // conserta a corrente a partir do estado atual
  await reabrir(1);
  const guardada = (await verificarNo(url(1), { baixarObjetos: false })).cabeca;
  assert.deepEqual((await verificarNo(url(1), { baixarObjetos: false })).problemas, [], 'corrente refeita parece íntegra sozinha');
  // reescreve de novo, agora com a cabeça já guardada por alguém de fora
  const arq = join(dirs[1], 'log.jsonl');
  const linhas = readFileSync(arq, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  linhas[0].recebido = '2020-01-01T00:00:00.000Z';
  for (let k = 1; k < linhas.length; k++) linhas[k].anterior = enderecoDe(linhas[k - 1]);
  writeFileSync(arq, linhas.map((l) => JSON.stringify(l)).join('\n') + '\n');
  await reabrir(1);
  const r = await verificarNo(url(1), { cabecaGuardada: guardada, baixarObjetos: false });
  assert.ok(r.problemas.some((p) => /reescreveu o passado/.test(p)), r.problemas.join('; '));
});

test('rede: com um nó fora do ar, os outros seguem e sincronizam', async () => {
  nos[0].servidor.close();
  await new Promise((ok) => setTimeout(ok, 50));
  const autor = gerarChaves();
  assert.equal((await post(2, nota(autor, { texto: 'publicada com o nó 0 caído' }))).status, 201);
  const resumo = await nos[1].sincronizar();
  assert.ok(Object.values(resumo).some((x) => x.erro), 'o nó 0 aparece com erro');
  assert.ok(Object.values(resumo).some((x) => x.novos === 1), 'e a nota nova veio do nó 2');
  assert.equal((await get(1, '/v1/no')).objetos, 4);
  const c = await compararNos([url(1), url(2), 'http://127.0.0.1:1']);
  assert.ok(c.nos.find((n) => n.erro), 'nó fora do ar é relatado, não derruba a comparação');
});
