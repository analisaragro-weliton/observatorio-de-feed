import { test } from 'node:test';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { montarLote, normalizarConsulta } from '../src/lote.mjs';
import { validarLote } from '../src/validar.mjs';
import { autoresQueSomem, rbo, jaccardTopo, compararPares, anunciosPorFaixa, concentracaoAutores } from '../src/analise.mjs';
import { lerArquivo, montarEspelho } from '../src/espelho.mjs';
import { conteudoEsperado } from '../bin/montar-extensao.mjs';

const raiz = new URL('../', import.meta.url);
const C = '3f9a1c0e7b2d4a6f8e1c3b5d7f9a0c2e';
const brutos = (ids, extra = {}) => ids.map((id) => ({ idConteudo: id, idAutor: '@canal' + id.length, tipo_midia: 'video', patrocinado: false, ...extra }));

// ---------- lote ----------

test('lote montado passa no validador e não carrega o id cru', async () => {
  const l = await montarLote({ contribuidor: C, sessao: '9c4e2a7f1b3d5e80', plataforma: 'youtube',
    contexto: { tipo: 'busca', par: { codigo: '1a2b3c4d5e6f7081', topico: 'reforma tributária' } },
    inicioMs: Date.parse('2026-12-08T14:44:10Z'),
    itensBrutos: [...brutos(['UwJ7Z6mqsHk', 'DUA5Q9LpqRE']), { idConteudo: 'site:exemplo.com/oferta', tipo_midia: 'video', patrocinado: true, rotulo: 'Patrocinado' }] });
  assert.deepEqual(validarLote(l), []);
  assert.equal(l.inicio, '2026-12-08T14:30Z');
  const texto = JSON.stringify(l);
  for (const cru of ['UwJ7Z6mqsHk', '@canal', 'exemplo.com']) assert.ok(!texto.includes(cru), `vazou ${cru}`);
});

test('vídeo repetido na tela conta uma vez e posições seguem 1..n', async () => {
  const l = await montarLote({ contribuidor: C, sessao: '9c4e2a7f1b3d5e80', plataforma: 'youtube', contexto: { tipo: 'feed_inicial' },
    inicioMs: Date.now(), itensBrutos: brutos(['aaaaaaa', 'bbbbbbb', 'aaaaaaa', 'ccccccc']) });
  assert.deepEqual(l.itens.map((i) => i.posicao), [1, 2, 3]);
  assert.deepEqual(validarLote(l), []);
});

test('itens sem autor não viram um autor fictício só', async () => {
  const l = await montarLote({ contribuidor: C, sessao: '9c4e2a7f1b3d5e80', plataforma: 'youtube', contexto: { tipo: 'busca' },
    inicioMs: Date.now(), itensBrutos: brutos(['aaaaaaa', 'bbbbbbb'], { idAutor: null }) });
  assert.notEqual(l.itens[0].autor, l.itens[1].autor);
  assert.ok(l.itens.every((i) => i.sem_autor === true));
  assert.deepEqual(validarLote(l), []);
  // Short que falta para um perfil não é autor que some
  assert.equal(autoresQueSomem([l, l, { itens: [{ ...l.itens[0], conteudo: 'z' }, l.itens[1]] }]).somem.length, 0);
});

test('anúncio sem rótulo lido vira rótulo explícito, e passa', async () => {
  const l = await montarLote({ contribuidor: C, sessao: '9c4e2a7f1b3d5e80', plataforma: 'youtube', contexto: { tipo: 'feed_inicial' },
    inicioMs: Date.now(), itensBrutos: brutos(['aaaaaaa'], { patrocinado: true }) });
  assert.equal(l.itens[0].rotulo_patrocinio, '(rótulo não lido)');
  assert.deepEqual(validarLote(l), []);
});

test('consulta casa com o tópico sem ligar para maiúscula e espaço', () => {
  assert.equal(normalizarConsulta('  Reforma   TRIBUTÁRIA '), normalizarConsulta('reforma tributária'));
});

// ---------- análise ----------

test('RBO: igual = 1, disjunto = 0, inverter o topo pesa mais que inverter o fim', () => {
  const a = 'abcdefghij'.split('');
  assert.ok(Math.abs(rbo(a, a) - 1) < 1e-9);
  assert.equal(rbo(a, 'klmnopqrst'.split('')), 0);
  const topo = ['b', 'a', ...a.slice(2)];
  const fim = [...a.slice(0, 8), 'j', 'i'];
  assert.ok(rbo(a, topo) < rbo(a, fim));
  assert.equal(rbo([], a), null);
});

