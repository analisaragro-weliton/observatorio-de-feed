// Espelho: cada formato de exportação é reconhecido pelo conteúdo, e a análise profunda.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateRawSync, crc32 } from 'node:zlib';
import { lerFonte, lerZip, deTexto, lerCsv } from '../src/espelho-fontes.mjs';
import { analisarProfundo, categoriaDoSite } from '../src/espelho-perfil.mjs';

const tipos = (r) => r.eventos.reduce((m, e) => ({ ...m, [e.tipo]: (m[e.tipo] || 0) + 1 }), {});

test('datas: ISO, UTC sem fuso, DMY, MDY com AM/PM, Takeout em HTML e micro/milissegundos', () => {
  assert.equal(deTexto('2026-12-09T01:25:53.505Z'), Date.UTC(2026, 11, 9, 1, 25, 53, 505));
  assert.equal(deTexto('2026-12-09 01:25:53', { utc: true }), Date.UTC(2026, 11, 9, 1, 25, 53));
  assert.equal(deTexto('25/11/2026 14:30'), new Date(2026, 10, 25, 14, 30).getTime());
  assert.equal(deTexto('11/25/2026 2:30 PM', { ordem: 'mdy' }), new Date(2026, 10, 25, 14, 30).getTime());
  assert.equal(deTexto('8 de dez. de 2026, 10:00:05 BRT'), new Date(2026, 11, 8, 10, 0, 5).getTime());
  assert.equal(deTexto('Dec 8, 2026, 10:00:05 PM EST'), new Date(2026, 11, 8, 22, 0, 5).getTime());
  assert.equal(deTexto('1796800000000000'), 1796800000000);
  assert.equal(deTexto('1796800000'), 1796800000000);
});

test('CSV com aspas, vírgula dentro do campo e BOM', () => {
  assert.deepEqual(lerCsv('﻿a,b\r\n"x, y","com ""aspas"""\n'), [['a', 'b'], ['x, y', 'com "aspas"']]);
});

test('histórico do Edge (CSV): navegação, pesquisa no Google e vídeo do YouTube', () => {
  const csv = '﻿DateTime,NavigatedToUrl,PageTitle\n'
    + '2026-12-09T01:25:53.505Z,https://www.google.com/search?q=sintomas+de+dengue&oq=x,sintomas de dengue - Pesquisa Google\n'
    + '2026-12-09T01:26:00.000Z,https://www.youtube.com/watch?v=abc,"Receita, fácil - YouTube"\n'
    + '2026-12-09T01:27:00.000Z,https://g1.globo.com/economia/,g1\n'
    + '2026-12-09T01:28:00.000Z,edge://settings,Configurações\n';
  const r = lerFonte('BrowserHistory_08_12_2026.csv', csv);
  assert.equal(r.tipo, 'navegador');
  assert.deepEqual(tipos(r), { navegacao: 3, pesquisa: 1, assistido: 1 });
  assert.equal(r.eventos.find((e) => e.tipo === 'pesquisa').termo, 'sintomas de dengue');
  assert.equal(r.eventos.find((e) => e.tipo === 'assistido').titulo, 'Receita, fácil');
});

test('histórico de navegador em DMY com data e hora separadas', () => {
  const r = lerFonte('h.csv', 'Date;Time;URL;Title\n25/11/2026;14:30;https://mercadolivre.com.br/x;ML\n');
  assert.equal(r.eventos[0].t, new Date(2026, 10, 25, 14, 30).getTime());
  assert.equal(r.eventos[0].dominio, 'mercadolivre.com.br');
});

test('Netflix (ViewingActivity.csv)', () => {
  const r = lerFonte('ViewingActivity.csv', 'Profile Name,Start Time,Duration,Attributes,Title,Supplemental Video Type,Device Type,Bookmark,Latest Bookmark,Country\nW,2026-12-01 23:10:00,00:42:00,,Série X: Temporada 1: Episódio 3,,TV,,,BR\n');
  assert.equal(r.tipo, 'netflix');
  assert.equal(r.eventos[0].canal, 'Série X');
  assert.equal(r.eventos[0].t, Date.UTC(2026, 11, 1, 23, 10));
});

test('Chrome do Takeout (History.json)', () => {
  const r = lerFonte('History.json', JSON.stringify({ 'Browser History': [{ title: 'Nubank', url: 'https://nubank.com.br/', time_usec: 1796800000000000 }] }));
  assert.equal(r.tipo, 'chrome');
  assert.equal(r.eventos[0].dominio, 'nubank.com.br');
  assert.equal(r.eventos[0].t, 1796800000000);
});

test('Minha atividade (JSON) segue lendo YouTube e Pesquisa, e agora anúncios', () => {
  const r = lerFonte('MinhaAtividade.json', JSON.stringify([
    { header: 'YouTube', title: 'Assistiu a Vídeo', titleUrl: 'https://www.youtube.com/watch?v=1', subtitles: [{ name: 'Canal A' }], time: '2026-12-01T10:00:00Z' },
    { header: 'Pesquisa', title: 'Pesquisou empréstimo consignado', time: '2026-12-01T11:00:00Z' },
    { header: 'Google Ads', title: 'Banco Q', details: [{ name: 'Do Google Ads' }], time: '2026-12-01T12:00:00Z' },
  ]));
  assert.deepEqual(tipos(r), { assistido: 1, pesquisa: 1, anuncio_visto: 1 });
});

