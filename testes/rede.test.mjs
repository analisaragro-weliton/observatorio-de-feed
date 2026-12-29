import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { resumirRede, palavrasDe } from '../src/rede-resumo.mjs';
import { criarRede, MINIMO } from '../servidor/rede.mjs';

const T = Date.UTC(2026, 10, 3, 15);
const eventos = [
  { t: T, tipo: 'pesquisa', fonte: 'google', termo: 'eleição prefeito Chapadinha' },
  { t: T + 6e4, tipo: 'pesquisa', fonte: 'google', termo: 'resultado eleição' },
  { t: T + 12e4, tipo: 'pesquisa_youtube', fonte: 'youtube', termo: 'vagas de emprego' },
  { t: T + 18e4, tipo: 'assistido', fonte: 'youtube', titulo: 'Debate dos candidatos' },
  { t: T + 24e4, tipo: 'navegacao', fonte: 'chrome', dominio: 'g1.globo.com' },
  { t: T + 30e4, tipo: 'navegacao', fonte: 'chrome', dominio: 'instagram.com' },
  { t: T + 36e4, tipo: 'anuncio_visto', fonte: 'youtube', canal: 'Banco X' },
];

test('resumo da rede: só contagem por plataforma, tipo, conteúdo e assunto; palavras só com 2+', () => {
  const r = resumirRede(eventos, 30);
  assert.deepEqual(r.plataformas, { google: 2, youtube: 3, chrome: 2 });
  assert.deepEqual(r.tipos, { pesquisa: 3, assistido: 1, navegacao: 2, anuncio_visto: 1 });
  assert.deepEqual(r.conteudos, { noticias: 1, redes: 1 });
  assert.equal(r.assuntos.politica, 3);
  assert.equal(r.assuntos.emprego, 1);
  assert.equal(r.horas.reduce((s, x) => s + x, 0), 6, 'anúncio não conta na hora');
  assert.doesNotMatch(JSON.stringify(r), /Chapadinha|g1\.globo|Debate|Banco/);
  assert.deepEqual(palavrasDe(eventos), ['eleição']);
});

function doar(rede, i, mun, extra = {}) {
  return rede.doar({ usuario: null, ip: `10.0.0.${i}`, corpo: { doador: i.toString(16).padStart(32, '0'), municipio: mun, mes: '2026-11', ...resumirRede(eventos, 30), palavras: ['eleição'], ...extra } });
}

test('doação: valida campos, substitui a anterior, limite por endereço e mínimo de 5', () => {
  const dir = mkdtempSync(join(tmpdir(), 'obs-rede-'));
  const rede = criarRede({ dir });
  assert.equal(rede.doar({ ip: '1.1.1.1', corpo: { municipio: '2112803', mes: '2026-11' } }).status, 400, 'sem código de quem doa');
  assert.equal(doar(rede, 1, '2112803', { termo: 'x' }).status, 400, 'campo a mais');
  assert.equal(doar(rede, 1, '2112803', { palavras: ['<script>'] }).status, 400);
  assert.equal(doar(rede, 1, '2112803', { plataformas: { orkut: 3 } }).status, 400);
  for (let i = 1; i <= 4; i++) assert.equal(doar(rede, i, '2112803').status, 201);
  assert.equal(doar(rede, 1, '2112803').corpo.naCidade, 4, 'mesmo doador substitui');
  let b = rede.regioes('uf', 'MA');
  assert.equal(b.regioes['2112803'].pessoas, 4);
  assert.equal(b.regioes['2112803'].plataformas, undefined, 'com 4 não mostra nada');
  assert.equal(rede.palavra('eleição').corpo.brasil, null);
  doar(rede, 5, '2112803');
  b = rede.regioes('uf', 'MA');
  const c = b.regioes['2112803'];
  assert.equal(c.pessoas, 5);
  assert.equal(c.assuntos.politica.pessoas, 1);
  assert.deepEqual(c.palavras, [{ palavra: 'eleição', pessoas: 1 }]);
  assert.equal(rede.regioes('brasil').regioes.MA.pessoas, 5);
  const p = rede.palavra('eleição').corpo;
  assert.equal(p.ufs.MA.pessoas, 5); assert.equal(p.municipios['2112803'].pessoas, 5);
  // limite por endereço
  const ip = '9.9.9.9';
  for (let i = 0; i < 5; i++) rede.doar({ ip, corpo: { doador: (100 + i).toString(16).padStart(32, '0'), municipio: '2111300', mes: '2026-11' } });
  assert.equal(rede.doar({ ip, corpo: { doador: 'f'.repeat(32), municipio: '2111300', mes: '2026-11' } }).status, 429);
  assert.doesNotMatch(readFileSync(join(dir, 'rede', 'doacoes.json'), 'utf8'), /0{20}/, 'código do navegador não fica em texto');
  assert.equal(MINIMO, 5);
  rmSync(dir, { recursive: true, force: true });
});

