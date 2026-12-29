// GERADO por bin/montar-extensao.mjs a partir de src/. Não edite aqui.
// ESPELHO: o que dá para saber de uma pessoa juntando o que ela assistiu, o que
// pesquisou e por onde andou — a mesma ligação que as plataformas fazem, feita
// às claras, sobre os dados que a própria pessoa baixou do Google (Takeout e
// Linha do Tempo do Maps).
//
// REGRA DESTE MÓDULO: nada daqui é doado. Localização reidentifica qualquer um
// (onde dorme + onde trabalha basta). Tudo roda na página, em memória, e some
// ao fechar. Não grava no armazenamento da extensão e não gera arquivo.

// ---------- leitura dos arquivos ----------

const ehWatch = (u) => /youtube\.com\/watch\?v=|youtu\.be\//.test(u || '');
const PESQUISOU = /^(pesquisou|searched for|buscou)\s+/i;
const ASSISTIU = /^(assistiu a|assistiu|watched)\s+/i;

// "Minha atividade" (Takeout): lista de {header, title, titleUrl, subtitles, time}.
function lerAtividade(lista) {
  const eventos = [];
  for (const a of lista) {
    const t = Date.parse(a?.time);
    if (!Number.isFinite(t)) continue;
    const titulo = String(a.title || '');
    const cab = String(a.header || '');
    if (ehWatch(a.titleUrl)) {
      eventos.push({ t, tipo: 'assistido', canal: a.subtitles?.[0]?.name || null, titulo: titulo.replace(ASSISTIU, '') });
    } else if (PESQUISOU.test(titulo)) {
      const termo = titulo.replace(PESQUISOU, '');
      eventos.push({ t, tipo: /youtube/i.test(cab) ? 'pesquisa_youtube' : 'pesquisa', termo });
    }
  }
  return eventos;
}

const grau = (s) => {
  const m = /(-?\d+(?:\.\d+)?)°?,\s*(-?\d+(?:\.\d+)?)/.exec(String(s || ''));
  return m ? { lat: +m[1], lon: +m[2] } : null;
};
const chaveLugar = (id, p) => id || `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`; // ~100 m

// Linha do Tempo exportada do celular (2024+): {semanticSegments: [...]}.
function lerLinhaDoTempoNova(j) {
  const visitas = [], trajetos = [];
  for (const s of j.semanticSegments || []) {
    const ini = Date.parse(s.startTime), fim = Date.parse(s.endTime);
    if (!Number.isFinite(ini) || !Number.isFinite(fim) || fim <= ini) continue;
    if (s.visit) {
      const c = s.visit.topCandidate || {};
      const p = grau(c.placeLocation?.latLng);
      if (p) visitas.push({ ini, fim, ...p, lugar: chaveLugar(c.placeId, p), rotulo: c.semanticType || null });
    } else if (s.activity) {
      trajetos.push({ ini, fim, metros: +s.activity.distanceMeters || 0, modo: s.activity.topCandidate?.type || 'desconhecido' });
    }
  }
  return { visitas, trajetos };
}

// Data em texto ISO ou em milissegundos (o Takeout antigo usa os dois).
const instante = (iso, ms) => (iso != null ? Date.parse(iso) : ms != null ? Number(ms) : NaN);

// Takeout antigo, "Semantic Location History": {timelineObjects: [...]}.
function lerLinhaDoTempoAntiga(j) {
  const visitas = [], trajetos = [];
  for (const o of j.timelineObjects || []) {
    if (o.placeVisit) {
      const v = o.placeVisit, d = v.duration || {};
      const ini = instante(d.startTimestamp, d.startTimestampMs);
      const fim = instante(d.endTimestamp, d.endTimestampMs);
      const l = v.location || {};
      if (!Number.isFinite(ini) || !Number.isFinite(fim) || l.latitudeE7 == null) continue;
      const p = { lat: l.latitudeE7 / 1e7, lon: l.longitudeE7 / 1e7 };
      visitas.push({ ini, fim, ...p, lugar: chaveLugar(l.placeId, p), rotulo: l.semanticType || null });
    } else if (o.activitySegment) {
      const a = o.activitySegment, d = a.duration || {};
      const ini = instante(d.startTimestamp, d.startTimestampMs), fim = instante(d.endTimestamp, d.endTimestampMs);
      if (!Number.isFinite(ini) || !Number.isFinite(fim) || fim <= ini) continue;
      trajetos.push({ ini, fim, metros: +a.distance || 0, modo: a.activityType || 'desconhecido' });
    }
  }
  return { visitas, trajetos };
}

