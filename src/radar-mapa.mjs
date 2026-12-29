// RADAR — a conta do mapa, igual no navegador e nos testes.
// Divide o município em hexágonos, conta o "movimento" (comércio e serviços do
// OpenStreetMap) e as placas de loja vistas nas fotos de rua (Mapillary) em cada
// um, mede a distância até o concorrente mais próximo e aponta os lugares com
// muito movimento e nenhum concorrente por perto.

const R_TERRA = 6371;

export function projetor(contorno) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const aneis = [];
  for (const f of contorno?.features || []) {
    const g = f.geometry;
    const polis = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
    for (const p of polis) for (const anel of p) { aneis.push(anel); for (const [x, y] of anel) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); } }
  }
  if (!aneis.length) return null;
  const lat0 = ((minY + maxY) / 2) * Math.PI / 180, lon0 = minX, latTopo = maxY;
  const kx = R_TERRA * Math.cos(lat0) * Math.PI / 180, ky = R_TERRA * Math.PI / 180;
  // km a partir do canto superior esquerdo (y cresce para baixo, como no SVG)
  const km = ([lon, lat]) => [(lon - lon0) * kx, (latTopo - lat) * ky];
  const grau = ([x, y]) => [x / kx + lon0, latTopo - y / ky];
  return { km, grau, largura: (maxX - minX) * kx, altura: (maxY - minY) * ky, aneis: aneis.map((a) => a.map(km)) };
}

// Ponto dentro do contorno (par-ímpar, todos os anéis).
export function dentro([x, y], aneis) {
  let d = false;
  for (const a of aneis) for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    const [xi, yi] = a[i], [xj, yj] = a[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) d = !d;
  }
  return d;
}

// Hexágono de ponta para cima, lado s (km): coordenadas axiais.
const hexDe = (x, y, s) => {
  const q = ((Math.sqrt(3) / 3) * x - y / 3) / s, r = ((2 / 3) * y) / s;
  let rx = Math.round(q), ry = Math.round(r), rz = Math.round(-q - r);
  const dx = Math.abs(rx - q), dy = Math.abs(ry - r), dz = Math.abs(rz + q + r);
  if (dx > dy && dx > dz) rx = -ry - rz; else if (dy > dz) ry = -rx - rz;
  return [rx, ry];
};
export const centroHex = (q, r, s) => [s * Math.sqrt(3) * (q + r / 2), s * 1.5 * r];

export function calcularMapa({ contorno, concorrentes = [], movimento = [], ruas = null, lugares = [] }, { lado = null, raioKm = 1.2, destaques = 6 } = {}) {
  const pr = projetor(contorno);
  if (!pr) return null;
  const mov = movimento.map((p) => pr.km(p)).filter((p) => dentro(p, pr.aneis));
  const placas = (ruas?.placas || []).map((p) => pr.km(p)).filter((p) => dentro(p, pr.aneis));
  const anuncios = (ruas?.anuncios || []).map((p) => pr.km(p)).filter((p) => dentro(p, pr.aneis));
  const conc = concorrentes.map((c) => ({ xy: pr.km(c), lon: c[0], lat: c[1], nome: c[2] || '' })).filter((c) => dentro(c.xy, pr.aneis));
  // bairros e povoados com nome (base local do OpenStreetMap), para rotular o mapa
  const nomes = (lugares || []).map(([lon, lat, nome, tipo]) => ({ xy: pr.km([lon, lat]), nome, tipo })).filter((l) => l.nome && dentro(l.xy, pr.aneis));
  // Lado do hexágono: a mancha urbana (onde há movimento) dividida em ~250 células, entre 250 m e 1,5 km.
  let s = lado;
  if (!s) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of mov) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const area = mov.length > 10 ? (x1 - x0) * (y1 - y0) : pr.largura * pr.altura;
    s = Math.min(1.5, Math.max(0.25, Math.sqrt(area / 250 / 2.6)));
  }
  const celulas = new Map();
  const contar = ([x, y], campo) => {
    const [q, r] = hexDe(x, y, s), k = `${q},${r}`;
    const c = celulas.get(k) || { q, r, mov: 0, conc: 0, placas: 0, anuncios: 0 };
    c[campo]++;
    celulas.set(k, c);
  };
  for (const p of mov) contar(p, 'mov');
  for (const p of placas) contar(p, 'placas');
  for (const p of anuncios) contar(p, 'anuncios');
  for (const c of conc) contar(c.xy, 'conc');
  const lista = [...celulas.values()].map((c) => {
    const [cx, cy] = centroHex(c.q, c.r, s);
    let dist = Infinity;
    for (const o of conc) dist = Math.min(dist, Math.hypot(o.xy[0] - cx, o.xy[1] - cy));
    const [lon, lat] = pr.grau([cx, cy]);
    return { ...c, cx, cy, dist, lon, lat };
  });
  // Atividade = pontos do OpenStreetMap + placas de loja nas fotos de rua (duas fontes
  // independentes do mesmo comércio), cada uma com o mesmo peso no total da cidade: o
  // Mapillary acha dezenas de placas por quarteirão onde alguém fotografou, e sem esse
  // ajuste a rua mais fotografada viraria a mais movimentada.
  // Nota: atividade (log) × afastamento do concorrente.
  const pesoPlaca = placas.length ? Math.min(1, Math.max(mov.length, 1) / placas.length) : 0;
  for (const c of lista) c.atividade = c.mov + c.placas * pesoPlaca;
  const maxAt = Math.max(1, ...lista.map((c) => c.atividade));
  for (const c of lista) c.nota = c.atividade >= 3 ? (Math.log1p(c.atividade) / Math.log1p(maxAt)) * Math.min(1, c.dist / raioKm) : 0;
  const escolhidos = [];
  for (const c of [...lista].sort((a, b) => b.nota - a.nota)) {
    if (c.nota <= 0 || escolhidos.length >= destaques) break;
    if (escolhidos.some((e) => Math.hypot(e.cx - c.cx, e.cy - c.cy) < 4 * s)) continue; // espalha os destaques
    escolhidos.push(c);
  }
  return { lado: s, largura: pr.largura, altura: pr.altura, aneis: pr.aneis, celulas: lista, concorrentes: conc, movimento: mov.length, placas: placas.length, anuncios: anuncios.length, destaques: escolhidos, raioKm, lugares: nomes };
}

export const linkStreetView = (lat, lon) => `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat.toFixed(6)},${lon.toFixed(6)}`;
export const linkMapillary = (id) => `https://www.mapillary.com/app/?pKey=${encodeURIComponent(id)}&focus=photo`;
export const linkMapa = (lat, lon) => `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lon.toFixed(6)}`;
// Rota até o lugar no Waze (abre o aplicativo no celular; no computador, o site).
export const linkWaze = (lat, lon) => `https://waze.com/ul?ll=${lat.toFixed(6)},${lon.toFixed(6)}&navigate=yes`;
