#!/usr/bin/env node
// RADAR — agrega a base aberta do CNPJ (Receita Federal) em contagens.
//
//   node bin/cnpj-agregar.mjs [--mes 2026-11] [--dados /var/lib/observatorio]
//
// Baixa um arquivo Estabelecimentos por vez, lê direto do zip (unzip -p) e
// apaga. Guarda SÓ contagens por município, por ramo e por bairro: nenhuma
// linha de empresa, nenhum nome, telefone ou e-mail (a base traz dados
// pessoais de MEI). Precisa de curl e unzip; uns 2,5 GB livres no disco.
//
// Saída em <dados>/radar/cnpj/:
//   brasil.json  município IBGE → total ativo e ativos por ramo (para comparar cidades)
//   <UF>.json    por município: ramos [ativos, abertos 12m, baixados 12m] e bairros
//   meta.json    mês da base, data de referência, municípios sem par no IBGE
//   serie/<UF>.json  5 anos reconstruídos pelas datas de abertura e de baixa: por município e
//                ramo, estoque em 6 datas e aberturas e baixas de cada um dos 5 anos entre elas
//   historico/AAAA-MM.json  cópia do brasil.json de cada mês, para ver a tendência
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, renameSync, rmSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { criarContador } from '../src/radar-serie.mjs';
import { RAMOS, RAMO_DO_CNAE, normalizarNome } from '../src/radar-ramos.mjs';

const arg = (k, padrao) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : padrao; };
const DADOS = arg('dados', process.env.DADOS || './dados');
const TOKEN = process.env.CNPJ_TOKEN || 'gn672Ad4CF8N6TK';
const WEBDAV = 'https://arquivos.receitafederal.gov.br/public.php/webdav/Dados/Cadastros/CNPJ/';
const ARQ = (mes, f) => `https://arquivos.receitafederal.gov.br/public.php/dav/files/${TOKEN}/Dados/Cadastros/CNPJ/${mes}/${f}`;
const SAIDA = join(DADOS, 'radar', 'cnpj');
const TMP = join(DADOS, 'radar', 'tmp');
const log = (...m) => console.log(new Date().toISOString().slice(11, 19), ...m);
const IDX = Object.fromEntries(RAMOS.map((r, i) => [r.id, i]));
const NR = RAMOS.length;

function curl(args) { return execFileSync('curl', ['-s', '-S', '--fail', '-u', `${TOKEN}:`, '-A', 'observatorio-de-feed', ...args], { maxBuffer: 64 << 20 }); }