test('Minha atividade em HTML', () => {
  const bloco = (prod, corpo) => `<div class="outer-cell mdl-cell"><div class="mdl-grid"><div class="header-cell"><p class="mdl-typography--title">${prod}<br></p></div><div class="content-cell mdl-cell mdl-cell--6-col mdl-typography--body-1">${corpo}</div></div></div>`;
  const html = '<html><body>'
    + bloco('YouTube', 'Assistiu a <a href="https://www.youtube.com/watch?v=1">Vídeo &amp; cia</a><br><a href="https://www.youtube.com/channel/x">Canal B</a><br>8 de dez. de 2026, 10:00:05 BRT')
    + bloco('Pesquisa', 'Pesquisou <a href="https://www.google.com/search?q=igreja">igreja perto</a><br>8 de dez. de 2026, 11:00:00 BRT')
    + '</body></html>';
  const r = lerFonte('MinhaAtividade.html', html);
  assert.equal(r.tipo, 'atividade_html');
  assert.equal(r.eventos[0].titulo, 'Vídeo & cia');
  assert.equal(r.eventos[0].canal, 'Canal B');
  assert.equal(r.eventos[1].termo, 'igreja perto');
});

test('Spotify (StreamingHistory e o histórico estendido)', () => {
  const r = lerFonte('StreamingHistory0.json', JSON.stringify([{ endTime: '2026-12-01 22:10', artistName: 'Artista', trackName: 'Faixa', msPlayed: 180000 }, { endTime: '2026-12-01 22:11', artistName: 'Pulou', trackName: 'x', msPlayed: 2000 }]));
  assert.equal(r.tipo, 'spotify');
  assert.equal(r.eventos.length, 1);
  const e = lerFonte('Streaming_History_Audio_2026.json', JSON.stringify([{ ts: '2026-12-01T22:10:00Z', ms_played: 200000, master_metadata_album_artist_name: 'A', master_metadata_track_name: 'B' }]));
  assert.equal(e.eventos[0].canal, 'A');
});

test('TikTok (user_data.json)', () => {
  const r = lerFonte('user_data.json', JSON.stringify({ Activity: {
    'Video Browsing History': { VideoList: [{ Date: '2026-12-01 10:00:00', Link: 'https://x' }, { Date: '2026-12-01 10:01:00', Link: 'https://y' }] },
    'Search History': { SearchList: [{ Date: '2026-12-01 10:02:00', SearchTerm: 'vaga de emprego' }] },
  } }));
  assert.equal(r.tipo, 'tiktok');
  assert.deepEqual(tipos(r), { assistido: 2, pesquisa: 1 });
});

test('Instagram: anunciantes com sua lista e tópicos atribuídos', () => {
  const anunc = lerFonte('advertisers_using_your_activity_or_information.json', JSON.stringify({ ig_custom_audiences_all_types: [{ advertiser_name: 'Loja A', has_data_file_custom_audience: true }, { advertiser_name: 'Banco B' }] }));
  assert.deepEqual(anunc.anunciantes.map((a) => a.nome), ['Loja A', 'Banco B']);
  const topicos = lerFonte('recommended_topics.json', JSON.stringify({ topics_your_topics: [{ string_map_data: { Name: { value: 'Futebol' } } }] }));
  assert.equal(topicos.interesses[0].nome, 'Futebol');
  const vistos = lerFonte('ads_viewed.json', JSON.stringify({ impressions_history_ads_seen: [{ string_map_data: { Author: { value: 'loja.x' }, Time: { timestamp: 1796800000 } } }] }));
  assert.equal(vistos.eventos[0].tipo, 'anuncio_visto');
  assert.equal(vistos.eventos[0].canal, 'loja.x');
});

test('X (Twitter): ad-impressions.js', () => {
  const js = 'window.YTD.ad_impressions.part0 = [{"ad":{"adsUserData":{"adImpressions":{"impressions":[{"impressionTime":"2026-12-01 10:00:00","advertiserInfo":{"advertiserName":"Marca Z"}}]}}}}]';
  const r = lerFonte('ad-impressions.js', js);
  assert.equal(r.tipo, 'x');
  assert.equal(r.anunciantes[0].nome, 'Marca Z');
  assert.equal(r.eventos.length, 1);
});

test('formato desconhecido e arquivo quebrado não derrubam', () => {
  assert.equal(lerFonte('x.json', '{"nada": 1}').tipo, 'desconhecido');
  assert.equal(lerFonte('x.json', '{quebrado').tipo, 'ilegivel');
  assert.equal(lerFonte('x.csv', 'a,b\n1,2\n').tipo, 'desconhecido');
});

