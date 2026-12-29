import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { enderecoDe, sha256 } from '../src/canonico.mjs';
import { gerarChaves, assinar } from '../src/assinatura.mjs';
import { validarObjeto } from '../src/objetos.mjs';
import { calcularResultados, normalizarFonte } from '../src/relatorio.mjs';
import { metodologiaLocal, conferirRelatorio, textoDaMetodologia } from '../src/metodologia.mjs';
import { montarLote } from '../src/lote.mjs';
import { criarNo } from '../servidor/no.mjs';
import { enviarDoacao, normalizarNo } from '../extensao/envio.js';

const RODADA = '1a2b3c4d5e6f7081';
const OUTRA = 'ffffffffffffffff';

async function loteDe(contribuidor, ids, rodada = RODADA, anuncio = -1) {
  return montarLote({
    contribuidor, sessao: contribuidor.slice(0, 16), plataforma: 'youtube',
    contexto: { tipo: 'busca', par: { codigo: rodada, topico: 'reforma tributária' } },
    inicioMs: Date.parse('2026-12-08T23:05:00Z'),
    itensBrutos: ids.map((id, i) => ({ idConteudo: id, idAutor: '@c' + (i % 3), tipo_midia: 'video', patrocinado: i === anuncio, rotulo: i === anuncio ? 'Patrocinado' : undefined })),
  });
}

let lotes;
before(async () => {
  lotes = [
    await loteDe('a'.repeat(32), ['v1', 'v2', 'v3', 'v4', 'v5']),
    await loteDe('b'.repeat(32), ['v2', 'v1', 'v3', 'v9', 'v5'], RODADA, 3),
    await loteDe('c'.repeat(32), ['v7', 'v8', 'v1', 'v2', 'v6']),
    await loteDe('d'.repeat(32), ['x1', 'x2'], OUTRA),
  ];
});

const env = (l) => ({ tipo: 'lote', lote: l });

function relatorioDe(chave, lotesDaRodada, extra = {}) {
  const comHash = lotesDaRodada.map((l) => ({ hash: enderecoDe(env(l)), lote: l }));
  return assinar({
    tipo: 'relatorio', titulo: 'Rodada de teste', rodada: RODADA,
    lotes: comHash.map((x) => x.hash).sort(), metodologia: metodologiaLocal(),
    resultados: calcularResultados(comHash), autor: chave.publica, criado: '2026-12-08T23:40:00Z', ...extra,
  }, chave);
}

// ---------- reprodutibilidade ----------

test('a conta não depende da ordem dos lotes', () => {
  const comHash = lotes.slice(0, 3).map((l) => ({ hash: enderecoDe(env(l)), lote: l }));
  assert.deepEqual(calcularResultados(comHash), calcularResultados([...comHash].reverse()));
  const r = calcularResultados(comHash);
  assert.equal(r.pares[0].perfis, 3);
  assert.equal(r.anunciosPorFaixa.at(-1).ate, null); // Infinity vira null: tem forma canônica
});

test('hash da metodologia é o mesmo com fim de linha do Windows ou do Linux', () => {
  const ler = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  const lf = textoDaMetodologia((f) => ler(f).replace(/\r\n/g, '\n'));
  const crlf = textoDaMetodologia((f) => ler(f).replace(/\r?\n/g, '\r\n'));
  assert.equal(sha256(lf), sha256(crlf));
  assert.equal(sha256(lf), metodologiaLocal().codigo);
  assert.equal(normalizarFonte('// GERADO por x\na'), 'a'); // cópia da extensão dá o mesmo hash
});

// ---------- objeto relatório ----------

test('relatório válido; lote de outra rodada é recusado; lote ausente é "falta"', () => {
  const c = gerarChaves();
  const guardados = new Map(lotes.map((l) => [enderecoDe(env(l)), env(l)]));
  const ler = (h) => guardados.get(h) || null;
  assert.deepEqual(validarObjeto(relatorioDe(c, lotes.slice(0, 3)), ler).erros, []);
  assert.match(validarObjeto(relatorioDe(c, [lotes[0], lotes[3]]), ler).erros.join(), /não é desta rodada/);
  const r = relatorioDe(c, lotes.slice(0, 3));
  assert.ok(validarObjeto(r, () => null).falta);
});