function mesMaisNovo() {
  const x = curl(['-X', 'PROPFIND', '-H', 'Depth: 1', WEBDAV]).toString();
  const meses = [...new Set([...x.matchAll(/CNPJ\/(\d{4}-\d{2})\//g)].map((m) => m[1]))].sort();
  if (!meses.length) throw new Error('não achei as pastas mensais (o token do compartilhamento mudou?)');
  return meses.at(-1);
}

function baixar(mes, f) {
  mkdirSync(TMP, { recursive: true });
  const destino = join(TMP, f);
  for (let tentativa = 1; tentativa <= 5; tentativa++) {
    try { curl(['-L', '-C', '-', '--retry', '3', '-o', destino, ARQ(mes, f)]); return destino; } catch (e) {
      log(`  ${f}: tentativa ${tentativa} falhou (${String(e.message).split('\n')[0]})`);
    }
  }
  throw new Error(`não baixou ${f}`);
}

// Lê um zip de texto latin1 linha a linha, sem descompactar no disco.
function linhasDoZip(arquivo, aoLer) {
  return new Promise((ok, falha) => {
    const p = spawn('unzip', ['-p', arquivo]);
    p.stdout.setEncoding('latin1');
    let resto = '';
    p.stdout.on('data', (pedaco) => {
      const partes = (resto + pedaco).split('\n');
      resto = partes.pop();
      for (const l of partes) aoLer(l);
    });
    p.on('close', (c) => { if (resto) aoLer(resto); c === 0 ? ok() : falha(new Error(`unzip saiu com ${c}`)); });
    p.on('error', falha);
  });
}
const campos = (l) => { l = l.replace(/\r$/, ''); return l.length > 2 && l[0] === '"' ? l.slice(1, -1).split('";"') : l.split(';'); };

async function main() {
  const mes = arg('mes') || mesMaisNovo();
  const ref = mes.replace('-', '') + '01';
  const janela = String(+ref.slice(0, 4) - 1) + ref.slice(4); // últimos 12 meses
  log(`base ${mes}; janela de 12 meses desde ${janela}; saída em ${SAIDA}`);

  // tabelas pequenas
  const nomeRfb = new Map();
  await linhasDoZip(baixar(mes, 'Municipios.zip'), (l) => { const [c, n] = campos(l); if (c) nomeRfb.set(c, n); });

  const ibge = JSON.parse(execFileSync('curl', ['-s', '--fail', 'https://servicodados.ibge.gov.br/api/v1/localidades/municipios?view=nivelado'], { maxBuffer: 64 << 20 }).toString());
  const porUfNome = new Map(ibge.map((m) => [`${m['UF-sigla']}|${normalizarNome(m['municipio-nome'])}`, { id: String(m['municipio-id']), nome: m['municipio-nome'], uf: m['UF-sigla'] }]));
  log(`${nomeRfb.size} municípios na Receita, ${ibge.length} no IBGE`);

  // contagens: chave "UF|códigoRFB"
  const mun = new Map();
  const serie = criarContador(ref, NR);
  const novo = () => ({ total: 0, serie: serie.vazio(), ramos: Array.from({ length: NR }, () => [0, 0, 0]), bairros: new Map() });
  let linhas = 0, ativos = 0, ruins = 0;

  for (let k = 0; k <= 9; k++) {
    const f = `Estabelecimentos${k}.zip`;
    const t0 = Date.now();
    const arq = baixar(mes, f);
    log(`${f}: baixado (${(statSync(arq).size / 2 ** 20).toFixed(0)} MB) em ${((Date.now() - t0) / 1000).toFixed(0)} s; lendo…`);
    await linhasDoZip(arq, (l) => {
      const c = campos(l);
      if (c.length < 21) { if (l.trim()) ruins++; return; }
      linhas++;
      const uf = c[19], cod = c[20];
      if (!uf || uf === 'EX' || !cod) return;
      const chave = `${uf}|${cod}`;
      let m = mun.get(chave);
      if (!m) mun.set(chave, (m = novo()));
      const situacao = c[5], ramo = RAMO_DO_CNAE[c[11]], i = ramo != null ? IDX[ramo] : -1;
      serie.contar(m.serie, i, situacao, c[10], c[6]);
      if (situacao === '02') {
        ativos++;
        m.total++;
        const bairro = normalizarNome(c[17]) || '(SEM BAIRRO)';
        let b = m.bairros.get(bairro);
        if (!b) m.bairros.set(bairro, (b = new Int32Array(NR + 1)));
        b[0]++;
        if (i >= 0) { m.ramos[i][0]++; b[i + 1]++; }
      }
      if (i >= 0) {
        if (c[10] >= janela && c[10] < '99999999') m.ramos[i][1]++;
        if (situacao === '08' && c[6] >= janela) m.ramos[i][2]++;
      }
    });
    rmSync(arq, { force: true });
    log(`${f}: ok. ${linhas.toLocaleString('pt-BR')} linhas lidas, ${ativos.toLocaleString('pt-BR')} ativas, ${mun.size} municípios`);
  }

  // liga ao código do IBGE
  const semPar = [];
  const porUf = {}, series = {}, brasil = {};
  for (const [chave, m] of mun) {
    const [uf, cod] = chave.split('|');
    const nome = nomeRfb.get(cod) || '';
    const renomeado = RENOMEADOS[`${uf}|${normalizarNome(nome)}`];
    const achado = porUfNome.get(`${uf}|${normalizarNome(nome)}`) || (renomeado && porUfNome.get(`${uf}|${renomeado}`)) || parecido(porUfNome, uf, nome);
    if (!achado) { semPar.push(`${uf} ${nome} (${cod})`); continue; }
    const bairros = [...m.bairros].filter(([, b]) => b[0] >= 3).sort((a, b) => b[1][0] - a[1][0]).map(([n, b]) => [n, ...b]);
    (porUf[uf] ??= {})[achado.id] = { nome: achado.nome, total: m.total, ramos: Object.fromEntries(RAMOS.map((r, i) => [r.id, m.ramos[i]])), bairros };
    (series[uf] ??= {})[achado.id] = serie.enxuto(m.serie);
    brasil[achado.id] = [m.total, ...m.ramos.map((x) => x[0])];
  }

  mkdirSync(SAIDA, { recursive: true });
  const gravar = (f, obj) => { const d = join(SAIDA, f); writeFileSync(d + '.tmp', JSON.stringify(obj)); renameSync(d + '.tmp', d); };
  for (const [uf, obj] of Object.entries(porUf)) gravar(`${uf}.json`, { mes, municipios: obj });
  mkdirSync(join(SAIDA, 'serie'), { recursive: true });
  for (const [uf, obj] of Object.entries(series)) gravar(join('serie', `${uf}.json`), { mes, datas: serie.datas, ramos: RAMOS.map((r) => r.id), municipios: obj });
  gravar('brasil.json', { mes, ramos: RAMOS.map((r) => r.id), municipios: brasil });
  mkdirSync(join(SAIDA, 'historico'), { recursive: true });
  gravar(join('historico', `${mes}.json`), { mes, ramos: RAMOS.map((r) => r.id), municipios: brasil });
  gravar('meta.json', { mes, referencia: ref, janela12m: janela, geradoEm: new Date().toISOString(), linhas, ativos, ruins, municipios: Object.keys(brasil).length, semPar });
  rmSync(TMP, { recursive: true, force: true });
  log(`pronto: ${Object.keys(brasil).length} municípios ligados ao IBGE, ${semPar.length} sem par${semPar.length ? ': ' + semPar.slice(0, 15).join(', ') : ''}`);
}

// Municípios que mudaram de nome e a Receita ainda usa o antigo (conferido em 09/12/2026).
const RENOMEADOS = { 'TO|SAO VALERIO DA NATIVIDADE': 'SAO VALERIO', 'TO|FORTALEZA DO TABOCAO': 'TABOCAO', 'RN|BOA SAUDE': 'JANUARIO CICCO', 'MA|GOVERNADOR EDISON LOBAO': 'RIBEIRAOZINHO DO MARANHAO' };

// Nomes que mudaram de grafia (Moji/Mogi, Embu/Embu das Artes…): o mais parecido da mesma UF.
function parecido(porUfNome, uf, nome) {
  const alvo = normalizarNome(nome).replace(/ /g, '');
  let melhor = null, dMelhor = 3;
  for (const [k, v] of porUfNome) {
    if (!k.startsWith(uf + '|')) continue;
    const n = k.slice(uf.length + 1).replace(/ /g, '');
    if (n.startsWith(alvo) || alvo.startsWith(n)) { if (Math.abs(n.length - alvo.length) <= 9) return v; }
    const d = distancia(alvo, n, dMelhor);
    if (d < dMelhor) { dMelhor = d; melhor = v; }
  }
  return melhor;
}
function distancia(a, b, teto) {
  if (Math.abs(a.length - b.length) >= teto) return teto;
  let ant = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(ant[j] + 1, cur[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    ant = cur;
  }
  return ant[b.length];
}

main().catch((e) => { console.error('falhou:', e.message); process.exit(1); });