test('Jaccard do topo 10', () => {
  assert.equal(jaccardTopo(['a', 'b'], ['b', 'c']), 1 / 3);
});

test('pares: um contribuidor conta uma vez por rodada; rodada de 1 perfil não inventa número', () => {
  const lote = (contribuidor, ids, par = '1a2b3c4d5e6f7081') => ({ contribuidor, plataforma: 'youtube',
    contexto: { tipo: 'busca', topico: 't', par_auditoria: par },
    itens: ids.map((c, i) => ({ posicao: i + 1, conteudo: c, autor: 'x', patrocinado: c === 'z' })) });
  const r = compararPares([lote('p1', ['a', 'b', 'c']), lote('p1', ['a', 'b']), lote('p2', ['a', 'b', 'z']),
    lote('p3', ['q'], 'ffffffffffffffff')]);
  const r1 = r.find((x) => x.codigo === '1a2b3c4d5e6f7081');
  assert.equal(r1.perfis, 2);
  assert.equal(r1.emTodos, 2);
  assert.deepEqual(r1.anunciosPorPerfil, [0, 1 / 3]);
  assert.equal(r.find((x) => x.perfis === 1).semelhanca, null);
});

const sessao = (pessoa, ids, anuncios = []) => ({ contribuidor: pessoa, plataforma: 'youtube',
  contexto: { tipo: 'busca', topico: 't', par_auditoria: '1a2b3c4d5e6f7081' },
  itens: ids.map((c, i) => ({ posicao: i + 1, conteudo: c, autor: 'de-' + c, patrocinado: anuncios.includes(c) })) });

test('anúncio no meio da lista não vira personalização', () => {
  const [r] = compararPares([sessao('p1', ['a', 'b', 'c', 'd']), sessao('p2', ['x', 'a', 'b', 'y', 'c', 'd'], ['x', 'y'])]);
  assert.ok(Math.abs(r.semelhanca - 1) < 1e-9);
  assert.deepEqual(r.anunciosPorPerfil, [0, 1 / 3]);
});

test('controle: o que muda na repetição da mesma pessoa sai da personalização', () => {
  const a = ['a', 'b', 'c', 'd'], b = ['b', 'a', 'c', 'd'];
  const sem = compararPares([sessao('p1', a), sessao('p2', b)])[0];
  assert.equal(sem.personalizacao, null); // sem controle não se afirma nada
  const com = compararPares([sessao('p1', a), sessao('p1', b), sessao('p2', b)])[0];
  assert.equal(com.controle.pessoas, 1);
  assert.equal(com.personalizacao, 0); // trocar de pessoa mudou o mesmo que repetir a busca
  const muda = compararPares([sessao('p1', a), sessao('p1', a), sessao('p2', ['x', 'y', 'z', 'w'])])[0];
  assert.ok(muda.personalizacao > 0.99);
});

test('faixa de confiança: some com 2 perfis, fecha quando todos veem o mesmo, abre com divergência', () => {
  const a = ['a', 'b', 'c', 'd'];
  assert.equal(compararPares([sessao('p1', a), sessao('p2', a)])[0].faixa, null);
  const igual = compararPares(['p1', 'p2', 'p3', 'p4'].map((p) => sessao(p, a)))[0].faixa;
  assert.ok(igual.ate - igual.de < 1e-9);
  const misto = compararPares([...['p1', 'p2', 'p3'].map((p) => sessao(p, a)), sessao('p4', ['x', 'y', 'z', 'w'])])[0].faixa;
  assert.ok(misto.ate - misto.de > 0.3);
});

test('autor que some: só na profundidade que todos rolaram', () => {
  const r = autoresQueSomem([sessao('p1', ['a', 'b', 'c']), sessao('p2', ['a', 'b', 'c', 'fundo']), sessao('p3', ['a', 'c', 'q', 'b'])]);
  assert.equal(r.profundidade, 3);
  assert.deepEqual(r.somem, [{ autor: 'de-b', viram: 2, naoViram: 1 }]);
});

test('anúncios por faixa e concentração', () => {
  const itens = Array.from({ length: 12 }, (_, i) => ({ posicao: i + 1, autor: i < 6 ? 'a' : 'b' + i, patrocinado: i === 0 || i === 7 }));
  const f = anunciosPorFaixa([{ itens }]);
  assert.equal(f[0].parcela, 1 / 5);
  assert.equal(f[1].parcela, 1 / 5);
  assert.equal(concentracaoAutores(itens), 10 / 12); // 'a' (6) + quatro autores de 1
});

// ---------- espelho ----------