// zip mínimo: um arquivo comprimido, um guardado, uma foto que deve ser pulada
function zip(arquivos) {
  const locais = [], centrais = [];
  let pos = 0;
  for (const { nome, texto, guardar } of arquivos) {
    const bruto = Buffer.from(texto), dados = guardar ? bruto : deflateRawSync(bruto), n = Buffer.from(nome);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(guardar ? 0 : 8, 8); l.writeUInt32LE(crc32(bruto), 14); l.writeUInt32LE(dados.length, 18); l.writeUInt32LE(bruto.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(guardar ? 0 : 8, 10); c.writeUInt32LE(crc32(bruto), 16); c.writeUInt32LE(dados.length, 20); c.writeUInt32LE(bruto.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(pos, 42);
    locais.push(l, n, dados); centrais.push(c, n);
    pos += 30 + n.length + dados.length;
  }
  const dir = Buffer.concat(centrais), fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(arquivos.length, 8); fim.writeUInt16LE(arquivos.length, 10); fim.writeUInt32LE(dir.length, 12); fim.writeUInt32LE(pos, 16);
  return new Blob([Buffer.concat([...locais, dir, fim])]);
}

test('zip do Takeout: abre os textos e pula fotos e e-mail', async () => {
  const z = zip([
    { nome: 'Takeout/Chrome/History.json', texto: JSON.stringify({ 'Browser History': [{ url: 'https://gov.br/', time_usec: 1796800000000000 }] }) },
    { nome: 'Takeout/YouTube/historico.csv', texto: 'DateTime,NavigatedToUrl,PageTitle\n2026-12-09T01:25:53Z,https://a.com/,a\n', guardar: true },
    { nome: 'Takeout/Google Fotos/album/meta.json', texto: '{"x":1}' },
    { nome: 'Takeout/Mail/x.json', texto: '{"x":1}' },
  ]);
  const dentro = await lerZip(z);
  assert.deepEqual(dentro.map((x) => x.nome), ['Takeout/Chrome/History.json', 'Takeout/YouTube/historico.csv']);
  assert.equal(lerFonte(dentro[0].nome, dentro[0].texto).eventos[0].dominio, 'gov.br');
});

test('categorias de site', () => {
  assert.equal(categoriaDoSite('web.whatsapp.com'), 'Redes sociais');
  assert.equal(categoriaDoSite('nubank.com.br'), 'Bancos e finanças');
  assert.equal(categoriaDoSite('receita.fazenda.gov.br'), 'Governo e serviços públicos');
  assert.equal(categoriaDoSite('pt.betano.com'), 'Apostas e jogos de azar');
  assert.equal(categoriaDoSite('exemplo.com'), 'Outros');
});

test('análise profunda: ritmo, sensíveis, perfil, anunciantes e bolha', () => {
  const t0 = Date.UTC(2026, 10, 2, 12); // 9h em Brasília, segunda
  const eventos = [];
  for (let d = 0; d < 14; d++) {
    for (let k = 0; k < 10; k++) eventos.push({ t: t0 + d * 864e5 + k * 3600e3, tipo: 'navegacao', fonte: 'navegador', dominio: k < 6 ? 'nubank.com.br' : 'g1.globo.com' });
    eventos.push({ t: t0 + d * 864e5 + 30e3, tipo: 'pesquisa', fonte: 'google', termo: 'empréstimo para negativado' });
  }
  eventos.push({ t: t0 + 15 * 3600e3, tipo: 'pesquisa', fonte: 'google', termo: 'sintomas de ansiedade' }); // meia-noite em Brasília
  const f = analisarProfundo({ eventos, anunciantes: [{ nome: 'Financeira X', fonte: 'instagram' }], interesses: [{ nome: 'Crédito', fonte: 'instagram' }] }, 'America/Sao_Paulo');
  assert.equal(f.ritmo.semana[1][9], 4); // segunda 9h: 2 segundas × (1 navegação + 1 pesquisa)
  assert.equal(f.ritmo.madrugada, 1);
  assert.equal(f.ritmo.diasAtivos, 14);
  assert.ok(Math.abs(f.ritmo.comecaHora - 9) < 0.1);
  assert.equal(f.sensiveis[0].id, 'financas');
  assert.ok(f.sensiveis.some((s) => s.id === 'saude'));
  assert.deepEqual(f.sites.categorias[0], ['Bancos e finanças', 84]);
  assert.ok(f.perfil.some((p) => p.nome === 'Bancos e finanças'));
  assert.equal(f.anuncios.quem[0][0], 'Financeira X');
  assert.equal(f.interessesDeclarados[0].nome, 'Crédito');
  assert.equal(f.bolha.topo5Sites, 1);
  assert.equal(f.bolha.fontesDeNoticia, 1);
});

test('vazio não quebra', () => {
  const f = analisarProfundo({}, 'UTC');
  assert.equal(f.total, 0);
});

test('Espelho continua sem rede nem gravação, nos módulos novos também', () => {
  for (const f of ['src/espelho-fontes.mjs', 'src/espelho-perfil.mjs']) {
    const s = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.doesNotMatch(s, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|indexedDB|chrome\.storage/, f);
  }
});
