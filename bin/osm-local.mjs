#!/usr/bin/env node
// Monta a base local do OpenStreetMap para o mapa do Radar: comércio e serviços
// separados por município, um arquivo por cidade em <DADOS>/radar/osm/<código>.json.
// Com ela o mapa sai em segundos e não depende dos servidores públicos do Overpass
// (que podem cair ou banir o endereço do nó).
//
// Uso (no servidor, como o usuário do serviço):
//   osmium tags-filter brasil.osm.pbf nwr/shop nwr/amenity nwr/office nwr/leisure nwr/healthcare nwr/tourism n/place=suburb,neighbourhood,quarter,village,hamlet -o pois.osm.pbf --overwrite
//   osmium export pois.osm.pbf -f geojsonseq --geometry-types=point,polygon -a type,id -o pois.geojsonseq --overwrite
//   DADOS=/var/lib/observatorio node bin/osm-local.mjs pois.geojsonseq <data da base>
//
// Guarda só posição (5 casas, ~1 m), o tipo do lugar e, para quem é concorrente de
// algum ramo, o nome que está no mapa. Nada sobre pessoas.
import { createReadStream, mkdirSync, writeFileSync, renameSync, readdirSync, rmSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { RAMOS } from '../src/radar-ramos.mjs';


// O mesmo critério da consulta ao Overpass: o que conta como movimento de comércio.
const AMENIDADES = new Set(['restaurant', 'fast_food', 'cafe', 'bank', 'pharmacy', 'school', 'bar', 'marketplace', 'clinic', 'hospital', 'fuel', 'place_of_worship', 'bus_station', 'university', 'college']);
export const ehMovimento = (t) => !!(t.shop || t.office || AMENIDADES.has(t.amenity));
const TAGS_RAMO = new Set(RAMOS.flatMap((r) => r.osm));
// Bairros e povoados com nome: viram rótulo no mapa da cidade.
const LUGARES = new Set(['suburb', 'neighbourhood', 'quarter', 'village', 'hamlet']);
export const ehLugar = (t, g) => g?.type === 'Point' && LUGARES.has(t.place) && !!t.name;
export function tagsDeRamo(t) {
  const out = [];
  for (const kv of TAGS_RAMO) { const [k, v] = kv.split('='); if (t[k] === v) out.push(kv); }
  return out;
}

// Centro: o ponto, ou o meio do retângulo do contorno externo.
export function centroDe(g) {
  if (!g) return null;
  if (g.type === 'Point') return g.coordinates;
  const anel = g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates[0]?.[0] : null;
  if (!anel?.length) return null;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of anel) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}

// Ponto dentro de polígono (par-ímpar, todos os anéis: buraco conta certo).
function dentroAneis(x, y, aneis) {
  let d = false;
  for (const a of aneis) for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    const [xi, yi] = a[i], [xj, yj] = a[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) d = !d;
  }
  return d;
}

const UFS = [11, 12, 13, 14, 15, 16, 17, 21, 22, 23, 24, 25, 26, 27, 28, 29, 31, 32, 33, 35, 41, 42, 43, 50, 51, 52, 53];
async function municipios() {
  const lista = [];
  for (const uf of UFS) {
    for (let tentativa = 1; ; tentativa++) {
      try {
        const r = await fetch(`https://servicodados.ibge.gov.br/api/v3/malhas/estados/${uf}?intrarregiao=municipio&formato=application/vnd.geo%2Bjson&qualidade=intermediaria`, { signal: AbortSignal.timeout(120e3) });
        if (!r.ok) throw new Error(`IBGE respondeu ${r.status}`);
        for (const f of (await r.json()).features || []) {
          const id = String(f.properties?.codarea || '');
          if (!/^\d{7}$/.test(id)) continue;
          const aneis = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates.flat() : f.geometry.coordinates;
          let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
          for (const a of aneis) for (const [x, y] of a) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
          lista.push({ id, aneis, caixa: [x0, y0, x1, y1] });
        }
        break;
      } catch (e) {
        if (tentativa >= 4) throw e;
        await new Promise((ok) => setTimeout(ok, 5000 * tentativa));
      }
    }
  }
  return lista;
}

