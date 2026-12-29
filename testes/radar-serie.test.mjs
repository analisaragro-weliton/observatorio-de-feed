import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarContador, lerSerie } from '../src/radar-serie.mjs';

test('série reconstrói quem existia em cada data', () => {
  const s = criarContador('20261201', 1), v = s.vazio();
  s.contar(v, 0, '02', '20200101', '20200101'); // ativa desde sempre
  s.contar(v, 0, '08', '20230615', '20250610'); // abriu no ano 3 (12/22–12/23), baixou no ano 1
  s.contar(v, 0, '02', '20260301', '20260301'); // abriu no ano 0
  s.contar(v, 0, '04', '20200101', '20240101'); // inapta: sai do estoque, não conta como baixa
  s.contar(v, -1, '02', '20200101', ''); // outro ramo: só no total da cidade
  s.contar(v, 0, '02', '20261215', ''); // depois da referência
  const e = s.enxuto(v), r = lerSerie(e.ramos[0]);
  assert.deepEqual(r.estoque, [2, 1, 2, 3, 2, 2]);
  assert.deepEqual(r.abertos, [1, 0, 0, 1, 0]);
  assert.deepEqual(r.baixados, [0, 1, 0, 0, 0]);
  assert.deepEqual(r.saidas, [0, 1, 1, 0, 0], 'a inapta sai do mercado sem dar baixa');
  assert.deepEqual(e.total, [3, 2, 3, 4, 3, 3]);
});
