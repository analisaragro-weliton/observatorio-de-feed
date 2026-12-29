import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ajustar, esperado, faltaRelativa, montarQuadro, situacao } from '../src/radar-modelo.mjs';

// 600 cidades inventadas em que a contagem depende do porte E da renda.
const real = (p, r) => (p / 1e4) * 3 * (r / 1000) ** 0.8;
const cidades = Array.from({ length: 600 }, (_, i) => {
  const p = 5000 * 1.01 ** i, r = 500 + ((i * 37) % 100) * 25;
  return { p, r, n: Math.max(0, Math.round(real(p, r) * (1 + 0.2 * Math.sin(i * 7.3)))) };
});

test('o esperado acompanha porte e renda', () => {
  const m = ajustar(cidades);
  for (const [p, r] of [[3e4, 700], [3e4, 2500], [4e5, 700], [4e5, 2500]]) {
    assert.ok(Math.abs(esperado(m, p, r) / real(p, r) - 1) < 0.08, `${p} ${r}: ${esperado(m, p, r)} x ${real(p, r)}`);
  }
});

test('cidade pobre com o que se espera dela não vira falta', () => {
  const m = ajustar(cidades);
  assert.ok(Math.abs(faltaRelativa(m, 1e5, 600, Math.round(real(1e5, 600)))) < 0.08);
  assert.ok(faltaRelativa(m, 8e5, 600, Math.round(real(8e5, 600) / 2)) > 0.2);
});

test('poucos dados ou ramo inexistente: sem modelo, em vez de número inventado', () => {
  assert.equal(ajustar(cidades.slice(0, 10)), null);
  assert.equal(ajustar(cidades.map((c) => ({ ...c, n: 0 }))), null);
});

test('veredito: contra o estado; sem 15 parecidas nele, contra o Brasil', () => {
  const lista = cidades.map((c, i) => ({ ...c, cod: `${i % 2 ? 31 : 35}${String(i).padStart(5, '0')}` }));
  lista.push({ cod: '5300108', p: 2e5, r: 1500, n: Math.round(real(2e5, 1500) / 2) });
  const q = montarQuadro(lista);
  const df = situacao(q, '5300108', 'estado');
  assert.equal(df.escopo, 'brasil');
  assert.equal(df.veredito, 'pouca_oferta');
  assert.ok(df.faltam > 0 && df.p25 <= df.mediana && df.mediana <= df.p75);
  const mg = situacao(q, '3100401', 'estado'), br = situacao(q, '3100401', 'brasil');
  assert.equal(mg.escopo, 'estado');
  assert.ok(mg.cidades >= 15 && mg.cidades < br.cidades);
});

test('falta de uma ou duas unidades em cidade pequena é acaso, não oportunidade', () => {
  const lista = cidades.map((c, i) => ({ ...c, cod: String(3500000 + i) }));
  lista.push({ cod: '3599999', p: 6000, r: 1000, n: 1 }); // esperam-se 1,8
  assert.equal(situacao(montarQuadro(lista), '3599999', 'brasil').veredito, 'na_media');
});