test('conferência pega resultado adulterado', () => {
  const c = gerarChaves();
  const guardados = new Map(lotes.map((l) => [enderecoDe(env(l)), env(l)]));
  const ler = (h) => guardados.get(h) || null;
  const certo = relatorioDe(c, lotes.slice(0, 3));
  assert.equal(conferirRelatorio(certo, ler).confere, true);
  const r = structuredClone(certo.resultados);
  r.pares[0].semelhanca = 0.99; // "melhora" o número
  const falso = relatorioDe(c, lotes.slice(0, 3), { resultados: r });
  const conf = conferirRelatorio(falso, ler);
  assert.equal(conf.confere, false);
  assert.match(conf.diferencas.join(), /semelhanca/);
});

// ---------- nó: relatórios, página e envio da extensão ----------

let no, dir, base;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'no-obs4-'));
  no = criarNo({ dir });
  await new Promise((ok) => no.servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${no.servidor.address().port}`;
});
after(() => { no.servidor.close(); rmSync(dir, { recursive: true, force: true }); });

test('extensão envia ao nó: novo, depois "já enviado", e lote ruim não sai', async () => {
  const ruim = { ...lotes[0], email: 'x@y.z' };
  const r1 = await enviarDoacao(base, [...lotes, ruim], new Set());
  assert.equal(r1.novos, 4);
  assert.equal(r1.recusados, 1);
  const r2 = await enviarDoacao(base, lotes, new Set(r1.enviados));
  assert.equal(r2.enviadosAntes, 4);
  assert.throws(() => normalizarNo('http://inseguro.exemplo'), /https/);
});

test('nó lista relatórios com a conta refeita por ele', async () => {
  const c = gerarChaves();
  const post = (o) => fetch(base + '/v1/objetos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o) });
  assert.equal((await post(relatorioDe(c, lotes.slice(0, 3)))).status, 201);
  const r = structuredClone(relatorioDe(c, lotes.slice(0, 3)).resultados);
  r.pares[0].perfis = 30;
  assert.equal((await post(relatorioDe(c, lotes.slice(0, 3), { resultados: r, titulo: 'inflado' }))).status, 201);
  const { relatorios, metodologiaDoNo } = await (await fetch(base + '/v1/relatorios')).json();
  assert.equal(metodologiaDoNo.codigo, metodologiaLocal().codigo);
  const porTitulo = Object.fromEntries(relatorios.map((x) => [x.relatorio.titulo, x.conferenciaDoNo]));
  assert.equal(porTitulo['Rodada de teste'].confere, true);
  assert.equal(porTitulo['inflado'].confere, false);
});

test('página pública: arquivos da lista com CSP; nada fora da lista', async () => {
  for (const [p, tipo] of [['/', 'text/html'], ['/app.js', 'text/javascript'], ['/js/relatorio.mjs', 'text/javascript'], ['/js/espelho.mjs', 'text/javascript'], ['/observatorio.css', 'text/css']]) {
    const r = await fetch(base + p);
    assert.equal(r.status, 200, p);
    assert.ok(r.headers.get('content-type').startsWith(tipo), p);
    assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  }
  for (const p of ['/js/../servidor/deposito.mjs', '/js/metodologia.mjs', '/chave-do-no.json', '/publico/index.html', '/%2e%2e/package.json']) {
    assert.equal((await fetch(base + p)).status, 404, p);
  }
});

test('arquivo que não mudou volta 304, sem corpo e com a mesma proteção', async () => {
  const r = await fetch(base + '/app.js'), etag = r.headers.get('etag');
  assert.match(etag, /^"[\w-]{22}"$/);
  const igual = await fetch(base + '/app.js', { headers: { 'if-none-match': `W/${etag}` } });
  assert.equal(igual.status, 304);
  assert.equal((await igual.text()).length, 0);
  assert.match(igual.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal((await fetch(base + '/app.js', { headers: { 'if-none-match': '"outro"' } })).status, 200);
});

test('contato e Pix vêm da pasta de dados do nó, não do código', async () => {
  const pegar = async () => (await fetch(base + '/v1/contato')).json();
  assert.deepEqual(await pegar(), {});
  assert.equal((await fetch(base + '/pix-apoio.png')).status, 404);
  mkdirSync(join(dir, 'contato'), { recursive: true });
  writeFileSync(join(dir, 'contato', 'contato.json'), JSON.stringify({ email: 'ana@exemplo.org', segredo: 'x', pix: { codigo: '000201TESTE', chave: 'ana@exemplo.org', token: 'y' } }));
  assert.deepEqual(await pegar(), { email: 'ana@exemplo.org', pix: { codigo: '000201TESTE', chave: 'ana@exemplo.org' } }); // só os campos públicos
  for (const f of scriptsDaPagina()) assert.doesNotMatch(readFileSync(new URL(f, PUBLICO), 'utf8'), /br\.gov\.bcb\.pix|[\w.]@(gmail|yahoo|hotmail|outlook)\./i, f);
  assert.doesNotMatch(readFileSync(new URL('index.html', PUBLICO), 'utf8'), /mailto:/);
});

test('HEAD responde como GET, sem corpo; rota inexistente segue 404', async () => {
  for (const p of ['/', '/app.js', '/v1/no', '/v1/relatorios']) {
    const r = await fetch(base + p, { method: 'HEAD' });
    assert.equal(r.status, 200, p);
    assert.equal((await r.text()).length, 0, p);
  }
  const pagina = await fetch(base + '/', { method: 'HEAD' });
  assert.match(pagina.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal((await fetch(base + '/chave-do-no.json', { method: 'HEAD' })).status, 404);
  assert.equal((await fetch(base + '/v1/objetos', { method: 'HEAD' })).status, 404); // HEAD não vira POST
});

const PUBLICO = new URL('../publico/', import.meta.url);
const scriptsDaPagina = () => readdirSync(PUBLICO).filter((f) => f.endsWith('.js'));

test('página não injeta HTML vindo da rede nem usa estilo em atributo', () => {
  for (const f of scriptsDaPagina()) {
    const js = readFileSync(new URL(f, PUBLICO), 'utf8');
    assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/, f);
    assert.doesNotMatch(js, /setAttribute\(['"]style|style: [`'"]/, f); // a CSP bloqueia; usar .style
  }
});

