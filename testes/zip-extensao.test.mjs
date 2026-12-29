import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32, zipDaExtensao, zipParaLoja } from '../servidor/zip-extensao.mjs';

test('zip da extensão: índice aponta para cada arquivo, e o conteúdo confere', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xCBF43926);
  const { zip } = zipDaExtensao();
  const fim = zip.length - 22;
  assert.equal(zip.readUInt32LE(fim), 0x06054b50);
  const n = zip.readUInt16LE(fim + 10), nomes = [];
  let p = zip.readUInt32LE(fim + 16);
  for (let i = 0; i < n; i++) {
    assert.equal(zip.readUInt32LE(p), 0x02014b50);
    const crc = zip.readUInt32LE(p + 16), tam = zip.readUInt32LE(p + 24), nl = zip.readUInt16LE(p + 28), local = zip.readUInt32LE(p + 42);
    const nome = zip.toString('utf8', p + 46, p + 46 + nl);
    nomes.push(nome);
    assert.equal(zip.readUInt32LE(local), 0x04034b50);
    const ini = local + 30 + zip.readUInt16LE(local + 26);
    assert.equal(crc32(zip.subarray(ini, ini + tam)), crc, nome);
    p += 46 + nl;
  }
  assert.equal(p, fim);
  for (const f of ['manifest.json', 'icones/128.png', 'coleta/youtube.js', 'lib/lote.mjs', 'popup.html']) assert.ok(nomes.includes('observatorio-extensao/' + f), f);
});

test('arquivo da loja: mesmo conteúdo, com o manifest na raiz', () => {
  const nomes = (zip) => { const r = []; let p = zip.readUInt32LE(zip.length - 6); while (zip.readUInt32LE(p) === 0x02014b50) { const nl = zip.readUInt16LE(p + 28); r.push([zip.toString('utf8', p + 46, p + 46 + nl), zip.readUInt32LE(p + 16)]); p += 46 + nl; } return r; };
  const loja = nomes(zipParaLoja());
  assert.ok(loja.some(([n]) => n === 'manifest.json'));
  assert.deepEqual(loja.map(([n, crc]) => ['observatorio-extensao/' + n, crc]), nomes(zipDaExtensao().zip));
});
