// RADAR DE OPORTUNIDADES — o lado do nó.
//
// Cruza quatro fontes por município e por ramo de negócio:
//   o que tem       → base aberta do CNPJ (Receita), já agregada por bin/cnpj-agregar.mjs
//   quanta gente    → população estimada do IBGE (tabela 6579)
//   onde fica       → contorno do IBGE e pontos do OpenStreetMap (Overpass)
//   o que procuram  → doações de interesse local feitas pelo Espelho, só em contagem,
//                     e só mostradas quando 5 ou mais pessoas doaram na cidade
// Tudo que vem de fora fica em cache no disco; o nó nunca guarda dado de empresa
// linha a linha, só contagens.
import { lerEstado } from './ler-estado.mjs';
import { readFileSync, writeFileSync, renameSync, mkdirSync, statSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { RAMOS, RAMO, ramosDoTexto, ramosDaPlaca, textoDeLetreiro } from '../src/radar-ramos.mjs';
import { montarQuadro, situacao, mediana } from '../src/radar-modelo.mjs';
import { lerSerie } from '../src/radar-serie.mjs';
import { lerMvt, paraLonLat, ladrilhoDe, caixaDaDeteccao } from '../src/mvt.mjs';

// Recorta as placas de uma foto e lê o texto de cada uma (servidor/ler-placas.py:
// Pillow + Tesseract em português). Devolve um texto por caixa.
const SCRIPT_PLACAS = fileURLToPath(new URL('./ler-placas.py', import.meta.url));
// Python com o RapidOCR (pasta à parte, ver LEIA-ME); sem ela, o do sistema, que usa o Tesseract.
const PY_OCR = existsSync('/opt/observatorio-ocr/bin/python') ? '/opt/observatorio-ocr/bin/python' : 'python3';
export function lerPlacasDaFoto(imagem, caixas) {
  return new Promise((ok) => {
    const p = execFile('nice', ['-n', '10', PY_OCR, SCRIPT_PLACAS, JSON.stringify(caixas)], { timeout: 180e3, maxBuffer: 4 << 20, env: { ...process.env, HOME: '/tmp', OMP_NUM_THREADS: '1' } }, (e, saida) => {
      if (e) return ok([]);
      try { ok(JSON.parse(String(saida))); } catch { ok([]); }
    });
    p.stdin.on('error', () => {});
    p.stdin.end(imagem);
  });
}
// Placa de imóvel ou ponto comercial disponível.
export const ALUGA = /\b(aluga-?se|aluga|alugo|vende-?se|vendo|passo o ponto|passa-?se o ponto|dispon[ií]vel para loca[cç][aã]o)\b/i;

export const MINIMO_DOADORES = 5;

// Cada empresa escreve o bairro de um jeito: SET MARISTA, ST MARISTA, SETOR MARISTA.
// Expande as abreviações comuns e soma os que ficam iguais.
const ABREVIACOES = [[/^(SET|ST|STR)\b\.?/, 'SETOR'], [/^(JD|JDM|JARD)\b\.?/, 'JARDIM'], [/^(VL)\b\.?/, 'VILA'], [/^(PQ|PRQ)\b\.?/, 'PARQUE'], [/^(RES|RESID)\b\.?/, 'RESIDENCIAL'], [/^(CJ|CONJ)\b\.?/, 'CONJUNTO'], [/^(LOT|LOTEAM)\b\.?/, 'LOTEAMENTO'], [/^(CH)\b\.?/, 'CHACARA'], [/^(NUC)\b\.?/, 'NUCLEO'], [/^(BRO|B)\b\.?\s/, 'BAIRRO '], [/^(CENTRO|CENTRAL)$/, 'CENTRO']];
export function juntarBairros(linhas) {
  const m = new Map();
  for (const l of linhas) {
    let nome = l[0];
    for (const [re, por] of ABREVIACOES) nome = nome.replace(re, por);
    nome = nome.replace(/\s+/g, ' ').trim();
    const j = m.get(nome);
    if (j) for (let i = 1; i < l.length; i++) j[i] += l[i]; else m.set(nome, [nome, ...l.slice(1)]);
  }
  return [...m.values()];
}
const DIA = 864e5;
const UF_DO_CODIGO = { 11: 'RO', 12: 'AC', 13: 'AM', 14: 'RR', 15: 'PA', 16: 'AP', 17: 'TO', 21: 'MA', 22: 'PI', 23: 'CE', 24: 'RN', 25: 'PB', 26: 'PE', 27: 'AL', 28: 'SE', 29: 'BA', 31: 'MG', 32: 'ES', 33: 'RJ', 35: 'SP', 41: 'PR', 42: 'SC', 43: 'RS', 50: 'MS', 51: 'MT', 52: 'GO', 53: 'DF' };
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];


const PONTOS = JSON.parse(readFileSync(new URL('../src/municipios-pontos.json', import.meta.url), 'utf8'));