// Records.json (Histórico de localização antigo): só pontos soltos, um a cada
// poucos minutos, às vezes por anos. Vira paradas e trajetos pelo método de
// "ponto de parada": ficou 10 min ou mais num raio de 200 m, é uma parada.
// Paradas a menos de 200 m umas das outras são o mesmo lugar.
const RAIO_PARADA_KM = 0.2, PARADA_MIN_MS = 10 * 60e3, BURACO_MAX_MS = 24 * 3600e3, PRECISAO_MAX_M = 200;
const MODO_BRUTO = { IN_VEHICLE: 'IN_PASSENGER_VEHICLE', IN_ROAD_VEHICLE: 'IN_PASSENGER_VEHICLE', IN_CAR: 'IN_PASSENGER_VEHICLE', IN_BUS: 'IN_BUS', ON_FOOT: 'WALKING', WALKING: 'WALKING', RUNNING: 'WALKING', ON_BICYCLE: 'CYCLING', IN_RAIL_VEHICLE: 'IN_TRAIN' };

export function lerPontosBrutos(lista) {
  const pts = [];
  for (const l of lista || []) {
    if (l?.latitudeE7 == null || l.longitudeE7 == null) continue;
    if (l.accuracy != null && l.accuracy > PRECISAO_MAX_M) continue;
    const t = instante(l.timestamp, l.timestampMs);
    if (!Number.isFinite(t)) continue;
    let modo = null;
    const at = l.activity?.[0]?.activity;
    if (Array.isArray(at)) { const m = at.filter((x) => x.type !== 'STILL' && x.type !== 'UNKNOWN' && x.type !== 'TILTING').sort((a, b) => b.confidence - a.confidence)[0]; if (m && m.confidence >= 50) modo = MODO_BRUTO[m.type] || null; }
    pts.push({ t, lat: l.latitudeE7 / 1e7, lon: l.longitudeE7 / 1e7, modo });
  }
  pts.sort((a, b) => a.t - b.t);

  // paradas
  const paradas = [];
  let i = 0;
  while (i < pts.length) {
    let j = i + 1;
    while (j < pts.length && pts[j].t - pts[j - 1].t < BURACO_MAX_MS && distKm(pts[i], pts[j]) <= RAIO_PARADA_KM) j++;
    if (pts[j - 1].t - pts[i].t >= PARADA_MIN_MS) {
      let lat = 0, lon = 0;
      for (let k = i; k < j; k++) { lat += pts[k].lat; lon += pts[k].lon; }
      paradas.push({ ini: pts[i].t, fim: pts[j - 1].t, lat: lat / (j - i), lon: lon / (j - i), de: i, ate: j - 1 });
      i = j;
    } else i++;
  }

  // lugares: junta paradas próximas
  const lugares = [];
  const visitas = paradas.map((p) => {
    let l = lugares.find((x) => distKm(x, p) <= RAIO_PARADA_KM);
    if (!l) { l = { lat: p.lat, lon: p.lon, id: `bruto${lugares.length}` }; lugares.push(l); }
    return { ini: p.ini, fim: p.fim, lat: l.lat, lon: l.lon, lugar: l.id, rotulo: null };
  });

  // trajetos entre paradas seguidas (até 3 h de deslocamento)
  const trajetos = [];
  for (let k = 1; k < paradas.length; k++) {
    const a = paradas[k - 1], b = paradas[k];
    if (b.ini - a.fim > 3 * 3600e3 || b.ini <= a.fim) continue;
    let metros = 0;
    const modos = new Map();
    for (let q = a.ate + 1; q <= b.de; q++) {
      metros += distKm(pts[q - 1], pts[q]) * 1000;
      if (pts[q].modo) modos.set(pts[q].modo, (modos.get(pts[q].modo) || 0) + 1);
    }
    if (metros < 2 * RAIO_PARADA_KM * 1000) continue;
    const modo = [...modos].sort((x, y) => y[1] - x[1])[0]?.[0] || 'desconhecido';
    trajetos.push({ ini: a.fim, fim: b.ini, metros: Math.round(metros), modo });
  }
  return { visitas, trajetos, pontos: pts.length };
}