const atividade = JSON.stringify([
  { header: 'YouTube', title: 'Assistiu a Aula de solo', titleUrl: 'https://www.youtube.com/watch?v=abc', subtitles: [{ name: 'Canal A' }], time: '2026-11-02T01:00:00Z' },
  { header: 'YouTube', title: 'Assistiu a Outra aula', titleUrl: 'https://www.youtube.com/watch?v=def', subtitles: [{ name: 'Canal A' }], time: '2026-11-02T13:00:00Z' },
  { header: 'Pesquisa', title: 'Pesquisou preço do calcário', titleUrl: 'https://www.google.com/search?q=x', time: '2026-11-02T15:00:00Z' },
  { header: 'YouTube', title: 'Pesquisou calcário dolomítico', time: '2026-11-02T22:30:00Z' },
  { header: 'Maps', title: 'Visualizou área', time: '2026-11-02T10:00:00Z' },
]);

// Uma segunda-feira em São Paulo (UTC-3): casa de noite, trajeto, trabalho de dia, trajeto, casa.
const linha = JSON.stringify({ semanticSegments: [
  { startTime: '2026-11-01T22:00:00-03:00', endTime: '2026-11-02T08:00:00-03:00', visit: { topCandidate: { placeId: 'CASA', placeLocation: { latLng: '-23.5500°, -46.6300°' } } } },
  { startTime: '2026-11-02T08:00:00-03:00', endTime: '2026-11-02T08:40:00-03:00', activity: { distanceMeters: 12000, topCandidate: { type: 'IN_PASSENGER_VEHICLE' } } },
  { startTime: '2026-11-02T08:40:00-03:00', endTime: '2026-11-02T18:00:00-03:00', visit: { topCandidate: { placeId: 'TRAB', placeLocation: { latLng: '-23.6000°, -46.7000°' } } } },
  { startTime: '2026-11-02T18:00:00-03:00', endTime: '2026-11-02T18:45:00-03:00', activity: { distanceMeters: 12000, topCandidate: { type: 'IN_PASSENGER_VEHICLE' } } },
  { startTime: '2026-11-02T18:45:00-03:00', endTime: '2026-11-03T08:00:00-03:00', visit: { topCandidate: { placeId: 'CASA', placeLocation: { latLng: '-23.5500°, -46.6300°' } } } },
] });

test('reconhece os arquivos pela estrutura', () => {
  const a = lerArquivo(atividade);
  assert.equal(a.tipo, 'atividade');
  assert.deepEqual(a.eventos.map((e) => e.tipo), ['assistido', 'assistido', 'pesquisa', 'pesquisa_youtube']);
  assert.equal(lerArquivo(linha).tipo, 'localizacao');
  assert.equal(lerArquivo('{"locations":[]}').tipo, 'localizacao');
  assert.equal(lerArquivo('não é json').tipo, 'ilegivel');
});

test('Takeout antigo com data em milissegundos', () => {
  const ms = Date.parse('2026-11-02T12:00:00Z');
  const r = lerArquivo(JSON.stringify({ timelineObjects: [
    { placeVisit: { location: { latitudeE7: -235500000, longitudeE7: -466300000, placeId: 'P' }, duration: { startTimestampMs: String(ms), endTimestampMs: String(ms + 3600e3) } } },
    { activitySegment: { distance: 500, activityType: 'WALKING', duration: { startTimestamp: '2026-11-02T13:00:00Z', endTimestamp: '2026-11-02T13:10:00Z' } } },
  ] }));
  assert.equal(r.visitas.length, 1);
  assert.equal(r.visitas[0].lat, -23.55);
  assert.equal(r.trajetos.length, 1);
});

test('espelho deduz casa e trabalho e liga cada evento ao lugar', () => {
  const a = lerArquivo(atividade), l = lerArquivo(linha);
  const m = montarEspelho({ eventos: a.eventos, visitas: l.visitas, trajetos: l.trajetos }, 'America/Sao_Paulo');
  assert.ok(m.rotina.achouCasa && m.rotina.achouTrabalho);
  assert.ok(m.rotina.casaTrabalhoKm > 8 && m.rotina.casaTrabalhoKm < 9.5);
  // 01:00Z = 22h (casa) · 13:00Z = 10h (trabalho) · 15:00Z = 12h (trabalho) · 22:30Z = 19h30 (casa)
  assert.equal(m.ligacao.assistidos.casa, 1);
  assert.equal(m.ligacao.assistidos.trabalho, 1);
  assert.equal(m.ligacao.pesquisas.trabalho, 1);
  assert.equal(m.ligacao.pesquisas.casa, 1);
  assert.equal(m.assistidos.concentracao5, 1);
  assert.equal(m.assistidos.porHora[22], 1);
  assert.ok(m.pesquisas.palavras.some(([w]) => w === 'calcário'));
  assert.ok(m.deslocamento.kmPorDia > 0);
});

