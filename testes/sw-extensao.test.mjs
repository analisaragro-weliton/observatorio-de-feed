import { test } from 'node:test';
import assert from 'node:assert/strict';

// Um navegador de mentira, só com o que o service worker da extensão usa.
const guardado = {};
let ouvinte;
const abas = [];
globalThis.chrome = {
  runtime: { id: 'ext', getURL: (p) => 'chrome-extension://ext/' + p, onMessage: { addListener: (f) => { ouvinte = f; } } },
  tabs: { create: async (o) => { abas.push('abriu ' + o.url.split('/').pop()); }, remove: async (id) => { abas.push('fechou ' + id); } },
  storage: { local: {
    get: async (k) => Object.fromEntries([k].flat().filter((x) => x in guardado).map((x) => [x, structuredClone(guardado[x])])),
    set: async (o) => { Object.assign(guardado, structuredClone(o)); },
  } },
};
await import('../extensao/sw.js');

const COD = '00112233445566ab';
const mandar = (sessao, n, extra = {}, aba = 1) => new Promise((pronto) => ouvinte({
  tipo: 'leitura', plataforma: 'youtube', sessao, inicioMs: Date.now(), contexto: { tipo: 'busca', par: { codigo: COD, topico: 'soja' } },
  itens: Array.from({ length: n }, (_, i) => ({ idConteudo: `v${i}`, idAutor: `@c${i}`, tipo_midia: 'video', patrocinado: false })), ...extra,
}, { id: 'ext', tab: { id: aba } }, pronto));
const tamanhos = () => Object.values(guardado.lotes || {}).map((l) => l.itens.length).sort((a, b) => a - b);
const limpar = () => { guardado.lotes = {}; guardado.consentimento = { aceito: true, contribuidor: '0'.repeat(32) }; };

test('a recarga automática do YouTube não vira uma segunda busca', async () => {
  limpar();
  assert.deepEqual(await mandar('a'.repeat(16), 4), { ok: 4 });
  await mandar('b'.repeat(16), 27, { recarregou: true });
  assert.deepEqual(tamanhos(), [27]);
  await mandar('b'.repeat(16), 29, { recarregou: true }); // a mesma lista, crescendo
  assert.deepEqual(tamanhos(), [29]);
});

test('repetir a busca de verdade, na mesma aba ou em outra, guarda as duas', async () => {
  limpar();
  await mandar('a'.repeat(16), 27);
  await mandar('b'.repeat(16), 28);
  await mandar('c'.repeat(16), 29, { recarregou: true }, 2); // recarga em outra aba não apaga nada daqui
  assert.deepEqual(tamanhos(), [27, 28, 29]);
});

test('sem o aceite, nada é guardado', async () => {
  limpar(); guardado.consentimento.aceito = false;
  assert.deepEqual(await mandar('a'.repeat(16), 27), { ignorado: 'sem consentimento' });
  assert.deepEqual(tamanhos(), []);
});

test('o convite abre uma página só, mesmo se o YouTube recarregar e repetir o recado', async () => {
  limpar();
  const ancora = `#observatorio=${COD}&topico=soja`;
  for (let i = 0; i < 2; i++) ouvinte({ tipo: 'convite', ancora }, { id: 'ext', tab: { id: 7 } }, () => {});
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(abas, ['abriu rodada.html', 'fechou 7']);
  assert.equal(guardado.convite.codigo, COD);
});
