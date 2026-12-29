// Radar: comparação nacional, bairros, mapa, doação de interesse e privacidade.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarNo } from '../servidor/no.mjs';
import { juntarBairros } from '../servidor/radar.mjs';
import { gravarContas, resumoDaSenha, novoSegredoTotp, codigoTotp, passoAtual } from '../servidor/acesso.mjs';
import { RAMOS, RAMO_DO_CNAE, ramosDoTexto, normalizarNome, resumirInteresse } from '../src/radar-ramos.mjs';
import { calcularMapa, dentro, projetor } from '../src/radar-mapa.mjs';
import { lerMvt, ladrilhoDe, paraLonLat, caixaDaDeteccao } from '../src/mvt.mjs';

// Escreve um Mapbox Vector Tile mínimo (uma camada), para fingir o Mapillary.
function mvt(nome, feicoes, extent = 4096) {
  const vi = (n) => { const o = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; o.push(b); } while (n); return o; };
  const campo = (f, t) => vi(f * 8 + t);
  const bloco = (f, bytes) => [...campo(f, 2), ...vi(bytes.length), ...bytes];
  const txt = (s) => [...new TextEncoder().encode(s)];
  const zz = (v) => (v < 0 ? -2 * v - 1 : 2 * v);
  const chaves = [], valores = [], idx = (lista, v) => { let i = lista.findIndex((x) => x === v); if (i < 0) { lista.push(v); i = lista.length - 1; } return i; };
  const fs = feicoes.map((f) => {
    const tags = [];
    for (const [k, v] of Object.entries(f.props || {})) tags.push(idx(chaves, k), idx(valores, v));
    const pts = f.pontos, tipo = f.tipo || (pts.length > 1 ? 3 : 1);
    const geo = [];
    let x = 0, y = 0;
    if (tipo === 1) { geo.push(1 | (pts.length << 3)); for (const [a, b] of pts) { geo.push(zz(a - x), zz(b - y)); x = a; y = b; } }
    else { geo.push(1 | (1 << 3), zz(pts[0][0]), zz(pts[0][1])); x = pts[0][0]; y = pts[0][1]; geo.push(2 | ((pts.length - 1) << 3)); for (const [a, b] of pts.slice(1)) { geo.push(zz(a - x), zz(b - y)); x = a; y = b; } geo.push(7 | (1 << 3)); }
    return [...campo(1, 0), ...vi(f.id || 0), ...bloco(2, tags.flatMap(vi)), ...campo(3, 0), ...vi(tipo), ...bloco(4, geo.flatMap(vi))];
  });
  const valor = (v) => (typeof v === 'string' ? bloco(1, txt(v)) : [...campo(5, 0), ...vi(v)]);
  const camada = [...campo(15, 0), 2, ...bloco(1, txt(nome)), ...fs.flatMap((f) => bloco(2, f)), ...chaves.flatMap((k) => bloco(3, txt(k))), ...valores.flatMap((v) => bloco(4, valor(v))), ...campo(5, 0), ...vi(extent)];
  return new Uint8Array(bloco(3, camada));
}

const ALVO = '5208707'; // "Goiânia" de mentira: 1 milhão de habitantes
const zeros = () => Object.fromEntries(RAMOS.map((r) => [r.id, [0, 0, 0]]));
let dir, no, base, chamadasFora = [];