test('a mesma visita (site + vídeo) conta o assunto uma vez', () => {
  const t = Date.UTC(2026, 10, 3, 15);
  const r = resumirRede([{ t, tipo: 'navegacao', fonte: 'chrome', dominio: 'youtube.com', titulo: 'Debate dos candidatos' }, { t, tipo: 'assistido', fonte: 'youtube', titulo: 'Debate dos candidatos' }], 30);
  assert.equal(r.assuntos.politica, 1);
});

test('busca acha o começo da palavra e sugere as que existem', () => {
  const dir = mkdtempSync(join(tmpdir(), 'obs-rede3-'));
  const rede = criarRede({ dir });
  for (let i = 1; i <= 5; i++) doar(rede, i, '5208707', { palavras: [i % 2 ? 'agronomia' : 'agrotóxico', 'chuva'] });
  const r = rede.palavra('agro').corpo;
  assert.equal(r.brasil.pessoas, 5);
  assert.deepEqual(r.parecidas, []);
  const n = rede.palavra('futebol').corpo;
  assert.equal(n.brasil, null);
  assert.deepEqual(n.sugestoes, ['chuva']);
  rmSync(dir, { recursive: true, force: true });
});

test('período: doação leva a conta mês a mês e o mapa soma só os meses escolhidos', () => {
  const set = Date.UTC(2026, 8, 10, 15), out = Date.UTC(2026, 9, 10, 15);
  const ev = [
    { t: set, tipo: 'pesquisa', fonte: 'google', termo: 'eleição prefeito' },
    { t: out, tipo: 'assistido', fonte: 'tiktok', titulo: 'dança' },
    { t: out + 6e4, tipo: 'assistido', fonte: 'tiktok', titulo: 'receita' },
  ];
  const r = resumirRede(ev, 30);
  assert.deepEqual(Object.keys(r.meses).sort(), ['2026-09', '2026-10']);
  assert.deepEqual(r.meses['2026-09'].assuntos, { politica: 1 });
  assert.deepEqual(r.meses['2026-10'].plataformas, { tiktok: 2 });
  const dir = mkdtempSync(join(tmpdir(), 'obs-rede4-'));
  const rede = criarRede({ dir });
  for (let i = 1; i <= 5; i++) assert.equal(rede.doar({ ip: `10.1.0.${i}`, corpo: { doador: (500 + i).toString(16).padStart(32, '0'), municipio: '5208707', mes: '2026-10', ...r } }).status, 201);
  const tudo = rede.regioes('uf', 'GO').regioes['5208707'];
  const outubro = rede.regioes('uf', 'GO', '2026-10', '2026-10').regioes['5208707'];
  const setembro = rede.regioes('uf', 'GO', '2026-09', '2026-09').regioes['5208707'];
  assert.ok(tudo.assuntos.politica.taxa > 0);
  assert.equal(outubro.assuntos.politica.taxa, 0, 'em outubro ninguém pesquisou política');
  assert.equal(outubro.plataformas.tiktok.parcela, 1);
  assert.equal(setembro.plataformas.google.parcela, 1);
  assert.equal(rede.regioes('uf', 'GO', '2025-01', '2025-02').total.pessoas, 0, 'sem uso no período, sai da conta');
  assert.equal(rede.doar({ ip: '10.1.1.1', corpo: { doador: 'a'.repeat(32), municipio: '5208707', mes: '2026-10', meses: { '2026-13': {} } } }).status, 400);
  rmSync(dir, { recursive: true, force: true });
});
