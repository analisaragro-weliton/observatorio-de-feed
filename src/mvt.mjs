// Leitor mínimo de Mapbox Vector Tile (protobuf), sem dependências.
// Usado para os ladrilhos de objetos do Mapillary e para o contorno das
// detecções nas fotos (que vêm no mesmo formato, em base64).

function varint(b, i) {
  let r = 0, s = 0, c;
  do { c = b[i++]; r += (c & 127) * 2 ** s; s += 7; } while (c >= 128);
  return [r, i];
}
function* campos(b) {
  let i = 0;
  while (i < b.length) {
    let k, v;
    [k, i] = varint(b, i);
    const f = Math.floor(k / 8), t = k & 7;
    if (t === 0) [v, i] = varint(b, i);
    else if (t === 2) { let n; [n, i] = varint(b, i); v = b.subarray(i, i + n); i += n; }
    else if (t === 5) { v = b.subarray(i, i + 4); i += 4; }
    else if (t === 1) { v = b.subarray(i, i + 8); i += 8; }
    else throw new Error('protobuf inválido');
    yield [f, t, v];
  }
}
const empacotados = (b) => { const out = []; let i = 0, n; while (i < b.length) { [n, i] = varint(b, i); out.push(n); } return out; };
const zz = (n) => (n % 2 ? -(n + 1) / 2 : n / 2);
const texto = new TextDecoder();

function valor(b) {
  for (const [f, , v] of campos(b)) {
    if (f === 1) return texto.decode(v);
    if (f === 2) return new DataView(v.buffer, v.byteOffset, 4).getFloat32(0, true);
    if (f === 3) return new DataView(v.buffer, v.byteOffset, 8).getFloat64(0, true);
    if (f === 4 || f === 5) return v;
    if (f === 6) return zz(v);
    if (f === 7) return !!v;
  }
  return null;
}

// Pontos da geometria (todas as partes juntas), em coordenadas do ladrilho.
function pontos(cmds) {
  const out = [];
  let x = 0, y = 0, j = 0;
  while (j < cmds.length) {
    const c = cmds[j++], op = c & 7, n = c >> 3;
    if (op === 7) continue; // ClosePath
    for (let k = 0; k < n; k++) { x += zz(cmds[j++]); y += zz(cmds[j++]); out.push([x, y]); }
  }
  return out;
}

export function lerMvt(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const camadas = {};
  for (const [f, , lay] of campos(b)) {
    if (f !== 3) continue;
    const c = { nome: '', extent: 4096, chaves: [], valores: [], brutos: [] };
    for (const [f2, , v2] of campos(lay)) {
      if (f2 === 1) c.nome = texto.decode(v2);
      else if (f2 === 2) c.brutos.push(v2);
      else if (f2 === 3) c.chaves.push(texto.decode(v2));
      else if (f2 === 4) c.valores.push(valor(v2));
      else if (f2 === 5) c.extent = v2;
    }
    c.feicoes = c.brutos.map((fb) => {
      const fe = { id: null, tipo: 0, props: {}, pontos: [] };
      for (const [f3, , v3] of campos(fb)) {
        if (f3 === 1) fe.id = v3;
        else if (f3 === 3) fe.tipo = v3;
        else if (f3 === 2) { const t = empacotados(v3); for (let k = 0; k + 1 < t.length; k += 2) fe.props[c.chaves[t[k]]] = c.valores[t[k + 1]]; }
        else if (f3 === 4) fe.pontos = pontos(empacotados(v3));
      }
      return fe;
    });
    delete c.brutos;
    camadas[c.nome] = c;
  }
  return camadas;
}

// Ponto do ladrilho z/x/y → [lon, lat].
export function paraLonLat([px, py], extent, z, x, y) {
  const n = 2 ** z, gx = (x + px / extent) / n, gy = (y + py / extent) / n;
  return [gx * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * gy))) * 180) / Math.PI];
}
export function ladrilhoDe(lon, lat, z) {
  const n = 2 ** z, r = (lat * Math.PI) / 180;
  return [Math.floor(((lon + 180) / 360) * n), Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)];
}

// Contorno de uma detecção do Mapillary (base64) → caixa [x0, y0, x1, y1] em fração da foto.
export function caixaDaDeteccao(base64) {
  const camadas = lerMvt(Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0)));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, ext = 4096;
  for (const c of Object.values(camadas)) {
    ext = c.extent;
    for (const f of c.feicoes) for (const [x, y] of f.pontos) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  }
  if (!Number.isFinite(x0)) return null;
  return [x0 / ext, y0 / ext, x1 / ext, y1 / ext].map((v) => Math.min(1, Math.max(0, v)));
}