// O mundo de fora, falso: IBGE e Overpass.
async function buscarFalso(url, op = {}) {
  chamadasFora.push(String(url));
  const ok = (j) => ({ ok: true, status: 200, json: async () => j });
  if (url.includes('/agregados/6579/')) {
    const series = [{ localidade: { id: ALVO }, serie: { 2026: '1000000' } }];
    for (let i = 0; i < 40; i++) series.push({ localidade: { id: String(5200000 + i) }, serie: { 2026: String(700000 + i * 20000) } });
    return ok([{ resultados: [{ series }] }]);
  }
  if (url.includes('/agregados/10295/')) {
    // renda mensal por pessoa: o alvo tem R$ 2.500; os pares vão de R$ 900 a R$ 4.020, sem relação com o porte
    const series = [{ localidade: { id: ALVO }, serie: { 2022: '2500.00' } }];
    for (let i = 0; i < 40; i++) series.push({ localidade: { id: String(5200000 + i) }, serie: { 2022: String(900 + ((i * 17) % 40) * 80) } });
    return ok([{ resultados: [{ series }] }]);
  }
  if (url.includes('/localidades/estados/GO/municipios')) return ok([{ id: 5208707, nome: 'Goiânia' }, { id: 5201405, nome: 'Aparecida de Goiânia' }]);
  if (url.includes('/malhas/estados/52')) return ok({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { codarea: '5208707' }, geometry: { type: 'Polygon', coordinates: [[[-49.4, -16.8], [-49.1, -16.8], [-49.1, -16.5], [-49.4, -16.8]]] } }, { type: 'Feature', properties: { codarea: 'x' }, geometry: { type: 'Polygon', coordinates: [] } }] });
  if (url.includes('/malhas/municipios/')) return ok({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[-49.4, -16.8], [-49.1, -16.8], [-49.1, -16.5], [-49.4, -16.5], [-49.4, -16.8]]] } }] });
  if (url.includes('tiles.mapillary.com')) {
    assert.match(String(url), /mly_map_feature_point\/2\/14\/\d+\/\d+\?access_token=MLY%7Cteste$/);
    const [, x, y] = String(url).match(/14\/(\d+)\/(\d+)\?/).map(Number);
    // placas de loja só no oeste (-49.35,-16.7), uma delas repetida em todos os ladrilhos; um anúncio; um hidrante (ignorado)
    const pts = [];
    for (let i = 0; i < 40; i++) pts.push({ id: i + 1, value: 'object--sign--store', ll: [-49.348 + (i % 5) * 0.001, -16.698 + Math.floor(i / 5) * 0.0005] });
    pts.push({ id: 900, value: 'object--sign--advertisement', ll: [-49.347, -16.697] }, { id: 901, value: 'object--fire-hydrant', ll: [-49.347, -16.6975] });
    const dentroDoLadrilho = pts.filter((p) => { const [tx, ty] = ladrilhoDe(p.ll[0], p.ll[1], 14); return tx === x && ty === y; });
    if (!dentroDoLadrilho.includes(pts[0])) dentroDoLadrilho.push(pts[0]); // a mesma placa vem também nos outros ladrilhos
    const n = 2 ** 14, px = (ll) => { const r = (ll[1] * Math.PI) / 180; return [Math.round((((ll[0] + 180) / 360) * n - x) * 4096), Math.round((((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n - y) * 4096)]; };
    const bytes = mvt('point', dentroDoLadrilho.map((p) => ({ id: p.id, props: { id: p.id, value: p.value, last_seen_at: Date.parse('2025-03-01') }, pontos: [px(p.ll)] })));
    return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
  }
  if (url.includes('graph.mapillary.com')) {
    assert.equal(op.headers?.authorization, 'OAuth MLY|teste', 'chave vai no cabeçalho, nunca na URL');
    assert.doesNotMatch(String(url), /access_token|MLY/);
    if (url.includes('/images')) return ok({ data: [{ id: 111, captured_at: Date.parse('2024-05-02'), is_pano: true }, { id: 222, captured_at: Date.parse('2025-07-09'), is_pano: false }] });
  }
  if (url.includes('interpreter')) {
    assert.match(String(op.body), /IBGE%3AGEOCODIGO/);
    const elements = [];
    // muito comércio no centro-leste (-49.18,-16.65), farmácia só no oeste (-49.35,-16.7)
    for (let i = 0; i < 300; i++) elements.push({ type: 'node', id: i, lat: -16.65 + (i % 10) * 0.002, lon: -49.18 + Math.floor(i / 10) * 0.0005 });
    for (let i = 0; i < 80; i++) elements.push({ type: 'node', id: 1000 + i, lat: -16.7 + (i % 8) * 0.002, lon: -49.35 + Math.floor(i / 8) * 0.001 });
    elements.push({ type: 'node', id: 9001, lat: -16.7, lon: -49.35, tags: { amenity: 'pharmacy', name: 'Farmácia Oeste' } });
    return ok({ osm3s: { timestamp_osm_base: '2026-12-01T00:00:00Z' }, elements });
  }
  return { ok: false, status: 404, json: async () => ({}) };
}

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'obs-radar-'));
  const cnpj = join(dir, 'radar', 'cnpj');
  mkdirSync(cnpj, { recursive: true });
  const ramosAlvo = zeros();
  ramosAlvo.farmacia = [200, 30, 10]; // 2 por 10 mil habitantes
  const iF = RAMOS.findIndex((r) => r.id === 'farmacia') + 2;
  const bairro = (nome, total, farm) => { const b = [nome, total, ...RAMOS.map(() => 0)]; b[iF] = farm; return b; };
  writeFileSync(join(cnpj, 'GO.json'), JSON.stringify({ mes: '2026-11', municipios: { [ALVO]: { nome: 'Goiânia', total: 20000, ramos: ramosAlvo, bairros: [bairro('CENTRO', 4000, 60), bairro('SETOR NOVO', 3000, 5), bairro('JARDIM VELHO', 500, 30)] } } }));
  const brasil = { [ALVO]: [20000, ...RAMOS.map((r) => (r.id === 'farmacia' ? 200 : 0))] };
  for (let i = 0; i < 40; i++) brasil[String(5200000 + i)] = [15000, ...RAMOS.map((r) => (r.id === 'farmacia' ? Math.round(((700000 + i * 20000) * 3) / 1e4) : 0))]; // pares com 3 por 10 mil
  writeFileSync(join(cnpj, 'brasil.json'), JSON.stringify({ mes: '2026-11', ramos: RAMOS.map((r) => r.id), municipios: brasil }));
  writeFileSync(join(cnpj, 'meta.json'), JSON.stringify({ mes: '2026-11', referencia: '20261101', janela12m: '20251101', ativos: 1, municipios: 41 }));
  const contas = { usuarios: {}, chaves: {} };
  const totps = {};
  for (const u of ['ana', 'bia', 'caio', 'davi', 'eva', 'fabi']) { totps[u] = novoSegredoTotp(); contas.usuarios[u] = { senha: resumoDaSenha('senha-boa-de-teste-123'), totp: totps[u], criado: 'x' }; }
  gravarContas(dir, contas);
  no = criarNo({ dir, acesso: 'fechado', registrar: () => {}, buscarFora: buscarFalso });
  await new Promise((ok) => no.servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${no.servidor.address().port}`;
  for (const u of Object.keys(totps)) {
    const r = await fetch(base + '/v1/sessao', { method: 'POST', headers: { 'content-type': 'application/json', origin: base }, body: JSON.stringify({ usuario: u, senha: 'senha-boa-de-teste-123', codigo: codigoTotp(totps[u], passoAtual(Date.now())) }) });
    cookies[u] = (r.headers.get('set-cookie') || '').split(';')[0];
  }
});
const cookies = {};
after(() => { no.servidor.close(); rmSync(dir, { recursive: true, force: true }); });
const pegar = (p, u = 'ana') => fetch(base + p, { headers: { cookie: cookies[u] } });

test('catálogo: CNAE em um ramo só, palavras pegam o interesse', () => {
  assert.equal(RAMO_DO_CNAE['4771701'], 'farmacia');
  assert.equal(RAMO_DO_CNAE['9313100'], 'academia');
  assert.deepEqual(ramosDoTexto('farmácia aberta perto de mim'), ['farmacia']);
  assert.ok(ramosDoTexto('curso de inglês barato').includes('idiomas'));
  assert.equal(normalizarNome('São Luís  do Paraitinga'), 'SAO LUIS DO PARAITINGA');
  for (const r of RAMOS) for (const c of r.cnaes) assert.match(c, /^\d{7}$/, `${r.id} ${c}`);
});

test('Radar fechado: sem sessão não responde', async () => {
  assert.equal((await fetch(base + '/v1/radar/ramos')).status, 401);
});

test('cidade: densidade, comparação com cidades do mesmo porte, veredito e bairros', async () => {
  const c = await (await pegar(`/v1/radar/cidade?municipio=${ALVO}&ramo=farmacia`)).json();
  assert.equal(c.oferta.ativos, 200);
  assert.equal(c.oferta.habitantesPorEstabelecimento, 5000);
  assert.equal(c.oferta.saldo12m, 20);
  assert.equal(c.comparacao.veredito, 'pouca_oferta'); // 2 contra 3 dos pares
  assert.ok(c.comparacao.cidades >= 15);
  assert.ok(Math.abs(c.comparacao.mediana - 3) < 0.06, String(c.comparacao.mediana));
  const f = c.ramos.find((x) => x.id === 'farmacia'); // a mesma conta, na lista de todos os ramos
  assert.equal(f.veredito, 'pouca_oferta');
  assert.equal(f.faltam, c.comparacao.faltamParaMediana);
  assert.equal(c.ritmo, null, 'sem a série de 5 anos, não inventa ritmo');
  assert.ok(Math.abs(c.comparacao.faltamParaMediana - 100) <= 6, String(c.comparacao.faltamParaMediana));
  // proporção da cidade = 200/20000 = 1%; SETOR NOVO tem 3000 empresas e só 5 farmácias
  assert.equal(c.bairros.oportunidades[0].nome, 'SETOR NOVO');
  assert.equal(c.bairros.oportunidades[0].lacuna, 25);
  assert.equal(c.interesse.ramos, null);
  assert.equal(c.fontes.cnpj, '2026-11');
});

test('ramo ou município inválido', async () => {
  assert.equal((await pegar('/v1/radar/cidade?municipio=123&ramo=farmacia')).status, 400);
  assert.equal((await pegar(`/v1/radar/cidade?municipio=${ALVO}&ramo=nada`)).status, 400);
  assert.equal((await pegar('/v1/radar/municipios?uf=XX')).status, 400);
  const m = await (await pegar('/v1/radar/municipios?uf=GO')).json();
  assert.equal(m.municipios[0].nome, 'Aparecida de Goiânia');
});

test('mapa: responde "processando", depois entrega e fica em cache', async () => {
  const antes = chamadasFora.filter((u) => u.includes('interpreter')).length;
  let r = await (await pegar(`/v1/radar/mapa?municipio=${ALVO}&ramo=farmacia`)).json();
  for (let i = 0; r.processando && i < 50; i++) { await new Promise((ok) => setTimeout(ok, 20)); r = await (await pegar(`/v1/radar/mapa?municipio=${ALVO}&ramo=farmacia`)).json(); }
  assert.equal(r.concorrentes.length, 1);
  assert.equal(r.concorrentes[0][2], 'Farmácia Oeste');
  assert.equal(r.movimento.length, 380);
  await pegar(`/v1/radar/mapa?municipio=${ALVO}&ramo=farmacia`);
  assert.equal(chamadasFora.filter((u) => u.includes('interpreter')).length, antes + 1, 'segunda vez vem do cache');

  const m = calcularMapa(r);
  assert.ok(m.destaques.length >= 1);
  // o lugar mais forte é o centro-leste: muito comércio e longe da única farmácia
  assert.ok(m.destaques[0].lon > -49.25, String(m.destaques[0].lon));
  assert.ok(m.destaques[0].dist > 1);
});

test('contorno: ponto dentro e fora', () => {
  const p = projetor({ features: [{ geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] } }] });
  assert.equal(dentro(p.km([0.5, 0.5]), p.aneis), true);
  assert.equal(dentro(p.km([1.5, 0.5]), p.aneis), false);
});

test('Espelho resume interesse só em contagem', () => {
  const r = resumirInteresse([
    { tipo: 'pesquisa', termo: 'farmácia 24 horas' },
    { tipo: 'navegacao', dominio: 'drogasil.com.br', titulo: 'Drogasil' },
    { tipo: 'anuncio_visto', canal: 'Drogaria X' },
    { tipo: 'assistido', titulo: 'farmácia' },
  ], 45);
  assert.deepEqual(r, { ramos: { farmacia: { pesquisas: 1, visitas: 1, anuncios: 1 } }, dias: 45 });
});

test('doação: só contagem, cidade escolhida, aparece a partir de 5 pessoas, uma por conta', async () => {
  const doar = (u, corpo) => fetch(base + '/v1/radar/interesse', { method: 'POST', headers: { cookie: cookies[u], origin: base, 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
  const corpo = { municipio: ALVO, mes: '2026-12', dias: 30, ramos: { farmacia: { pesquisas: 3, visitas: 1, anuncios: 2 } } };
  assert.equal((await doar('ana', { ...corpo, termos: ['dor de cabeça'] })).status, 400, 'campo extra é recusado');
  assert.equal((await doar('ana', { ...corpo, ramos: { invente: {} } })).status, 400);
  assert.equal((await fetch(base + '/v1/radar/interesse', { method: 'POST', headers: { cookie: cookies.ana, origin: 'https://outro.site', 'content-type': 'application/json' }, body: JSON.stringify(corpo) })).status, 403);
  for (const u of ['ana', 'ana', 'bia', 'caio', 'davi']) assert.equal((await doar(u, corpo)).status, 201);
  let i = await (await pegar(`/v1/radar/interesse?municipio=${ALVO}`)).json();
  assert.equal(i.doadores, 4, 'a mesma conta doando duas vezes conta uma');
  assert.equal(i.ramos, null);
  await doar('eva', { ...corpo, ramos: { academia: { pesquisas: 6, visitas: 0, anuncios: 0 } } });
  i = await (await pegar(`/v1/radar/interesse?municipio=${ALVO}`)).json();
  assert.equal(i.doadores, 5);
  assert.equal(i.ramos.farmacia.pessoas, 4);
  assert.ok(Math.abs(i.ramos.farmacia.parcela - 0.8) < 1e-9);
  assert.ok(Math.abs(i.ramos.farmacia.porPessoaMes - 3.2) < 1e-9);
  // o arquivo não tem nome de conta
  const arq = readFileSync(join(dir, 'radar', 'interesse.json'), 'utf8');
  for (const u of ['ana', 'bia', 'caio', 'davi', 'eva']) assert.ok(!arq.includes(`"${u}"`));
});

test('doação exige sessão de pessoa, não chave de máquina', async () => {
  assert.equal((await fetch(base + '/v1/radar/interesse', { method: 'POST', body: '{}' })).status, 401);
});

test('a base de empresas ainda não montada avisa em vez de quebrar', async () => {
  const d2 = mkdtempSync(join(tmpdir(), 'obs-radar2-'));
  const no2 = criarNo({ dir: d2, registrar: () => {}, buscarFora: buscarFalso });
  await new Promise((ok) => no2.servidor.listen(0, '127.0.0.1', ok));
  const r = await fetch(`http://127.0.0.1:${no2.servidor.address().port}/v1/radar/cidade?municipio=${ALVO}&ramo=farmacia`);
  assert.equal(r.status, 503);
  no2.servidor.close();
  rmSync(d2, { recursive: true, force: true });
});