async function principal() {
  const [arquivo, dataBase] = process.argv.slice(2);
  const DADOS = process.env.DADOS;
  if (!arquivo || !DADOS) { console.error('uso: DADOS=<dir> node bin/osm-local.mjs pois.geojsonseq [data]'); process.exit(2); }
  const muns = await municipios();
  console.log(`${muns.length} municípios com contorno`);
  // grade de 0,25° com os municípios que tocam cada célula
  const PASSO = 0.25, grade = new Map();
  const cel = (x, y) => `${Math.floor(x / PASSO)}|${Math.floor(y / PASSO)}`;
  for (const m of muns) {
    const [x0, y0, x1, y1] = m.caixa;
    for (let gx = Math.floor(x0 / PASSO); gx <= Math.floor(x1 / PASSO); gx++) for (let gy = Math.floor(y0 / PASSO); gy <= Math.floor(y1 / PASSO); gy++) {
      const k = `${gx}|${gy}`; (grade.get(k) || grade.set(k, []).get(k)).push(m);
    }
  }
  const ultimo = new Map(); // célula → último município achado (vizinhos costumam cair no mesmo)
  const municipioDe = (x, y) => {
    const k = cel(x, y), u = ultimo.get(k);
    const dentro = (m) => x >= m.caixa[0] && x <= m.caixa[2] && y >= m.caixa[1] && y <= m.caixa[3] && dentroAneis(x, y, m.aneis);
    if (u && dentro(u)) return u.id;
    for (const m of grade.get(k) || []) if (m !== u && dentro(m)) { ultimo.set(k, m); return m.id; }
    return null;
  };

  const porMun = new Map();
  let lidos = 0, fora = 0, guardados = 0;
  const linhas = createInterface({ input: createReadStream(arquivo), crlfDelay: Infinity });
  for await (const bruta of linhas) {
    const linha = bruta.replace(/^\x1e/, '').trim();
    if (!linha) continue;
    lidos++;
    let f;
    try { f = JSON.parse(linha); } catch { continue; }
    const t = f.properties || {};
    const mov = ehMovimento(t), ramos = tagsDeRamo(t), lugar = ehLugar(t, f.geometry);
    if (!mov && !ramos.length && !lugar) continue;
    const c = centroDe(f.geometry);
    if (!c) continue;
    const id = municipioDe(c[0], c[1]);
    if (!id) { fora++; continue; }
    const m = porMun.get(id) || porMun.set(id, { mov: [], pois: [], lugares: [] }).get(id);
    const lon = +c[0].toFixed(5), lat = +c[1].toFixed(5);
    if (mov) m.mov.push([+lon.toFixed(4), +lat.toFixed(4)]);
    if (ramos.length) m.pois.push([lon, lat, ramos.join('|'), String(t.name || '').slice(0, 60)]);
    if (lugar) m.lugares.push([lon, lat, String(t.name).slice(0, 60), t.place]);
    guardados++;
    if (lidos % 500000 === 0) console.log(`${lidos} lidos, ${guardados} guardados`);
  }
  const dir = join(DADOS, 'radar', 'osm'), tmp = dir + '.novo';
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  const base = dataBase || new Date().toISOString().slice(0, 10);
  for (const [id, m] of porMun) writeFileSync(join(tmp, `${id}.json`), JSON.stringify({ id, base, mov: m.mov, pois: m.pois, lugares: m.lugares }));
  writeFileSync(join(tmp, 'meta.json'), JSON.stringify({ base, municipios: porMun.size, pontos: guardados, montadoEm: new Date().toISOString() }));
  // troca de uma vez: quem lê nunca vê a base pela metade
  rmSync(dir + '.velho', { recursive: true, force: true });
  try { renameSync(dir, dir + '.velho'); } catch { /* primeira vez */ }
  renameSync(tmp, dir);
  rmSync(dir + '.velho', { recursive: true, force: true });
  console.log(`pronto: ${lidos} lidos, ${guardados} guardados em ${porMun.size} municípios, ${fora} fora de qualquer contorno; ${readdirSync(dir).length - 1} arquivos`);
}

if (process.argv[1]?.endsWith('osm-local.mjs')) principal().catch((e) => { console.error(e); process.exit(1); });