test('espelho só com histórico, sem localização, não quebra', () => {
  const m = montarEspelho({ eventos: lerArquivo(atividade).eventos }, 'America/Sao_Paulo');
  assert.equal(m.rotina, null);
  assert.equal(m.ligacao, null);
  assert.equal(m.assistidos.total, 2);
});

test('espelho aguenta histórico grande (sem estourar a pilha)', () => {
  const eventos = Array.from({ length: 200000 }, (_, i) => ({ t: Date.parse('2026-01-01T00:00:00Z') + i * 60e3, tipo: 'assistido', canal: 'c' + (i % 50) }));
  const m = montarEspelho({ eventos }, 'UTC');
  assert.equal(m.assistidos.total, 200000);
});

// ---------- extensão ----------

test('o leitor do YouTube só lê a lista da página do endereço', () => {
  const lido = [];
  const doc = { querySelector: (sel) => { lido.push(sel); return null; } };
  const caixa = vm.createContext({ URL, crypto });
  vm.runInContext(readFileSync(new URL('extensao/coleta/youtube.js', raiz), 'utf8'), caixa);
  for (const [url, tela] of [['/', 'ytd-browse'], ['/results?search_query=soja', 'ytd-search'], ['/shorts/abc', 'ytd-shorts']]) {
    assert.equal(caixa.extrairYoutube(doc, 'https://www.youtube.com' + url).itens.length, 0);
    assert.equal(lido.pop(), `ytd-page-manager > ${tela}:not([hidden])`);
  }
  assert.equal(caixa.extrairYoutube(doc, 'https://www.youtube.com/watch?v=1'), null);
});

test('extensao/lib está igual a src/ (rode bin/montar-extensao.mjs)', () => {
  for (const [nome, texto] of Object.entries(conteudoEsperado())) {
    assert.equal(readFileSync(new URL(`extensao/lib/${nome}`, raiz), 'utf8'), texto, `extensao/lib/${nome} desatualizado`);
  }
});

test('a extensão pede o mínimo: só storage, só youtube.com; nó só sob pedido', () => {
  const m = JSON.parse(readFileSync(new URL('extensao/manifest.json', raiz), 'utf8'));
  assert.deepEqual(m.permissions, ['storage']);
  assert.equal(m.host_permissions, undefined);
  assert.deepEqual(m.optional_host_permissions, ['https://*/*']); // pedida no clique, para um nó só
  assert.deepEqual(m.content_scripts.flatMap((c) => c.matches), ['https://www.youtube.com/*']);
});

test('o espelho não grava nem envia nada', () => {
  const fontes = ['src/espelho.mjs'].map((f) => readFileSync(new URL(f, raiz), 'utf8'));
  for (const s of fontes) {
    assert.doesNotMatch(s, /chrome\.storage|localStorage|indexedDB|fetch\(|sendMessage|XMLHttpRequest|download/);
  }
});

test('só envio.js chama a rede, e só depois do clique em Enviar', () => {
  const dir = new URL('extensao/', raiz);
  const arquivos = readdirSync(dir, { recursive: true }).filter((f) => /\.(m?js)$/.test(f) && f !== 'envio.js');
  const ler = (f) => readFileSync(new URL(f, dir), 'utf8');
  assert.match(ler('doar.js'), /permissions\.request[\s\S]*confirm\([\s\S]*enviarDoacao\(/);
  assert.match(ler('popup.js'), /\$\('enviar'\)\.addEventListener\('click'[\s\S]*doar\(/);
  assert.match(ler('rodada.js'), /\$\('enviar-rodada'\)\.addEventListener\('click'[\s\S]*doar\(daRodada\(/);
  const usos = (nome) => arquivos.filter((f) => ler(f).includes(nome));
  assert.deepEqual(usos('enviarDoacao('), ['doar.js']);
  assert.deepEqual(usos('await doar(').sort(), ['popup.js', 'rodada.js']);
  assert.equal((ler('popup.js') + ler('rodada.js')).match(/\bdoar\(/g).length, 2);
  for (const f of arquivos) {
    assert.doesNotMatch(readFileSync(new URL(f, dir), 'utf8'), /fetch\(|XMLHttpRequest|WebSocket|sendBeacon/, f);
  }
});