test('a tela do Radar e a doação não usam HTML cru; a doação só envia no clique', () => {
  for (const f of ['radar.js', 'doar-interesse.js']) {
    const s = readFileSync(new URL(`../publico/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(s, /innerHTML|outerHTML|insertAdjacentHTML|eval\(/, f);
  }
  const d = readFileSync(new URL('../publico/doar-interesse.js', import.meta.url), 'utf8');
  assert.match(d, /botao\.addEventListener\('click'[\s\S]*\/v1\/radar\/interesse/);
  assert.equal((d.match(/\/v1\/radar\/interesse/g) || []).length, 1);
});

test('bairros com grafias diferentes somam', () => {
  const r = juntarBairros([['SET MARISTA', 10, 1], ['SETOR MARISTA', 5, 2], ['JD AMERICA', 3, 0], ['JARDIM AMERICA', 4, 1], ['ST. BUENO', 2, 0]]);
  assert.deepEqual(r.map((x) => x.slice(0, 3)), [['SETOR MARISTA', 15, 3], ['JARDIM AMERICA', 7, 1], ['SETOR BUENO', 2, 0]]);
});

test('ranking do estado: cidades com pouca oferta, da maior falta para a menor', async () => {
  const r = await (await pegar('/v1/radar/ranking?uf=GO&ramo=farmacia')).json();
  assert.equal(r.cidades, 1, 'só a cidade com base na UF entra');
  assert.equal(r.pouca, 1);
  assert.equal(r.oportunidades[0].id, ALVO);
  assert.ok(Math.abs(r.oportunidades[0].faltam - 100) <= 6);
  assert.equal(r.oportunidades[0].saldo12m, 20);
  const grande = await (await pegar('/v1/radar/ranking?uf=GO&ramo=farmacia&min=2000000')).json();
  assert.equal(grande.cidades, 0, 'filtro de porte tira a cidade');
  assert.equal((await pegar('/v1/radar/ranking?uf=XX&ramo=farmacia')).status, 400);
  assert.equal((await pegar('/v1/radar/ranking?uf=GO&ramo=nada')).status, 400);
});

test('comparar com o estado é o padrão; com o Brasil todo, a pedido', async () => {
  const b = await (await pegar(`/v1/radar/cidade?municipio=${ALVO}&ramo=farmacia&par=brasil`)).json();
  assert.equal(b.comparacao.escopo, 'brasil');
  const e = await (await pegar(`/v1/radar/cidade?municipio=${ALVO}&ramo=farmacia`)).json();
  assert.equal(e.comparacao.escopo, 'estado');
  // os 40 pares do teste são todos 52xxxxx (GO); de 0,5 a 2 milhões cabem os 40
  assert.equal(e.comparacao.cidades, b.comparacao.cidades);
  assert.equal(e.comparacao.fator, 2);
  const r = await (await pegar('/v1/radar/ranking?uf=GO&ramo=farmacia')).json();
  assert.equal(r.escopo, 'estado');
  assert.equal(r.oportunidades[0].id, ALVO);
});

test('o Brasil inteiro: um algarismo por cidade, igual à análise de cada uma', async () => {
  const pontos = JSON.parse(readFileSync(new URL('../src/municipios-pontos.json', import.meta.url), 'utf8'));
  assert.equal(pontos.length, 5570);
  assert.equal(new Set(pontos.map((p) => p[0])).size, 5570);
  for (const [id, nome, lon, lat, porte] of pontos) assert.ok(/^\d{7}$/.test(id) && nome && lon > -74.1 && lon < -28 && lat > -34 && lat < 5.5 && porte >= 0 && porte <= 3, id);
  const r = await pegar(`/v1/radar/brasil?ramo=farmacia`);
  assert.equal(r.status, 200);
  const b = await r.json();
  assert.match(b.situacoes, /^[0-4]{5570}$/);
  const conta = (cs) => [...b.situacoes].filter((c) => cs.includes(c)).length;
  assert.deepEqual([b.pouca, b.media, b.muita], [conta('14'), conta('2'), conta('3')]);
  const c = await (await pegar(`/v1/radar/cidade?municipio=${ALVO}&ramo=farmacia`)).json();
  const aqui = b.situacoes[pontos.findIndex((p) => p[0] === ALVO)];
  assert.equal({ 1: 'pouca_oferta', 4: 'pouca_oferta', 2: 'na_media', 3: 'muita_oferta' }[aqui], c.comparacao.veredito);
  assert.equal((await pegar(`/v1/radar/brasil?ramo=nada`)).status, 400);
});

test('ritmo de 5 anos: cidade contra o Brasil; base de outro mês não se mistura', async () => {
  const pasta = join(dir, 'radar', 'cnpj', 'serie');
  mkdirSync(pasta, { recursive: true });
  const linha = (e, a, b) => [...e, ...a, ...b];
  const vazia = new Array(16).fill(0);
  const doRamo = (l) => RAMOS.map((x) => (x.id === 'farmacia' ? l : vazia));
  const gravar = (mes) => writeFileSync(join(pasta, 'GO.json'), JSON.stringify({ mes, datas: ['20261101', '20251101', '20241101', '20231101', '20221101', '20211101'], ramos: RAMOS.map((x) => x.id), municipios: {
    [ALVO]: { total: [20000], ramos: doRamo(linha([200, 180, 170, 160, 150, 140], [30, 20, 20, 20, 20], [10, 10, 10, 10, 10])) },
    5201405: { total: [9000], ramos: doRamo(linha([100, 100, 100, 100, 100, 100], [20, 20, 20, 5, 5], [20, 15, 20, 5, 5])) } } }));
  const pedir = async () => (await pegar(`/v1/radar/cidade?municipio=${ALVO}&ramo=farmacia`)).json();
  gravar('2026-10');
  assert.equal((await pedir()).ritmo, null);
  gravar('2026-11');
  const { ritmo } = await pedir();
  assert.deepEqual(ritmo.estoque, [200, 180, 170, 160, 150, 140]);
  assert.ok(Math.abs(ritmo.crescimento - ((200 / 160) ** (1 / 3) - 1)) < 1e-9);
  assert.ok(Math.abs(ritmo.brasil.crescimento - ((300 / 260) ** (1 / 3) - 1)) < 1e-9);
  assert.ok(ritmo.saida < ritmo.brasil.saida);
  assert.equal(ritmo.inaptas12m, 0);
  const r = await (await pegar('/v1/radar/ranking?uf=GO&ramo=farmacia')).json();
  assert.ok(Math.abs(r.oportunidades[0].ritmo.crescimento - ritmo.crescimento) < 1e-9);
  assert.ok(r.ritmoBrasil.saida > 0);
});

test('planilha do estado traz todas as cidades; histórico mês a mês da cidade', async () => {
  const r = await (await pegar('/v1/radar/ranking?uf=GO&ramo=farmacia&todas=1')).json();
  assert.equal(r.todas.length, r.cidades);
  assert.equal((await (await pegar('/v1/radar/ranking?uf=GO&ramo=farmacia')).json()).todas, undefined, 'sem pedir, não vem');
  const hist = join(dir, 'radar', 'cnpj', 'historico');
  mkdirSync(hist, { recursive: true });
  const linha = (n) => ({ [ALVO]: [20000, ...RAMOS.map((x) => (x.id === 'farmacia' ? n : 0))] });
  writeFileSync(join(hist, '2026-10.json'), JSON.stringify({ mes: '2026-10', ramos: RAMOS.map((x) => x.id), municipios: linha(190) }));
  writeFileSync(join(hist, '2026-11.json'), JSON.stringify({ mes: '2026-11', ramos: RAMOS.map((x) => x.id), municipios: linha(200) }));
  writeFileSync(join(hist, 'lixo.txt'), 'x');
  const c = await (await pegar(`/v1/radar/cidade?municipio=${ALVO}&ramo=farmacia`)).json();
  assert.deepEqual(c.historico.map((h) => [h.mes, h.ativos]), [['2026-10', 190], ['2026-11', 200]]);
});

test('fotos de rua: placas de loja entram no movimento; links de fotos; chave fica no servidor', async () => {
  // sem chave: o mapa sai, avisando que a camada está desligada
  let r = await (await pegar(`/v1/radar/mapa?municipio=${ALVO}&ramo=farmacia`)).json();
  for (let i = 0; r.processando && i < 50; i++) { await new Promise((ok) => setTimeout(ok, 20)); r = await (await pegar(`/v1/radar/mapa?municipio=${ALVO}&ramo=farmacia`)).json(); }
  assert.deepEqual(r.ruas, { semChave: true });
  assert.equal((await pegar('/v1/radar/fotos?lat=-16.7&lon=-49.35')).status, 503);

  writeFileSync(join(dir, 'radar', 'mapillary-token'), 'MLY|teste' + String.fromCharCode(10));
  r = await (await pegar(`/v1/radar/mapa?municipio=${ALVO}&ramo=academia`)).json();
  for (let i = 0; r.processando && i < 50; i++) { await new Promise((ok) => setTimeout(ok, 20)); r = await (await pegar(`/v1/radar/mapa?municipio=${ALVO}&ramo=academia`)).json(); }
  assert.equal(r.ruas.placas.length, 40, 'placa repetida em dois quadros conta uma vez');
  assert.equal(r.ruas.anuncios.length, 1);
  assert.equal(r.ruas.anoMax, 2025);
  assert.ok(r.ruas.ladrilhos >= 1);
  assert.doesNotMatch(JSON.stringify(r), /MLY\|teste/);
  const m = calcularMapa(r);
  assert.equal(m.placas, 40);
  const oeste = m.celulas.filter((c) => c.placas > 0);
  assert.ok(oeste.length && oeste.every((c) => c.atividade === c.mov + c.placas));

  const f = await (await pegar('/v1/radar/fotos?lat=-16.7&lon=-49.35')).json();
  assert.deepEqual(f.fotos.map((x) => [x.id, x.em, x.pano]), [['222', '2025-07-09', false], ['111', '2024-05-02', true]]);
  assert.equal((await pegar('/v1/radar/fotos?lat=40&lon=-49')).status, 400);
});

test('placas: recorta cada placa marcada na foto, lê e guarda só as contagens', async () => {
  const { criarRadar, ALUGA } = await import('../servidor/radar.mjs');
  const d3 = mkdtempSync(join(tmpdir(), 'obs-placas-'));
  mkdirSync(join(d3, 'radar'), { recursive: true });
  writeFileSync(join(d3, 'radar', 'mapillary-token'), 'MLY|teste');
  // quatro placas perto; duas aparecem na mesma foto (a foto é lida uma vez só)
  const feicoes = [['f1', 'a', 0.0001], ['f2', 'b', 0.0003], ['f3', 'c', 0.0005], ['f4', 'a', 0.0002], ['f5', 'd', 0.0009]];
  const textos = { a: ['DROGARIA SAO JOSE', 'ABC-1234'], b: ['ALUGA-SE fone 99999'], c: ['RESTAURANTE DA ANA', 'DROGARIA'], d: ['xx'] };
  const contorno = (x0, y0, x1, y1) => Buffer.from(mvt('mpy-or', [{ id: 1, tipo: 3, pontos: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] }])).toString('base64');
  let simultaneas = 0, pico = 0;
  const caixasVistas = {};
  const buscar = async (url, op = {}) => {
    const u = String(url);
    if (u.includes('graph.mapillary.com')) {
      assert.equal(op.headers.authorization, 'OAuth MLY|teste');
      if (u.includes('/map_features')) return { ok: true, json: async () => ({ data: feicoes.map(([id, img, dl]) => ({ id, object_value: 'object--sign--store', geometry: { type: 'Point', coordinates: [-49.35 + dl, -16.7] }, images: { data: [{ id: img }] } })) }) };
      const img = u.match(/\.com\/(\w)\?/)[1];
      return { ok: true, json: async () => ({ thumb_original_url: `https://cdn.teste/${img}.jpg`, captured_at: Date.parse(`2025-0${'abcd'.indexOf(img) + 1}-10`), detections: { data: textos[img].map((_, i) => ({ value: 'object--sign--store', geometry: contorno(100 + i * 1000, 200, 900 + i * 1000, 600) })).concat([{ value: 'object--fire-hydrant', geometry: contorno(0, 0, 10, 10) }]) } }) };
    }
    const img = u.match(/teste\/(\w)\.jpg/)[1];
    return { ok: true, arrayBuffer: async () => new TextEncoder().encode(img).buffer };
  };
  const ocr = async (buf, caixas) => {
    simultaneas++; pico = Math.max(pico, simultaneas); await new Promise((ok) => setTimeout(ok, 5)); simultaneas--;
    const img = buf.toString();
    caixasVistas[img] = caixas;
    return textos[img];
  };
  const radar = criarRadar({ dir: d3, buscar, registrar: () => {}, ocr });
  assert.equal(radar.placas(-16.7, -49.35).status, 202);
  radar.placas(-16.71, -49.36); // segundo lugar na fila: espera o primeiro
  let r;
  for (let i = 0; i < 200; i++) { r = radar.placas(-16.7, -49.35); if (r.status === 200) break; await new Promise((ok) => setTimeout(ok, 10)); }
  assert.equal(r.status, 200);
  assert.equal(r.corpo.placasPerto, 5);
  assert.equal(r.corpo.lidas, 4, 'a foto "a" tem duas placas e é lida uma vez');
  assert.equal(r.corpo.placasLidas, 5, '"xx" não conta como placa lida');
  assert.deepEqual(r.corpo.porRamo, { farmacia: 2, restaurante: 1 });
  assert.equal(r.corpo.aluga, 1);
  assert.equal(pico, 1, 'uma leitura por vez');
  // a caixa vem do contorno marcado pelo Mapillary, em fração da foto; o hidrante fica de fora
  assert.equal(caixasVistas.a.length, 2);
  assert.deepEqual(caixasVistas.a[0].map((v) => +v.toFixed(3)), [+(100 / 4096).toFixed(3), +(200 / 4096).toFixed(3), +(900 / 4096).toFixed(3), +(600 / 4096).toFixed(3)]);
  const guardado = readFileSync(join(d3, 'radar', 'cache', 'placas5--16.7000--49.3500.json'), 'utf8');
  assert.doesNotMatch(guardado, /ABC-1234|99999|JOSE|ANA/, 'texto lido não é guardado');
  assert.ok(ALUGA.test('PASSO O PONTO') && ALUGA.test('Vende-se') && !ALUGA.test('FARMÁCIA'));
  rmSync(d3, { recursive: true, force: true });
});

test('leitor de vector tile: ida e volta de pontos e contorno', () => {
  const [x, y] = ladrilhoDe(-49.27, -16.67, 14);
  const c = lerMvt(mvt('point', [{ id: 7, props: { value: 'object--sign--store', id: 7 }, pontos: [[2048, 1024]] }])).point;
  assert.equal(c.feicoes[0].props.value, 'object--sign--store');
  const [lon, lat] = paraLonLat(c.feicoes[0].pontos[0], c.extent, 14, x, y);
  assert.deepEqual(ladrilhoDe(lon, lat, 14), [x, y]);
  const cx = caixaDaDeteccao(Buffer.from(mvt('mpy-or', [{ id: 1, tipo: 3, pontos: [[409, 819], [2048, 819], [2048, 1638], [409, 1638]] }])).toString('base64'));
  assert.deepEqual(cx.map((v) => +v.toFixed(2)), [0.1, 0.2, 0.5, 0.4]);
});

test('letreiro: vocabulário de fachada, palavras grudadas e curtas inteiras', async () => {
  const { ramosDaPlaca } = await import('../src/radar-ramos.mjs');
  const { ALUGA } = await import('../servidor/radar.mjs');
  const { textoDeLetreiro } = await import('../src/radar-ramos.mjs');
  assert.deepEqual(ramosDaPlaca('Repintura Automotiv DIASMOTORS'), ['oficina']);
  assert.deepEqual(ramosDaPlaca('DROGA'), ['farmacia']);
  assert.deepEqual(ramosDaPlaca('PANIFICADORA PÃO DE OURO'), ['padaria']);
  assert.deepEqual(ramosDaPlaca('BARBEARIA DO ZÉ'), ['beleza'], 'BARBEARIA não é bar');
  assert.deepEqual(ramosDaPlaca('POSTO PETROBRAS'), ['posto'], 'PETROBRAS não é pet');
  assert.deepEqual(ramosDaPlaca('Óptica Visão'), ['otica']);
  assert.deepEqual(ramosDaPlaca('DISTRIBUIDORA GOIANA PAPEIS LASER'), []);
  assert.ok(ALUGA.test(textoDeLetreiro('ALUGA-SE')) && ALUGA.test(textoDeLetreiro('PASSO O PONTO')));
});

test('mapa do estado: contorno dos municípios pelo código do IBGE', async () => {
  const r = await (await pegar('/v1/radar/malha-uf?uf=GO')).json();
  assert.equal(r.uf, 'GO');
  assert.deepEqual(r.municipios.map((m) => m.id), ['5208707'], 'só código de 7 dígitos');
  assert.equal(r.municipios[0].tipo, 'Polygon');
  assert.equal((await pegar('/v1/radar/malha-uf?uf=XX')).status, 400);
});

test('site aberto: cota de trabalho pesado por visitante e fila com teto', async () => {
  const { criarRadar } = await import('../servidor/radar.mjs');
  const d4 = mkdtempSync(join(tmpdir(), 'obs-cota-'));
  mkdirSync(join(d4, 'radar'), { recursive: true });
  writeFileSync(join(d4, 'radar', 'mapillary-token'), 'MLY|teste');
  const nunca = () => new Promise(() => {}); // trabalho que não termina: tudo fica na fila
  const radar = criarRadar({ dir: d4, buscar: nunca, registrar: () => {}, ocr: nunca });
  const st = [];
  for (let i = 0; i < 10; i++) st.push(radar.placas(-16.7 + i * 0.01, -49.35, '1.1.1.1').status);
  assert.deepEqual(st.slice(0, 8), Array(8).fill(202));
  assert.equal(st[8], 503, 'fila de leitura tem teto de 8');
  // cota por visitante: 15 em 10 minutos (aqui pelos mapas, que têm teto de 4 simultâneos)
  const r2 = criarRadar({ dir: d4, buscar: nunca, registrar: () => {}, ocr: nunca });
  const m = [];
  for (let i = 0; i < 5; i++) m.push(r2.mapa('5208707', ['farmacia', 'academia', 'pet', 'bar', 'otica'][i], '2.2.2.2').status);
  assert.deepEqual(m, [202, 202, 202, 202, 503]);
  const r3 = criarRadar({ dir: d4, buscar: nunca, registrar: () => {}, ocr: nunca });
  const f = [];
  for (let i = 0; i < 16; i++) f.push((await Promise.race([r3.fotos(-10 - i * 0.01, -40, '3.3.3.3'), new Promise((ok) => setTimeout(() => ok({ status: 'esperando' }), 5))])).status);
  assert.equal(f.filter((x) => x === 429).length, 1, 'a 16ª busca do mesmo visitante é recusada');
  assert.equal((await Promise.race([r3.fotos(-20, -40, '4.4.4.4'), new Promise((ok) => setTimeout(() => ok({ status: 'esperando' }), 5))])).status, 'esperando', 'outro visitante segue');
  rmSync(d4, { recursive: true, force: true });
});

test('mapa pela base local do OpenStreetMap: sem chamar o Overpass', async () => {
  const { criarRadar } = await import('../servidor/radar.mjs');
  const { ehMovimento, tagsDeRamo, centroDe } = await import('../bin/osm-local.mjs');
  assert.ok(ehMovimento({ shop: 'bakery' }) && ehMovimento({ amenity: 'pharmacy' }) && !ehMovimento({ amenity: 'bench' }));
  assert.deepEqual(tagsDeRamo({ amenity: 'pharmacy', name: 'X' }), ['amenity=pharmacy']);
  assert.deepEqual(centroDe({ type: 'Polygon', coordinates: [[[0, 0], [2, 0], [2, 4], [0, 4], [0, 0]]] }), [1, 2]);
  const d5 = mkdtempSync(join(tmpdir(), 'obs-osm-'));
  mkdirSync(join(d5, 'radar', 'osm'), { recursive: true });
  writeFileSync(join(d5, 'radar', 'osm', '5208707.json'), JSON.stringify({ id: '5208707', base: '2026-12-08', mov: [[-49.3, -16.7], [-49.31, -16.7]], pois: [[-49.3, -16.7, 'amenity=pharmacy', 'Drogaria A'], [-49.2, -16.6, 'shop=bakery', 'Padaria B']] }));
  let overpass = 0;
  const buscar = async (u) => {
    if (String(u).includes('interpreter')) { overpass++; throw new Error('não devia chamar'); }
    return { ok: true, json: async () => ({ type: 'FeatureCollection', features: [] }) };
  };
  const radar = criarRadar({ dir: d5, buscar, registrar: () => {} });
  let r;
  for (let i = 0; i < 50; i++) { r = radar.mapa('5208707', 'farmacia'); if (r.status !== 202) break; await new Promise((ok) => setTimeout(ok, 10)); }
  assert.equal(r.status, 200);
  assert.equal(overpass, 0);
  assert.deepEqual(r.corpo.concorrentes, [[-49.3, -16.7, 'Drogaria A']]);
  assert.equal(r.corpo.movimento.length, 2);
  assert.equal(r.corpo.osmEm, '2026-12-08');
  rmSync(d5, { recursive: true, force: true });
});

test('endereço do lugar: rua e bairro, com cache e identificação', async () => {
  const { criarRadar } = await import('../servidor/radar.mjs');
  const d6 = mkdtempSync(join(tmpdir(), 'obs-end-'));
  let chamadas = 0;
  const buscar = async (u, op) => {
    chamadas++;
    assert.match(String(u), /nominatim\.openstreetmap\.org\/reverse/);
    assert.match(op.headers['user-agent'], /observatorio-de-feed/);
    return { ok: true, json: async () => ({ address: { road: 'Avenida Goiás', suburb: 'Setor Central', city: 'Goiânia' } }) };
  };
  const radar = criarRadar({ dir: d6, buscar, registrar: () => {} });
  const r = await radar.endereco(-16.68, -49.26, '9.9.9.9');
  assert.deepEqual(r.corpo, { rua: 'Avenida Goiás', bairro: 'Setor Central', cidade: 'Goiânia' });
  await radar.endereco(-16.68, -49.26, '9.9.9.9');
  assert.equal(chamadas, 1, 'segunda vez vem do cache');
  const { calcularMapa } = await import('../src/radar-mapa.mjs');
  const m = calcularMapa({ contorno: { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[-49.4, -16.8], [-49.1, -16.8], [-49.1, -16.5], [-49.4, -16.5], [-49.4, -16.8]]] } }] }, movimento: [], lugares: [[-49.25, -16.65, 'Setor Bueno', 'suburb'], [-48, -10, 'Longe', 'suburb']] });
  assert.deepEqual(m.lugares.map((l) => l.nome), ['Setor Bueno'], 'só os de dentro do município');
  rmSync(d6, { recursive: true, force: true });
});
