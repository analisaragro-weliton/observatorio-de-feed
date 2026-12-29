// Records.json: pontos soltos viram paradas, lugares e trajetos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerArquivo, lerPontosBrutos, montarEspelho } from '../src/espelho.mjs';
import { lerFonte } from '../src/espelho-fontes.mjs';

const CASA = { lat: -15.79, lon: -47.88 }, TRAB = { lat: -15.75, lon: -47.83 }; // ~6,8 km
let s = 7;
const al = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
const E7 = (x) => Math.round(x * 1e7);

// 20 dias úteis: casa de noite, trabalho de dia, ponto a cada 5 min com ~30 m de ruído.
function records({ dias = 20, passoMin = 5, msAntigo = false } = {}) {
  const locs = [];
  const t0 = Date.UTC(2026, 10, 2, 3); // segunda, 0h em Brasília
  const ponto = (t, p, extra = {}) => locs.push({ latitudeE7: E7(p.lat + (al() - 0.5) * 5e-4), longitudeE7: E7(p.lon + (al() - 0.5) * 5e-4), accuracy: 20, ...(msAntigo ? { timestampMs: String(t) } : { timestamp: new Date(t).toISOString() }), ...extra });
  for (let d = 0; d < dias; d++) {
    const dia = t0 + d * 864e5, H = 3600e3;
    for (let t = dia; t < dia + 7.5 * H; t += passoMin * 60e3) ponto(t, CASA);
    for (let k = 1; k < 10; k++) { // ida de carro, 45 min
      const f = k / 10;
      ponto(dia + 7.5 * H + k * 270e3, { lat: CASA.lat + (TRAB.lat - CASA.lat) * f, lon: CASA.lon + (TRAB.lon - CASA.lon) * f }, { activity: [{ activity: [{ type: 'IN_VEHICLE', confidence: 80 }, { type: 'STILL', confidence: 10 }] }] });
    }
    for (let t = dia + 8.25 * H; t < dia + 17.5 * H; t += passoMin * 60e3) ponto(t, TRAB);
    for (let k = 1; k < 10; k++) {
      const f = 1 - k / 10;
      ponto(dia + 17.5 * H + k * 270e3, { lat: CASA.lat + (TRAB.lat - CASA.lat) * f, lon: CASA.lon + (TRAB.lon - CASA.lon) * f });
    }
    // à noite o celular grava pouco: buraco de 3 h parado em casa não pode quebrar a parada
    for (let t = dia + 18.25 * H; t < dia + 24 * H; t += 180 * 60e3) ponto(t, CASA);
  }
  locs.push({ latitudeE7: E7(-10), longitudeE7: E7(-50), accuracy: 5000, timestamp: new Date(t0).toISOString() }); // impreciso: fora
  return { locations: locs };
}

test('Records.json vira paradas em 2 lugares e trajetos de carro', () => {
  const r = lerArquivo(JSON.stringify(records()));
  assert.equal(r.tipo, 'localizacao');
  assert.equal(new Set(r.visitas.map((v) => v.lugar)).size, 2);
  assert.ok(r.visitas.length >= 40 && r.visitas.length <= 62, String(r.visitas.length));
  assert.ok(r.trajetos.length >= 30, String(r.trajetos.length));
  const ida = r.trajetos.find((t) => t.modo === 'IN_PASSENGER_VEHICLE');
  assert.ok(ida && ida.metros > 5000 && ida.metros < 9000, JSON.stringify(ida));
});

test('casa, trabalho e distância saem certos pelo Espelho', () => {
  const r = lerArquivo(JSON.stringify(records()));
  const m = montarEspelho({ visitas: r.visitas, trajetos: r.trajetos }, 'America/Sao_Paulo');
  assert.equal(m.rotina.achouCasa, true);
  assert.equal(m.rotina.achouTrabalho, true);
  assert.ok(Math.abs(m.rotina.casaTrabalhoKm - 6.8) < 0.5, String(m.rotina.casaTrabalhoKm));
});

test('formato antigo com timestampMs e o rótulo na tela', () => {
  const r = lerFonte('Records.json', JSON.stringify(records({ dias: 3, msAntigo: true })));
  assert.equal(r.tipo, 'localizacao');
  assert.match(r.rotulo, /Records\.json/);
  assert.ok(r.visitas.length >= 6);
});

test('ponto parado só um instante não é parada; lista vazia não quebra', () => {
  assert.deepEqual(lerPontosBrutos([]), { visitas: [], trajetos: [], pontos: 0 });
  const t = Date.UTC(2026, 0, 1);
  const r = lerPontosBrutos([0, 1, 2].map((k) => ({ latitudeE7: E7(-15 + k * 0.01), longitudeE7: E7(-47), timestamp: new Date(t + k * 60e3).toISOString() })));
  assert.equal(r.visitas.length, 0);
});

test('anos de pontos: 500 mil em poucos segundos', () => {
  const locs = [];
  const t0 = Date.UTC(2024, 0, 1);
  for (let i = 0; i < 500000; i++) { const p = (i % 200) < 150 ? CASA : TRAB; locs.push({ latitudeE7: E7(p.lat), longitudeE7: E7(p.lon), timestamp: new Date(t0 + i * 120e3).toISOString() }); }
  const ini = Date.now();
  const r = lerPontosBrutos(locs);
  assert.ok(Date.now() - ini < 8000, `${Date.now() - ini} ms`);
  assert.equal(new Set(r.visitas.map((v) => v.lugar)).size, 2);
});