// Reconhece o arquivo pela ESTRUTURA, não pelo nome: o Takeout traduz os nomes.
export function lerArquivo(texto) {
  let j;
  try { j = JSON.parse(texto); } catch { return { tipo: 'ilegivel' }; }
  if (Array.isArray(j)) return { tipo: 'atividade', eventos: lerAtividade(j) };
  if (j && Array.isArray(j.semanticSegments)) return { tipo: 'localizacao', ...lerLinhaDoTempoNova(j) };
  if (j && Array.isArray(j.timelineObjects)) return { tipo: 'localizacao', ...lerLinhaDoTempoAntiga(j) };
  if (j && Array.isArray(j.locations)) return { tipo: 'localizacao', bruto: true, ...lerPontosBrutos(j.locations) }; // Records.json
  return { tipo: 'desconhecido' };
}

// ---------- contas ----------

const H = 3600e3;
function relogio(fuso) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: fuso, hour: 'numeric', hourCycle: 'h23', weekday: 'short' });
  return (t) => {
    const p = f.formatToParts(new Date(t));
    return { hora: +p.find((x) => x.type === 'hour').value, util: !/Sat|Sun/.test(p.find((x) => x.type === 'weekday').value) };
  };
}

// Horas de um intervalo que caem em certas horas do relógio, em passos de 15 min.
function horasEm(ini, fim, rel, filtro) {
  let h = 0;
  for (let t = ini; t < fim; t += H / 4) if (filtro(rel(t))) h += 0.25;
  return h;
}

function distKm(a, b) {
  const R = 6371, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

// Casa e trabalho inferidos como as plataformas inferem: onde a pessoa passa a
// noite, e onde passa o dia útil fora de casa. Não usa o rótulo do Google.
export function inferirRotina(visitas, fuso) {
  const rel = relogio(fuso);
  const noite = new Map(), dia = new Map(), total = new Map(), pos = new Map();
  for (const v of visitas) {
    if (v.fim - v.ini > 14 * 24 * H) continue; // visita de semanas é erro de captura
    const soma = (m, x) => m.set(v.lugar, (m.get(v.lugar) || 0) + x);
    soma(noite, horasEm(v.ini, v.fim, rel, ({ hora }) => hora >= 22 || hora < 6));
    soma(dia, horasEm(v.ini, v.fim, rel, ({ hora, util }) => util && hora >= 9 && hora < 17));
    soma(total, (v.fim - v.ini) / H);
    pos.set(v.lugar, { lat: v.lat, lon: v.lon });
  }
  const maior = (m, exceto) => [...m].filter(([k, x]) => k !== exceto && x > 0).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const casa = maior(noite);
  const trabalho = maior(dia, casa);

  // Raio de giração: quão longe da média a pessoa costuma estar, pesado pelo tempo.
  let peso = 0, lat = 0, lon = 0;
  for (const [k, h] of total) { const p = pos.get(k); peso += h; lat += p.lat * h; lon += p.lon * h; }
  let raio = null;
  if (peso > 0) {
    const c = { lat: lat / peso, lon: lon / peso };
    let s = 0;
    for (const [k, h] of total) s += h * distKm(pos.get(k), c) ** 2;
    raio = Math.sqrt(s / peso);
  }
  const km = casa && trabalho ? distKm(pos.get(casa), pos.get(trabalho)) : null;
  return { casa, trabalho, lugares: total.size, raioKm: raio, casaTrabalhoKm: km, horasPorLugar: total };
}

// Onde a pessoa estava num instante: casa, trabalho, outro lugar, em trânsito ou sem dado.
function localizador(visitas, trajetos, rotina) {
  const blocos = [
    ...visitas.map((v) => ({ ini: v.ini, fim: v.fim, onde: v.lugar === rotina.casa ? 'casa' : v.lugar === rotina.trabalho ? 'trabalho' : 'outro_lugar' })),
    ...trajetos.map((t) => ({ ini: t.ini, fim: t.fim, onde: 'em_transito' })),
  ].sort((a, b) => a.ini - b.ini);
  return (t) => {
    let lo = 0, hi = blocos.length - 1, achado = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (blocos[m].ini <= t) { achado = m; lo = m + 1; } else hi = m - 1; }
    // Volta alguns blocos: um trajeto curto pode começar depois de uma visita longa que ainda cobre t.
    for (let i = achado; i >= 0 && i > achado - 5; i--) if (t < blocos[i].fim) return blocos[i].onde;
    return 'sem_dado';
  };
}