export function criarRadar({ dir, buscar = fetch, agora = () => Date.now(), registrar = console.log, ocr = lerPlacasDaFoto }) {
  const raiz = join(dir, 'radar'), cache = join(raiz, 'cache');
  mkdirSync(cache, { recursive: true });

  // ---------- cache em disco ----------
  const arqCache = (k) => join(cache, k.replace(/[^a-z0-9_.-]/gi, '_') + '.json');
  function lerCache(k, validadeMs) {
    try { const f = arqCache(k); if (agora() - statSync(f).mtimeMs < validadeMs) return JSON.parse(readFileSync(f, 'utf8')); } catch { /* sem cache */ }
    return null;
  }
  function gravarCache(k, v) { const f = arqCache(k); writeFileSync(f + '.tmp', JSON.stringify(v)); renameSync(f + '.tmp', f); return v; }
  async function json(url, opcoes = {}, tempo = 60e3) {
    const r = await buscar(url, { ...opcoes, signal: AbortSignal.timeout(tempo), headers: { 'user-agent': 'observatorio-de-feed (auditoria cidada; AGPL)', ...(opcoes.headers || {}) } });
    if (!r.ok) throw new Error(`${new URL(url).host} respondeu ${r.status}`);
    return r.json();
  }
  const emAndamento = new Map();
  // Site aberto: trabalho pesado (montar mapa, ler placas, buscar fotos) tem cota por
  // visitante e teto geral, para ninguém encher a fila nem gastar a chave do Mapillary.
  const COTA_PESADA = 15, JANELA_COTA = 10 * 60e3;
  const usoPesado = new Map(); // ip → instantes
  function cotaPesada(ip) {
    if (!ip) return true;
    const t = agora();
    const lista = (usoPesado.get(ip) || []).filter((x) => t - x < JANELA_COTA);
    if (lista.length >= COTA_PESADA) { usoPesado.set(ip, lista); return false; }
    lista.push(t); usoPesado.set(ip, lista);
    if (usoPesado.size > 5000) for (const [k, v] of usoPesado) if (!v.some((x) => t - x < JANELA_COTA)) usoPesado.delete(k);
    return true;
  }
  const MUITO = (o) => ({ status: 429, corpo: { erro: `muitos pedidos ${o}; espere alguns minutos` } });
  async function cacheado(k, validadeMs, gerar) {
    const c = lerCache(k, validadeMs);
    if (c) return c;
    if (!emAndamento.has(k)) emAndamento.set(k, gerar().then((v) => gravarCache(k, v)).finally(() => emAndamento.delete(k)));
    return emAndamento.get(k);
  }

  // ---------- base do CNPJ ----------
  const memo = new Map();
  function lerBase(f) {
    const caminho = join(raiz, 'cnpj', f);
    let mt;
    try { mt = statSync(caminho).mtimeMs; } catch { return null; }
    const m = memo.get(f);
    if (m && m.mt === mt) return m.v;
    const v = JSON.parse(readFileSync(caminho, 'utf8'));
    if (f !== 'brasil.json' && f !== 'meta.json') for (const [k] of memo) if (k !== f && k !== 'brasil.json' && k !== 'meta.json') memo.delete(k); // só uma UF na memória
    memo.set(f, { mt, v });
    return v;
  }

  // Histórico: quantos estabelecimentos ativos a cidade tinha em cada mês já agregado.
  // Os arquivos mensais (uns 400 kB cada) são lidos uma vez e guardados enxutos por ramo.
  const memoHist = new Map();
  function historico(id, ramoId) {
    let meses;
    try { meses = readdirSync(join(raiz, 'cnpj', 'historico')).filter((f) => /^\d{4}-\d{2}\.json$/.test(f)).sort(); } catch { return []; }
    const out = [];
    for (const f of meses.slice(-24)) {
      let h = memoHist.get(f);
      if (!h) {
        try { h = JSON.parse(readFileSync(join(raiz, 'cnpj', 'historico', f), 'utf8')); } catch { continue; }
        memoHist.set(f, h);
      }
      const i = h.ramos.indexOf(ramoId) + 1, l = h.municipios[id];
      if (i > 0 && l) out.push({ mes: h.mes, ativos: l[i], total: l[0] });
    }
    return out;
  }

  // ---------- IBGE ----------
  const municipiosDaUf = (uf) => cacheado(`ibge-municipios-${uf}`, 30 * DIA, async () =>
    (await json(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios`)).map((m) => ({ id: String(m.id), nome: m.nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')));
  const populacoes = () => cacheado('ibge-populacao', 30 * DIA, async () => {
    const r = await json('https://servicodados.ibge.gov.br/api/v3/agregados/6579/periodos/-1/variaveis/9324?localidades=N6[all]', {}, 120e3);
    const out = { ano: null, municipios: {} };
    for (const s of r[0].resultados[0].series) {
      const [ano, v] = Object.entries(s.serie).at(-1);
      out.ano = ano;
      const n = parseInt(v, 10);
      if (n > 0) out.municipios[s.localidade.id] = n;
    }
    return out;
  });
  // Renda do morador: rendimento domiciliar mensal por pessoa, Censo 2022 (tabela
  // 10295). O PIB por habitante enganava onde há sede de empresa ou indústria.
  const rendas = () => cacheado('ibge-renda', 180 * DIA, async () => {
    const r = await json('https://servicodados.ibge.gov.br/api/v3/agregados/10295/periodos/-1/variaveis/13431?localidades=N6[all]', {}, 120e3);
    const out = { ano: null, municipios: {} };
    for (const s of r[0].resultados[0].series) {
      const [ano, v] = Object.entries(s.serie).at(-1);
      out.ano = ano;
      const n = parseFloat(v);
      if (n > 0) out.municipios[s.localidade.id] = n;
    }
    return out;
  });
  // Contorno de todos os municípios de um estado (qualidade mínima: o mapa do estado é pequeno).
  const malhaBr = () => cacheado('ibge-malha4-br', 180 * DIA, async () => {
    const g = await json('https://servicodados.ibge.gov.br/api/v4/malhas/paises/BR?intrarregiao=UF&formato=application/vnd.geo%2Bjson&qualidade=minima');
    return { ufs: (g.features || []).map((f) => ({ id: UF_DO_CODIGO[String(f.properties?.codarea || '')], tipo: f.geometry?.type, coords: f.geometry?.coordinates })).filter((m) => m.id && m.coords) };
  });
  const malhaUf = (codUf) => cacheado(`ibge-malha4-uf-${codUf}`, 180 * DIA, async () => {
    const g = await json(`https://servicodados.ibge.gov.br/api/v4/malhas/estados/${codUf}?intrarregiao=municipio&formato=application/vnd.geo%2Bjson&qualidade=minima`);
    return { municipios: (g.features || []).map((f) => ({ id: String(f.properties?.codarea || ''), tipo: f.geometry?.type, coords: f.geometry?.coordinates })).filter((m) => /^\d{7}$/.test(m.id) && m.coords) };
  });
  const malha = (id) => cacheado(`ibge-malha4-${id}`, 180 * DIA, () => json(`https://servicodados.ibge.gov.br/api/v4/malhas/municipios/${id}?formato=application/vnd.geo%2Bjson&qualidade=intermediaria`));

  // ---------- o esperado para o porte e a renda, e as cidades parecidas ----------
  // src/radar-modelo.mjs diz quanto do ramo cidades daquele tamanho e daquela renda
  // costumam ter. A cidade é comparada pela razão entre o que tem e o esperado, com as
  // de metade ao dobro da população (no Brasil todo, ou só no estado).
  const memoQuadro = new Map();
  function quadro(brasil, pop, tabRenda, iRamo) {
    const chave = `${brasil.mes}|${pop.ano}|${tabRenda?.ano || ''}|${iRamo}`;
    const m = memoQuadro.get(chave);
    if (m) return m;
    if (memoQuadro.size > 60) memoQuadro.clear();
    const rendas_ = Object.values(tabRenda?.municipios || {}), rendaTipica = rendas_.length ? mediana(rendas_) : 1000;
    const lista = Object.entries(brasil.municipios).filter(([cod]) => pop.municipios[cod])
      .map(([cod, l]) => ({ cod, p: pop.municipios[cod], r: rendaDe(tabRenda, cod) ?? rendaTipica, n: l[iRamo] }));
    const q = montarQuadro(lista);
    memoQuadro.set(chave, q);
    return q;
  }
  const rendaDe = (renda, cod) => renda?.municipios[cod] ?? null;

  // Cinco anos do ramo na cidade e no Brasil, reconstruídos da base (src/radar-serie.mjs).
  let brasilSerie = null;
  function serieDoBrasil(mes) {
    if (brasilSerie?.mes === mes) return brasilSerie;
    let soma = null;
    for (const uf of Object.values(UF_DO_CODIGO)) {
      const b = lerSerieUf(uf);
      if (!b || b.mes !== mes) continue;
      for (const m of Object.values(b.municipios)) { soma ??= m.ramos.map((l) => l.map(() => 0)); m.ramos.forEach((l, i) => l.forEach((v, k) => { soma[i][k] += v; })); }
    }
    if (soma) brasilSerie = { mes, ramos: soma };
    return brasilSerie;
  }
  const lerSerieUf = (uf) => { try { return JSON.parse(readFileSync(join(raiz, 'cnpj', 'serie', `${uf}.json`), 'utf8')); } catch { return null; } };
  const memoSerie = new Map();
  function serieUf(uf, mes) {
    const m = memoSerie.get(uf);
    if (m && m.mes === mes) return m;
    const b = lerSerieUf(uf);
    if (!b || b.mes !== mes) return null; // base velha não se mistura com a nova
    if (memoSerie.size > 3) memoSerie.clear();
    memoSerie.set(uf, b);
    return b;
  }
  // Ritmo dos últimos 3 anos: crescimento e saídas por ano, na cidade e no Brasil.
  function ritmo(uf, id, ramoId, mes) {
    const b = serieUf(uf, mes), br = b && serieDoBrasil(mes);
    const i = b ? b.ramos.indexOf(ramoId) : -1;
    if (i < 0 || !b.municipios[id] || !br) return null;
    const conta = (l) => {
      const s = lerSerie(l), medio = (s.estoque[0] + s.estoque[1] + s.estoque[2] + s.estoque[3]) / 4;
      // com menos de 10 estabelecimentos, um que abre ou fecha vira 30%: sem taxa
      return { crescimento: s.estoque[3] >= 10 ? (s.estoque[0] / s.estoque[3]) ** (1 / 3) - 1 : null, saida: medio >= 10 ? (s.saidas[0] + s.saidas[1] + s.saidas[2]) / 3 / medio : null, estoque: s.estoque, inaptas12m: Math.max(0, s.saidas[0] - s.baixados[0]) };
    };
    const c = conta(b.municipios[id].ramos[i]), n = conta(br.ramos[i]);
    return { datas: b.datas, estoque: c.estoque, crescimento: c.crescimento, saida: c.saida, inaptas12m: c.inaptas12m, brasil: { crescimento: n.crescimento, saida: n.saida } };
  }

  // ---------- a cidade: oferta, população, comparação nacional, bairros ----------
  async function cidade(id, ramoId, escopo = 'estado') {
    const uf = UF_DO_CODIGO[id.slice(0, 2)];
    const ramo = RAMO[ramoId];
    if (!uf || !ramo) return { status: 400, corpo: { erro: 'município ou ramo desconhecido' } };
    const base = lerBase(`${uf}.json`), brasil = lerBase('brasil.json'), meta = lerBase('meta.json');
    if (!base || !brasil) return { status: 503, corpo: { erro: 'a base de empresas ainda está sendo montada neste nó; tente mais tarde' } };
    const m = base.municipios[id];
    const pop = await populacoes();
    const habitantes = pop.municipios[id] || null;
    if (!m) return { status: 200, corpo: { id, uf, semEmpresas: true, populacao: habitantes } };

    const [ativos, abertos, baixados] = m.ramos[ramoId];
    const tabRenda = await rendas().catch((e) => { registrar(`radar: renda do Censo indisponível (${e.message})`); return null; });
    const renda = rendaDe(tabRenda, id);
    const sit = (r) => situacao(quadro(brasil, pop, tabRenda, brasil.ramos.indexOf(r) + 1), id, escopo);
    const s = sit(ramoId) || { escopo, cidades: 0, fator: 2, percentil: null, veredito: null, porDezMil: habitantes ? (ativos / habitantes) * 1e4 : null, tipico: null, faltam: null, mediana: null, p25: null, p75: null };
    // Que outros negócios faltam nesta cidade: a mesma conta, para todos os ramos.
    const outros = RAMOS.map((x) => ({ x, v: sit(x.id) })).filter(({ v }) => v?.veredito)
      .map(({ x, v }) => ({ id: x.id, nome: x.nome, ativos: m.ramos[x.id][0], tipico: v.tipico, faltam: v.faltam, percentil: v.percentil, veredito: v.veredito, ritmo: resumoRitmo(ritmo(uf, id, x.id, meta?.mes)) }))
      .sort((a, b) => a.percentil - b.percentil);

    const t = ritmo(uf, id, ramoId, meta?.mes), inaptas = t?.inaptas12m ?? null;

    // Bairros: onde há movimento de empresas e pouca presença do ramo.
    const fatia = m.total ? ativos / m.total : 0;
    const iB = RAMOS.findIndex((r) => r.id === ramoId) + 2;
    const bairros = juntarBairros(m.bairros).map((b) => {
      const esperado = b[1] * fatia;
      return { nome: b[0], empresas: b[1], doRamo: b[iB], esperado: Math.round(esperado * 10) / 10, lacuna: Math.round((esperado - b[iB]) * 10) / 10 };
    });
    const oportunidades = bairros.filter((b) => b.empresas >= 30 && b.nome !== '(SEM BAIRRO)').sort((a, b) => b.lacuna - a.lacuna).slice(0, 12);
    const saturados = bairros.filter((b) => b.empresas >= 30 && b.nome !== '(SEM BAIRRO)').sort((a, b) => a.lacuna - b.lacuna).slice(0, 6);

    return {
      status: 200,
      corpo: {
        id, uf, nome: m.nome, ramo: { id: ramo.id, nome: ramo.nome, cnaes: ramo.cnaes },
        populacao: habitantes, anoPopulacao: pop.ano, rendaPorPessoa: renda, anoRenda: tabRenda?.ano || null,
        empresasAtivas: m.total,
        oferta: { ativos, abertos12m: abertos, baixados12m: baixados, inaptas12m: inaptas, saldo12m: abertos - baixados - (inaptas || 0), habitantesPorEstabelecimento: ativos ? Math.round(habitantes / ativos) : null, porDezMil: s.porDezMil },
        comparacao: { escopo: s.escopo, fator: s.fator, cidades: s.cidades, tipico: s.tipico, mediana: s.mediana, p25: s.p25, p75: s.p75, percentil: s.percentil, faltamParaMediana: s.faltam, veredito: s.veredito },
        ritmo: t,
        ramos: outros,
        bairros: { oportunidades, saturados, total: bairros.length },
        historico: historico(id, ramoId),
        interesse: interesseDe(id),
        fontes: { cnpj: meta?.mes || base.mes, referencia: meta?.referencia, janela12m: meta?.janela12m, populacao: pop.ano, renda: tabRenda?.ano || null },
      },
    };
  }

  // ---------- o Brasil inteiro, um algarismo por cidade ----------
  // Na ordem de src/municipios-pontos.json: 0 sem comparação, 1 pouca oferta, 2 na média,
  // 3 muita oferta, 4 pouca oferta com falta de 40% ou mais. A conta é a mesma da cidade.
  const memoBrasil = new Map();
  function brasilInteiro(ramoId) {
    const ramo = RAMO[ramoId], brasil = lerBase('brasil.json');
    if (!ramo) return Promise.resolve({ status: 400, corpo: { erro: 'ramo desconhecido' } });
    if (!brasil) return Promise.resolve({ status: 503, corpo: { erro: 'a base de empresas ainda está sendo montada neste nó; tente mais tarde' } });
    const chave = `${brasil.mes}|${ramoId}`;
    if (memoBrasil.has(chave)) return memoBrasil.get(chave);
    for (const k of memoBrasil.keys()) if (!k.startsWith(brasil.mes)) memoBrasil.delete(k);
    const conta = (async () => {
      const pop = await populacoes(), tabRenda = await rendas().catch(() => null);
      const q = quadro(brasil, pop, tabRenda, brasil.ramos.indexOf(ramoId) + 1);
      const soma = [0, 0, 0, 0, 0];
      let situacoes = '';
      for (let i = 0; i < PONTOS.length; i++) {
        const v = situacao(q, PONTOS[i][0], 'estado');
        const n = !v?.veredito ? 0 : v.veredito === 'pouca_oferta' ? (v.faltam >= 0.4 * v.tipico ? 4 : 1) : v.veredito === 'na_media' ? 2 : 3;
        soma[n]++; situacoes += n;
        if (i % 150 === 149) await new Promise((ok) => setImmediate(ok)); // não segura os outros pedidos
      }
      return { status: 200, corpo: { mes: brasil.mes, ramo: { id: ramo.id, nome: ramo.nome }, situacoes, pouca: soma[1] + soma[4], media: soma[2], muita: soma[3] } };
    })();
    memoBrasil.set(chave, conta);
    conta.catch(() => memoBrasil.delete(chave));
    return conta;
  }

  // ---------- o estado inteiro: em quais cidades mais falta o ramo ----------
  // Mesma conta da cidade, feita para todos os municípios da UF de uma vez.
  const ritmoBrasil = (uf, ramoId, mes) => { const b = serieUf(uf, mes), id = b && Object.keys(b.municipios)[0]; return id ? ritmo(uf, id, ramoId, mes)?.brasil || null : null; };
  const resumoRitmo = (x) => (x ? { crescimento: x.crescimento, saida: x.saida } : null);
  async function ranking(uf, ramoId, minimo = 0, escopo = 'estado', todas = false) {
    const ramo = RAMO[ramoId];
    if (!Object.values(UF_DO_CODIGO).includes(uf) || !ramo) return { status: 400, corpo: { erro: 'UF ou ramo desconhecido' } };
    const base = lerBase(`${uf}.json`), brasil = lerBase('brasil.json'), meta = lerBase('meta.json');
    if (!base || !brasil) return { status: 503, corpo: { erro: 'a base de empresas ainda está sendo montada neste nó; tente mais tarde' } };
    const pop = await populacoes();
    const iRamo = brasil.ramos.indexOf(ramoId) + 1;
    const tabRenda = await rendas().catch((e) => { registrar(`radar: renda do Censo indisponível (${e.message})`); return null; });
    const q = quadro(brasil, pop, tabRenda, iRamo);
    const doacoes = lerInteresse();
    const cidades = [];
    for (const [id, m] of Object.entries(base.municipios)) {
      const hab = pop.municipios[id];
      if (!hab || hab < minimo) continue;
      const [ativos, abertos, baixados] = m.ramos[ramoId];
      const renda = rendaDe(tabRenda, id);
      const v = situacao(q, id, escopo);
      if (!v?.veredito) continue;
      const t = ritmo(uf, id, ramoId, meta?.mes);
      cidades.push({
        id, nome: m.nome, populacao: hab, rendaPorPessoa: renda, ativos, porDezMil: v.porDezMil, mediana: v.mediana, tipico: v.tipico, percentil: v.percentil, escopo: v.escopo,
        faltam: v.faltam, saldo12m: abertos - baixados - (t?.inaptas12m || 0), abertos12m: abertos, baixados12m: baixados, ritmo: resumoRitmo(t), veredito: v.veredito,
        doadores: Object.keys(doacoes[id] || {}).length,
      });
    }
    const conta = (v) => cidades.filter((c) => c.veredito === v).length;
    const oportunidades = cidades.filter((c) => c.veredito === 'pouca_oferta' && c.faltam > 0).sort((a, b) => b.faltam - a.faltam || a.percentil - b.percentil).slice(0, 40);
    return {
      status: 200,
      corpo: {
        uf, ramo: { id: ramo.id, nome: ramo.nome, cnaes: ramo.cnaes }, minimo, escopo, ritmoBrasil: ritmoBrasil(uf, ramoId, meta?.mes),
        cidades: cidades.length, pouca: conta('pouca_oferta'), media: conta('na_media'), muita: conta('muita_oferta'),
        oportunidades, todas: todas ? cidades.sort((a, b) => a.percentil - b.percentil) : undefined, anoPopulacao: pop.ano, fontes: { cnpj: meta?.mes || base.mes, populacao: pop.ano, renda: tabRenda?.ano || null },
      },
    };
  }

  // ---------- o mapa: contorno + concorrentes + movimento (OpenStreetMap) ----------
  const consultaOverpass = (id, ramo) => {
    const filtro = (t) => { const [k, v] = t.split('='); return `nwr["${k}"="${v}"](area.a);`; };
    return `[out:json][timeout:150];area["IBGE:GEOCODIGO"="${id}"]->.a;(${ramo.osm.map(filtro).join('')})->.r;.r out center;`
      + '(nwr["shop"](area.a);nwr["amenity"~"^(restaurant|fast_food|cafe|bank|pharmacy|school|bar|marketplace|clinic|hospital|fuel|place_of_worship|bus_station|university|college)$"](area.a);nwr["office"](area.a);)->.g;.g out skel center;';
  };
  async function overpass(q) {
    let ultimo;
    for (const u of OVERPASS) {
      try { return await json(u, { method: 'POST', body: new URLSearchParams({ data: q }), headers: { 'content-type': 'application/x-www-form-urlencoded' } }, 170e3); } catch (e) { ultimo = e; registrar(`radar: overpass ${u} falhou (${e.message})`); }
    }
    throw ultimo;
  }
  // ---------- fotos de rua (Mapillary): placas de loja, anúncios e faixas ----------
  // O Mapillary detecta objetos nas fotos que voluntários tiram das ruas. A chave
  // (token de cliente, grátis em mapillary.com/dashboard/developers) fica em
  // radar/mapillary-token, só para o dono do nó; sem ela, o mapa sai sem esta camada.
  const arqTokenMly = join(raiz, 'mapillary-token');
  const tokenMly = () => { try { return readFileSync(arqTokenMly, 'utf8').trim() || null; } catch { return null; } };
  const MLY = 'https://graph.mapillary.com';
  const OBJ_PLACA = 'object--sign--store', OBJ_ANUNCIO = ['object--sign--advertisement', 'object--banner'];
  const mly = (caminho, token) => json(`${MLY}${caminho}`, { headers: { authorization: `OAuth ${token}` } }, 60e3);

  // Só a mancha urbana: os ladrilhos (zoom 14, uns 2,4 km) onde está o comércio do
  // OpenStreetMap, dos mais movimentados para os menos, até o teto.
  function ladrilhosUrbanos(movimento, teto = 160) {
    const conta = new Map();
    for (const [lon, lat] of movimento) { const k = ladrilhoDe(lon, lat, 14).join('/'); conta.set(k, (conta.get(k) || 0) + 1); }
    return [...conta.entries()].sort((a, b) => b[1] - a[1]).slice(0, teto).map(([k]) => k.split('/').map(Number));
  }
  async function fotosDeRua(movimento) {
    const token = tokenMly();
    if (!token) return { semChave: true };
    const ladrilhos = ladrilhosUrbanos(movimento);
    const placas = [], anuncios = [], vistos = new Set();
    let falhas = 0, anoMin = null, anoMax = null;
    const fila = [...ladrilhos];
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let t = fila.shift(); t; t = fila.shift()) {
        const [x, y] = t;
        let camadas;
        try {
          // nos ladrilhos a chave vai na URL, como a documentação do Mapillary pede; ela não entra no registro
          const r = await buscar(`https://tiles.mapillary.com/maps/vtp/mly_map_feature_point/2/14/${x}/${y}?access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(60e3), headers: { 'user-agent': 'observatorio-de-feed (auditoria cidada; AGPL)' } });
          if (!r.ok) throw new Error(`respondeu ${r.status}`);
          camadas = lerMvt(new Uint8Array(await r.arrayBuffer()));
        } catch (e) { falhas++; registrar(`radar: ladrilho do Mapillary 14/${x}/${y} falhou (${String(e.message).replace(token, '***')})`); continue; }
        const c = camadas.point;
        if (!c) continue;
        for (const f of c.feicoes) {
          const v = f.props.value;
          if (v !== OBJ_PLACA && !OBJ_ANUNCIO.includes(v)) continue;
          const id = String(f.props.id ?? f.id);
          if (vistos.has(id) || !f.pontos.length) continue;
          vistos.add(id);
          const [lon, lat] = paraLonLat(f.pontos[0], c.extent, 14, x, y);
          (v === OBJ_PLACA ? placas : anuncios).push([+lon.toFixed(5), +lat.toFixed(5)]);
          const ano = f.props.last_seen_at ? new Date(Number(f.props.last_seen_at)).getUTCFullYear() : null;
          if (ano > 2000) { anoMin = Math.min(anoMin ?? ano, ano); anoMax = Math.max(anoMax ?? ano, ano); }
        }
      }
    }));
    if (ladrilhos.length && falhas === ladrilhos.length) return { erro: 'o Mapillary não respondeu' };
    return { placas, anuncios, ladrilhos: ladrilhos.length, falhas, anoMin, anoMax };
  }
  // Fotos perto de um ponto (até 50 m), para abrir no visualizador do Mapillary.
  async function fotos(lat, lon, ip) {
    const token = tokenMly();
    if (!token) return { status: 503, corpo: { erro: 'a leitura das fotos de rua está desligada neste nó (falta a chave do Mapillary)' } };
    const k = `fotos-${lat.toFixed(4)}-${lon.toFixed(4)}`;
    if (!lerCache(k, 30 * DIA) && !emAndamento.has(k) && !cotaPesada(ip)) return MUITO('de fotos');
    const v = await cacheado(k, 30 * DIA, async () => {
      const r = await mly(`/images?fields=id,captured_at,is_pano&lat=${lat.toFixed(6)}&lng=${lon.toFixed(6)}&radius=50&limit=8`, token);
      return { fotos: (r.data || []).map((f) => ({ id: String(f.id), em: f.captured_at ? new Date(f.captured_at).toISOString().slice(0, 10) : null, pano: !!f.is_pano })).sort((a, b) => String(b.em).localeCompare(String(a.em))) };
    });
    return { status: 200, corpo: v };
  }

  // ---------- o que dizem as placas perto de um lugar ----------
  // As placas de loja e de anúncio que o Mapillary detectou a até ~200 m: para cada
  // uma, a foto onde ela aparece; cada placa da foto é recortada e lida. Conta, por
  // tipo de negócio, em quantas fotos ele aparece e quantas têm "aluga-se".
  // O texto lido não é guardado: só as contagens (uma foto pode mostrar placa de
  // carro, telefone ou nome de pessoa).
  let filaOcr = Promise.resolve(); // uma leitura por vez: o servidor é pequeno
  let naFilaOcr = 0;
  const falhasPlacas = new Map();
  const RAIO_PLACAS = 0.0018; // graus, uns 200 m
  function placas(lat, lon, ip) {
    const token = tokenMly();
    if (!token) return { status: 503, corpo: { erro: 'a leitura das fotos de rua está desligada neste nó (falta a chave do Mapillary)' } };
    const k = `placas5-${lat.toFixed(4)}-${lon.toFixed(4)}`; // placas5: RapidOCR, letreiro, fotos espalhadas
    const pronto = lerCache(k, 90 * DIA);
    if (pronto) return { status: 200, corpo: pronto };
    if (!emAndamento.has(k)) {
      if (naFilaOcr >= 8) return { status: 503, corpo: { erro: 'a leitura de placas está com fila cheia; tente em alguns minutos' } };
      if (!cotaPesada(ip)) return MUITO('de leitura de placas');
      naFilaOcr++;
      const trabalho = filaOcr.then(async () => {
        const b = [lon - RAIO_PLACAS, lat - RAIO_PLACAS, lon + RAIO_PLACAS, lat + RAIO_PLACAS].map((v) => v.toFixed(6)).join(',');
        const r = await mly(`/map_features?fields=id,object_value,geometry,images&object_values=${[OBJ_PLACA, ...OBJ_ANUNCIO].join(',')}&bbox=${b}&limit=500`, token);
        const perto = (r.data || []).filter((f) => f.geometry?.type === 'Point' && f.images?.data?.length)
          .map((f) => ({ f, d: Math.hypot(f.geometry.coordinates[0] - lon, f.geometry.coordinates[1] - lat) }))
          .sort((a, c) => a.d - c.d);
        // até 12 fotos, uma por placa, espalhadas: placa a menos de ~25 m de outra já
        // escolhida fica para uma segunda volta (uma loja com muitas placas não toma
        // todas as fotos); a segunda volta só completa se sobrar vaga
        const imagens = [], usados = [], adiadas = [];
        const pegar = (f) => { const img = String(f.images.data[0].id); if (!imagens.includes(img)) { imagens.push(img); usados.push(f.geometry.coordinates); } };
        for (const { f } of perto) {
          if (imagens.length >= 12) break;
          const [x, y] = f.geometry.coordinates;
          if (usados.some(([ux, uy]) => Math.hypot(ux - x, uy - y) < 0.00023)) adiadas.push(f);
          else pegar(f);
        }
        for (const f of adiadas) { if (imagens.length >= 12) break; pegar(f); }
        const porRamo = {}, exemplos = [];
        let lidas = 0, placasLidas = 0, aluga = 0, anoMin = null, anoMax = null;
        for (const img of imagens) {
          let textos, info;
          try {
            info = await mly(`/${img}?fields=thumb_original_url,thumb_2048_url,captured_at,detections.value,detections.geometry`, token);
            const caixas = (info.detections?.data || []).filter((d) => d.value === OBJ_PLACA || OBJ_ANUNCIO.includes(d.value)).map((d) => caixaDaDeteccao(d.geometry)).filter(Boolean);
            const url = info.thumb_original_url || info.thumb_2048_url; // a original lê bem mais letra
            if (!caixas.length || !url) continue;
            const resp = await buscar(url, { signal: AbortSignal.timeout(60e3) });
            if (!resp.ok) continue;
            textos = await ocr(Buffer.from(await resp.arrayBuffer()), caixas.slice(0, 12));
          } catch (e) { registrar(`radar: foto ${img} não foi lida (${e.message})`); continue; }
          lidas++;
          placasLidas += textos.filter((t) => /[A-Za-zÀ-ú]{3}/.test(t || '')).length;
          const texto = textos.join('\n');
          const ramos = ramosDaPlaca(texto), temAluga = ALUGA.test(textoDeLetreiro(texto));
          for (const id of ramos) porRamo[id] = (porRamo[id] || 0) + 1;
          if (temAluga) aluga++;
          const em = info.captured_at ? new Date(info.captured_at).toISOString().slice(0, 10) : null;
          const ano = em ? +em.slice(0, 4) : null;
          if (ano) { anoMin = Math.min(anoMin ?? ano, ano); anoMax = Math.max(anoMax ?? ano, ano); }
          if (ramos.length || temAluga) exemplos.push({ id: img, em, ramos, aluga: temAluga });
        }
        return gravarCache(k, { lat, lon, placasPerto: perto.length, fotos: imagens.length, lidas, placasLidas, porRamo, aluga, exemplos, anoMin, anoMax, geradoEm: new Date(agora()).toISOString() });
      });
      filaOcr = trabalho.catch(() => {});
      emAndamento.set(k, trabalho.catch((e) => { registrar(`radar: placas ${k} falharam: ${e.message}`); falhasPlacas.set(k, { em: agora(), erro: e.message }); }).finally(() => { naFilaOcr--; emAndamento.delete(k); }));
    }
    const f = falhasPlacas.get(k);
    if (f && agora() - f.em < 60e3 && !emAndamento.has(k)) return { status: 502, corpo: { erro: `as fotos não puderam ser lidas (${f.erro}). Tente de novo em um minuto.` } };
    return { status: 202, corpo: { processando: true, aviso: 'Lendo as placas nas fotos; leva até 2 minutos.' } };
  }

  // Base local do OpenStreetMap, por município (montada por bin/osm-local.mjs).
  const osmLocal = (id) => { try { return JSON.parse(readFileSync(join(raiz, 'osm', `${id}.json`), 'utf8')); } catch { return null; } };
  const centro = (e) => (e.lat != null ? [e.lon, e.lat] : e.center ? [e.center.lon, e.center.lat] : null);
  // ---------- endereço de um lugar (rua e bairro), pelo Nominatim do OpenStreetMap ----------
  // A política do Nominatim pede no máximo 1 consulta por segundo e identificação: fila
  // única com intervalo, cache de 1 ano, e cota por visitante.
  let filaEnd = Promise.resolve();
  const usoEnd = new Map();
  async function endereco(lat, lon, ip) {
    const k = `end-${lat.toFixed(4)}-${lon.toFixed(4)}`;
    const pronto = lerCache(k, 365 * DIA);
    if (pronto) return { status: 200, corpo: pronto };
    const t = agora(), uso = (usoEnd.get(ip) || []).filter((x) => t - x < JANELA_COTA);
    if (ip && uso.length >= 60) return MUITO('de endereço');
    uso.push(t); usoEnd.set(ip, uso);
    if (usoEnd.size > 5000) for (const [k, l] of usoEnd) if (!l.some((x) => t - x < JANELA_COTA)) usoEnd.delete(k);
    const vez = filaEnd.then(async () => {
      const r = await json(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=pt-BR&lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}`, { headers: { 'user-agent': 'observatorio-de-feed/0.5 (auditoria cidada; AGPL)' } }, 20e3);
      const a = r.address || {};
      return gravarCache(k, {
        rua: a.road || a.pedestrian || a.residential || null,
        bairro: a.suburb || a.neighbourhood || a.quarter || a.city_district || a.village || a.hamlet || null,
        cidade: a.city || a.town || a.municipality || a.village || null,
      });
    });
    filaEnd = vez.catch(() => {}).then(() => new Promise((ok) => setTimeout(ok, 1100)));
    return { status: 200, corpo: await vez };
  }
  let mapasRodando = 0;
  function mapa(id, ramoId, ip) {
    const ramo = RAMO[ramoId];
    if (!UF_DO_CODIGO[id.slice(0, 2)] || !ramo) return { status: 400, corpo: { erro: 'município ou ramo desconhecido' } };
    const k = `mapa3-${id}-${ramoId}`; // mapa3: fotos de rua pelos ladrilhos do Mapillary
    const pronto = lerCache(k, 30 * DIA);
    if (pronto) return { status: 200, corpo: pronto };
    if (!emAndamento.has(k)) {
      if (mapasRodando >= 4) return { status: 503, corpo: { erro: 'muitos mapas sendo montados agora; tente em um minuto' } };
      if (!cotaPesada(ip)) return MUITO('de mapa');
      mapasRodando++;
      emAndamento.set(k, (async () => {
        const local = osmLocal(id);
        const [geo, osm] = await Promise.all([malha(id), local ? null : overpass(consultaOverpass(id, ramo))]);
        const vistos = new Set(), concorrentes = [], movimento = [];
        if (local) {
          // base local (bin/osm-local.mjs): segundos, sem depender do Overpass
          const meus = new Set(ramo.osm);
          for (const [lon, lat, tags, nome] of local.pois) if (String(tags).split('|').some((t) => meus.has(t))) concorrentes.push([lon, lat, nome]);
          movimento.push(...local.mov);
        } else {
          for (const e of osm.elements || []) {
            const c = centro(e);
            if (!c) continue;
            const chave = `${e.type}${e.id}`;
            if (e.tags) { if (!vistos.has(chave)) { vistos.add(chave); concorrentes.push([+c[0].toFixed(5), +c[1].toFixed(5), String(e.tags.name || '').slice(0, 60)]); } } else if (!vistos.has(chave)) movimento.push([+c[0].toFixed(4), +c[1].toFixed(4)]);
          }
        }
        const ruas = await fotosDeRua(movimento).catch((e) => ({ erro: e.message }));
        return gravarCache(k, { id, ramo: ramoId, contorno: geo, concorrentes, movimento, ruas, lugares: local?.lugares || [], osmEm: local ? local.base : osm.osm3s?.timestamp_osm_base || null, geradoEm: new Date(agora()).toISOString() });
      })().catch((e) => { registrar(`radar: mapa ${k} falhou: ${e.message}`); falhas.set(k, { em: agora(), erro: e.message }); }).finally(() => { mapasRodando--; emAndamento.delete(k); }));
    }
    const f = falhas.get(k);
    if (f && agora() - f.em < 60e3 && !emAndamento.has(k)) return { status: 502, corpo: { erro: `o OpenStreetMap não respondeu (${f.erro}). Tente de novo em um minuto.` } };
    return { status: 202, corpo: { processando: true, aviso: 'Montando o mapa; leva alguns segundos (numa cidade grande, até 1 minuto).' } };
  }
  const falhas = new Map();

  // ---------- interesse local doado pelo Espelho ----------
  const arqInteresse = join(raiz, 'interesse.json');
  const segredoArq = join(raiz, 'segredo-doador');
  if (!existsSync(segredoArq)) writeFileSync(segredoArq, randomBytes(32).toString('hex'), { mode: 0o600 });
  const segredo = readFileSync(segredoArq, 'utf8').trim();
  const lerInteresse = () => lerEstado(arqInteresse, {});

  function doar(usuario, corpo) {
    const id = String(corpo?.municipio || '');
    if (!/^\d{7}$/.test(id) || !UF_DO_CODIGO[id.slice(0, 2)]) return { status: 400, corpo: { erro: 'município inválido' } };
    if (!/^\d{4}-\d{2}$/.test(String(corpo.mes || ''))) return { status: 400, corpo: { erro: 'mês inválido' } };
    const ramos = {};
    for (const [r, v] of Object.entries(corpo.ramos || {})) {
      if (!RAMO[r] || typeof v !== 'object') return { status: 400, corpo: { erro: `ramo desconhecido: ${r}` } };
      const n = (x) => (Number.isInteger(x) && x >= 0 && x <= 100000 ? x : 0);
      ramos[r] = { pesquisas: n(v.pesquisas), visitas: n(v.visitas), anuncios: n(v.anuncios) };
    }
    const extras = Object.keys(corpo).filter((k) => !['municipio', 'mes', 'ramos', 'dias'].includes(k));
    if (extras.length) return { status: 400, corpo: { erro: `campo não aceito: ${extras.join(', ')}` } };
    // Quem doou vira um código: o nó sabe que a conta doou, mas o arquivo não diz qual.
    const doador = createHash('sha256').update(`${segredo}|${usuario}`).digest('hex').slice(0, 24);
    const tudo = lerInteresse();
    for (const cidadeId of Object.keys(tudo)) delete tudo[cidadeId][doador]; // uma cidade por pessoa: a última vale
    (tudo[id] ??= {})[doador] = { mes: corpo.mes, dias: Math.min(3650, Math.max(1, parseInt(corpo.dias, 10) || 30)), ramos, em: new Date(agora()).toISOString().slice(0, 10) };
    writeFileSync(arqInteresse + '.tmp', JSON.stringify(tudo)); renameSync(arqInteresse + '.tmp', arqInteresse);
    return { status: 201, corpo: { ok: true, doadoresNaCidade: Object.keys(tudo[id]).length, minimo: MINIMO_DOADORES } };
  }

  const doacoesPorIp = new Map();
  function interesseDe(id) {
    const doacoes = Object.values(lerInteresse()[id] || {});
    if (doacoes.length < MINIMO_DOADORES) return { doadores: doacoes.length, minimo: MINIMO_DOADORES, ramos: null };
    // Por ramo: quantas pessoas mostraram interesse e a intensidade média por mês.
    const ramos = {};
    for (const r of RAMOS) {
      let pessoas = 0, porMes = 0, anuncios = 0;
      for (const d of doacoes) {
        const v = d.ramos[r.id];
        if (!v) continue;
        const total = v.pesquisas + v.visitas;
        if (total > 0) pessoas++;
        porMes += (total / d.dias) * 30;
        anuncios += (v.anuncios / d.dias) * 30;
      }
      ramos[r.id] = { pessoas, parcela: pessoas / doacoes.length, porPessoaMes: porMes / doacoes.length, anunciosPorPessoaMes: anuncios / doacoes.length };
    }
    return { doadores: doacoes.length, minimo: MINIMO_DOADORES, ramos };
  }

  // ---------- rotas ----------
  async function rota(metodo, p, url, usuario, lerJson, ip = null) {
    try {
      if (metodo === 'GET' && p === '/v1/radar/ramos') return { status: 200, corpo: { ramos: RAMOS.map(({ id, nome, cnaes }) => ({ id, nome, cnaes })), base: lerBase('meta.json') } };
      if (metodo === 'GET' && p === '/v1/radar/municipios') {
        const uf = String(url.searchParams.get('uf') || '').toUpperCase();
        if (!Object.values(UF_DO_CODIGO).includes(uf)) return { status: 400, corpo: { erro: 'UF inválida' } };
        return { status: 200, corpo: { uf, municipios: await municipiosDaUf(uf) } };
      }
      const id = String(url.searchParams.get('municipio') || ''), ramo = String(url.searchParams.get('ramo') || '');
      const escopo = url.searchParams.get('par') === 'brasil' ? 'brasil' : 'estado';
      if (metodo === 'GET' && p === '/v1/radar/brasil') return await brasilInteiro(ramo);
      if (metodo === 'GET' && p === '/v1/radar/malha-br') return { status: 200, corpo: await malhaBr() };
      if (metodo === 'GET' && p === '/v1/radar/malha-uf') {
        const uf = String(url.searchParams.get('uf') || '').toUpperCase();
        const codUf = Object.keys(UF_DO_CODIGO).find((k) => UF_DO_CODIGO[k] === uf);
        if (!codUf) return { status: 400, corpo: { erro: 'UF inválida' } };
        return { status: 200, corpo: { uf, ...(await malhaUf(codUf)) } };
      }
      if (metodo === 'GET' && p === '/v1/radar/ranking') {
        const minimo = Math.max(0, Math.min(5e6, parseInt(url.searchParams.get('min'), 10) || 0));
        return await ranking(String(url.searchParams.get('uf') || '').toUpperCase(), ramo, minimo, escopo, url.searchParams.get('todas') === '1');
      }
      if (metodo === 'GET' && p === '/v1/radar/cidade') return /^\d{7}$/.test(id) ? await cidade(id, ramo, escopo) : { status: 400, corpo: { erro: 'município inválido' } };
      if (metodo === 'GET' && p === '/v1/radar/placas') {
        const lat = parseFloat(url.searchParams.get('lat')), lon = parseFloat(url.searchParams.get('lon'));
        if (!(lat >= -34 && lat <= 6 && lon >= -74 && lon <= -28)) return { status: 400, corpo: { erro: 'ponto fora do Brasil' } };
        return placas(lat, lon, ip);
      }
      if (metodo === 'GET' && p === '/v1/radar/endereco') {
        const lat = parseFloat(url.searchParams.get('lat')), lon = parseFloat(url.searchParams.get('lon'));
        if (!(lat >= -34 && lat <= 6 && lon >= -74 && lon <= -28)) return { status: 400, corpo: { erro: 'ponto fora do Brasil' } };
        return await endereco(lat, lon, ip);
      }
      if (metodo === 'GET' && p === '/v1/radar/fotos') {
        const lat = parseFloat(url.searchParams.get('lat')), lon = parseFloat(url.searchParams.get('lon'));
        if (!(lat >= -34 && lat <= 6 && lon >= -74 && lon <= -28)) return { status: 400, corpo: { erro: 'ponto fora do Brasil' } };
        return await fotos(lat, lon, ip);
      }
      if (metodo === 'GET' && p === '/v1/radar/mapa') return /^\d{7}$/.test(id) ? mapa(id, ramo, ip) : { status: 400, corpo: { erro: 'município inválido' } };
      if (metodo === 'GET' && p === '/v1/radar/interesse') return /^\d{7}$/.test(id) ? { status: 200, corpo: interesseDe(id) } : { status: 400, corpo: { erro: 'município inválido' } };
      if (metodo === 'POST' && p === '/v1/radar/interesse') {
        let corpo;
        try { corpo = await lerJson(); } catch { return { status: 400, corpo: { erro: 'JSON inválido' } }; }
        corpo = corpo || {};
        // Site aberto: quem doa é um código aleatório do navegador (sem conta), com limite por endereço.
        const token = corpo.doador; delete corpo.doador;
        if (!usuario) {
          if (!/^[0-9a-f]{32}$/.test(String(token || ''))) return { status: 403, corpo: { erro: 'doar interesse exige entrar com usuário' } };
          const t = agora(), l = (doacoesPorIp.get(ip) || []).filter((x) => t - x < 864e5);
          if (l.length >= 5) return { status: 429, corpo: { erro: 'muitas doações deste endereço hoje; tente amanhã' } };
          l.push(t); doacoesPorIp.set(ip, l);
          if (doacoesPorIp.size > 5000) for (const [k, v] of doacoesPorIp) if (!v.some((x) => t - x < 864e5)) doacoesPorIp.delete(k);
          return doar(`t:${token}`, corpo);
        }
        return doar(usuario, corpo);
      }
      return null;
    } catch (e) {
      registrar(`radar: ${p} falhou: ${e.message}`);
      return { status: 502, corpo: { erro: `uma fonte externa não respondeu (${e.message})` } };
    }
  }
  // As contas de cada ramo levam uns décimos de segundo; feitas antes, um ramo por vez e
  // devolvendo a vez entre eles, ninguém espera por elas nem trava os outros pedidos.
  async function aquecer() {
    const brasil = lerBase('brasil.json'), meta = lerBase('meta.json');
    if (!brasil) return 0;
    const pop = await populacoes(), tabRenda = await rendas().catch(() => null);
    for (const r of RAMOS) { quadro(brasil, pop, tabRenda, brasil.ramos.indexOf(r.id) + 1); await new Promise((ok) => setImmediate(ok)); }
    if (meta?.mes) serieDoBrasil(meta.mes);
    for (const r of RAMOS) await brasilInteiro(r.id);
    return RAMOS.length;
  }
  return { rota, cidade, ranking, mapa, placas, fotos, endereco, doar, interesseDe, aquecer };
}