test('todo script e todo import da página estão na lista servida pelo nó', async () => {
  const servidos = [];
  const html = readFileSync(new URL('index.html', PUBLICO), 'utf8');
  for (const m of html.matchAll(/(?:src|href)="(\/[^"#]*\.(?:js|css))"/g)) servidos.push(m[1]);
  for (const f of scriptsDaPagina()) {
    servidos.push('/' + f);
    const js = readFileSync(new URL(f, PUBLICO), 'utf8');
    for (const m of js.matchAll(/(?:from|import\()\s*'([^']+)'/g)) servidos.push(m[1].startsWith('./') ? m[1].slice(1) : m[1]);
  }
  for (const p of new Set(servidos)) assert.equal((await fetch(base + p)).status, 200, p);
});

test('Espelho não tem rede: nenhum fetch, envio ou chamada ao nó', () => {
  const js = readFileSync(new URL('espelho.js', PUBLICO), 'utf8');
  assert.doesNotMatch(js, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|api\(/);
});

test('resumo, rodada ao vivo e notas recentes', async () => {
  const r = await (await fetch(base + '/v1/resumo')).json();
  assert.ok(r.porTipo.lote >= 1 && Array.isArray(r.rodadas));
  for (const x of r.rodadas) {
    assert.match(x.codigo, /^[0-9a-f]{16}$/);
    assert.equal(typeof x.perfis, 'number'); // contagem, nunca a lista de contribuidores
    const v = await (await fetch(base + '/v1/rodadas/' + x.codigo)).json();
    assert.equal(v.perfis, x.perfis);
    assert.ok(!JSON.stringify(v).includes('contribuidor'));
    if (v.previa) { // a prévia e o relatório fechado dão o mesmo número
      const ls = await Promise.all(v.lotes.map(async (h) => ({ hash: h, lote: (await (await fetch(base + '/v1/objetos/' + h)).json()).lote })));
      assert.deepEqual(v.previa, JSON.parse(JSON.stringify(calcularResultados(ls).pares[0])));
    }
  }
  assert.equal((await fetch(base + '/v1/rodadas/naoehcodigo')).status, 404);
  const n = await (await fetch(base + '/v1/notas?recentes=1')).json();
  assert.ok(Array.isArray(n.notas));
});
