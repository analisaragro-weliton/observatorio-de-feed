import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recortar, extensao, consumoNoTempo, limitesDe } from '../src/espelho-periodo.mjs';

const t = (s) => Date.parse(s);
const dados = {
  eventos: [
    { t: t('2025-11-30T23:00:00Z'), fonte: 'youtube', tipo: 'assistido' },
    { t: t('2026-01-05T10:00:00Z'), fonte: 'youtube', tipo: 'assistido' },
    { t: t('2026-01-06T10:00:00Z'), fonte: 'tiktok', tipo: 'assistido' },
    { t: t('2026-03-31T23:59:00Z'), fonte: 'instagram', tipo: 'anuncio_visto' },
    { t: NaN, fonte: 'x' },
  ],
  visitas: [{ ini: t('2026-02-01T08:00:00Z'), fim: t('2026-02-01T09:00:00Z') }],
  trajetos: [],
};

test('recorte inclusivo por data; extensão e anos', () => {
  const r = recortar(dados, '2026-01-01', '2026-03-31');
  assert.equal(r.eventos.length, 3, 'o último minuto de março entra');
  assert.equal(r.visitas.length, 1);
  assert.equal(recortar(dados, null, null).eventos.length, 4, 'sem data inválida');
  assert.deepEqual(extensao(dados), { de: '2025-11-30', ate: '2026-03-31', anos: [2025, 2026] });
  assert.equal(extensao({ eventos: [] }), null);
});

test('consumo mês a mês com os meses vazios, e por ano', () => {
  const m = consumoNoTempo(dados.eventos);
  assert.deepEqual(m.colunas, ['2025-11', '2025-12', '2026-01', '2026-02', '2026-03']);
  assert.deepEqual(m.linhas.map((l) => l.fonte), ['youtube', 'instagram', 'tiktok']);
  assert.deepEqual(m.linhas[0].valores, [1, 0, 1, 0, 0]);
  assert.equal(m.linhas[0].total, 2);
  const a = consumoNoTempo(dados.eventos, 'ano');
  assert.deepEqual(a.colunas, ['2025', '2026']);
  assert.deepEqual(limitesDe('2024-02'), ['2024-02-01', '2024-02-29']);
  assert.deepEqual(limitesDe('2026'), ['2026-01-01', '2026-12-31']);
});