const PALAVRAS_VAZIAS = new Set('a o e de da do das dos em no na nos nas um uma para por com como que se é ao à os as the of to and in for how what'.split(' '));

export function montarEspelho({ eventos = [], visitas = [], trajetos = [] }, fuso = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const rel = relogio(fuso);
  const assistidos = eventos.filter((e) => e.tipo === 'assistido');
  const pesquisas = eventos.filter((e) => e.tipo === 'pesquisa' || e.tipo === 'pesquisa_youtube');

  // Laço, não Math.max(...): um histórico de anos passa de 100 mil eventos e
  // estoura a pilha no espalhamento.
  let menor = Infinity, maior = -Infinity;
  for (const x of eventos) { if (x.t < menor) menor = x.t; if (x.t > maior) maior = x.t; }
  for (const v of visitas) { if (v.ini < menor) menor = v.ini; if (v.fim > maior) maior = v.fim; }
  const dias = maior > menor ? Math.max(1, (maior - menor) / (24 * H)) : eventos.length || visitas.length ? 1 : 0;

  const porHora = (lista) => { const h = Array(24).fill(0); for (const e of lista) h[rel(e.t).hora]++; return h; };

  const canais = new Map();
  for (const e of assistidos) if (e.canal) canais.set(e.canal, (canais.get(e.canal) || 0) + 1);
  const topoCanais = [...canais].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const concentracao5 = assistidos.length ? topoCanais.slice(0, 5).reduce((s, [, n]) => s + n, 0) / assistidos.length : null;

  const palavras = new Map();
  for (const e of pesquisas) for (const w of String(e.termo).toLocaleLowerCase('pt-BR').split(/[^\p{L}\p{N}]+/u)) {
    if (w.length > 2 && !PALAVRAS_VAZIAS.has(w)) palavras.set(w, (palavras.get(w) || 0) + 1);
  }

  const rotina = visitas.length ? inferirRotina(visitas, fuso) : null;

  let deslocamento = null;
  if (trajetos.length) {
    const horas = trajetos.reduce((s, t) => s + (t.fim - t.ini) / H, 0);
    const km = trajetos.reduce((s, t) => s + t.metros / 1000, 0);
    const modos = new Map();
    for (const t of trajetos) modos.set(t.modo, (modos.get(t.modo) || 0) + (t.fim - t.ini) / H);
    deslocamento = { horasPorDia: horas / dias, kmPorDia: km / dias, modos: [...modos].sort((a, b) => b[1] - a[1]) };
  }

  // A LIGAÇÃO: cada vídeo e cada pesquisa ganha um "onde você estava".
  let ligacao = null;
  if (rotina && eventos.length) {
    const onde = localizador(visitas, trajetos, rotina);
    const SITUACOES = ['casa', 'trabalho', 'em_transito', 'outro_lugar', 'sem_dado'];
    const conta = (lista) => { const c = Object.fromEntries(SITUACOES.map((s) => [s, 0])); for (const e of lista) c[onde(e.t)]++; return c; };
    ligacao = { assistidos: conta(assistidos), pesquisas: conta(pesquisas) };
  }

  return {
    periodoDias: dias,
    assistidos: { total: assistidos.length, porDia: dias ? assistidos.length / dias : 0, porHora: porHora(assistidos), topoCanais, concentracao5 },
    pesquisas: { total: pesquisas.length, porDia: dias ? pesquisas.length / dias : 0, porHora: porHora(pesquisas), palavras: [...palavras].sort((a, b) => b[1] - a[1]).slice(0, 15) },
    rotina: rotina && { lugares: rotina.lugares, raioKm: rotina.raioKm, casaTrabalhoKm: rotina.casaTrabalhoKm, achouCasa: !!rotina.casa, achouTrabalho: !!rotina.trabalho },
    deslocamento,
    ligacao,
  };
}
