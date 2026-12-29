import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validarLote } from '../src/validar.mjs';
import { codigoPublico, inicioArredondado, novoContribuidor, novaSessao } from '../src/codigos.mjs';

const ler = (n) => JSON.parse(readFileSync(new URL(`../exemplos/${n}`, import.meta.url), 'utf8'));
const base = () => ler('lote-valido.json');
const motivos = (lote) => validarLote(lote).join('\n');

test('o exemplo válido passa', () => {
  assert.deepEqual(validarLote(base()), []);
});

test('o exemplo recusado é recusado', () => {
  assert.ok(validarLote(ler('lote-recusado.json')).length >= 5);
});

// A garantia central: campo que ninguém permitiu não entra, em qualquer nível.
for (const [onde, mexer] of [
  ['raiz', (l) => { l.nome_da_conta = 'fulano'; }],
  ['contexto', (l) => { l.contexto.url = 'https://x.com/busca?q=a'; }],
  ['item', (l) => { l.itens[0].comentarios = ['oi']; }],
]) {
  test(`campo extra na ${onde} é recusado`, () => {
    const l = base(); mexer(l);
    assert.match(motivos(l), /campo não permitido/);
  });
}

test('hora não arredondada é recusada', () => {
  const l = base(); l.inicio = '2026-12-08T14:31Z';
  assert.match(motivos(l), /\$\.inicio/);
});

test('código que não é hash é recusado (ex.: id cru da publicação)', () => {
  const l = base(); l.itens[0].autor = 'fulano_oficial';
  assert.match(motivos(l), /itens\[0\]\.autor: formato/);
});

test('posição repetida é recusada', () => {
  const l = base(); l.itens[2].posicao = 2;
  assert.match(motivos(l), /repetida ou fora de ordem/);
});

test('patrocínio incoerente é recusado nos dois sentidos', () => {
  const a = base(); a.itens[0].rotulo_patrocinio = 'Patrocinado';
  assert.match(motivos(a), /não patrocinado/);
  const b = base(); delete b.itens[2].rotulo_patrocinio;
  assert.match(motivos(b), /sem o rótulo/);
});

test('tópico só dentro de par de auditoria, e par só em busca', () => {
  const a = base(); delete a.contexto.par_auditoria;
  assert.match(motivos(a), /só existe dentro de um par/);
  const b = base(); b.contexto.tipo = 'feed_inicial';
  assert.match(motivos(b), /só em contexto de busca/);
});

for (const t of ['fulano@gmail', 'www.site.com', '11987654321']) {
  test(`tópico com cara de dado pessoal é recusado: ${t}`, () => {
    const l = base(); l.contexto.topico = t;
    assert.match(motivos(l), /parece dado pessoal/);
  });
}

test('tópico comum com acento passa', () => {
  const l = base(); l.contexto.topico = 'reforma tributária';
  assert.deepEqual(validarLote(l), []);
});

test('lote que não é objeto não derruba o validador', () => {
  assert.ok(validarLote(null).length > 0);
  assert.ok(validarLote([]).length > 0);
  assert.ok(validarLote({ itens: 'x' }).length > 0);
});

test('mesma publicação dá o mesmo código em dois aparelhos; outra dá outro', async () => {
  const a = await codigoPublico('tiktok', '123');
  assert.equal(a, await codigoPublico('tiktok', '123'));
  assert.notEqual(a, await codigoPublico('tiktok', '124'));
  assert.notEqual(a, await codigoPublico('youtube', '123'));
  assert.match(a, /^[0-9a-f]{64}$/);
});

test('sorteios têm o tamanho do esquema e não se repetem', () => {
  assert.match(novoContribuidor(), /^[0-9a-f]{32}$/);
  assert.match(novaSessao(), /^[0-9a-f]{16}$/);
  assert.notEqual(novoContribuidor(), novoContribuidor());
});

test('início arredondado cai em 15 minutos e passa no esquema', () => {
  assert.equal(inicioArredondado(new Date('2026-12-08T14:44:59.999Z')), '2026-12-08T14:30Z');
  assert.equal(inicioArredondado(new Date('2026-12-08T14:45:00Z')), '2026-12-08T14:45Z');
  const l = base(); l.inicio = inicioArredondado();
  assert.deepEqual(validarLote(l), []);
});
