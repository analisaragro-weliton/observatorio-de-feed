// Monta o .zip da extensão na hora, a partir da pasta extensao/ deste nó: o que a
// pessoa baixa é o mesmo código publicado. Sem compressão e com data fixa, para que
// o mesmo código dê sempre o mesmo arquivo (e o mesmo SHA-256).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';

const TABELA = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export function crc32(b) { let c = 0xFFFFFFFF; for (const x of b) c = TABELA[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

export function montarZip(arquivos) {
  const DATA = (46 << 9) | (1 << 5) | 1; // 01/01/2026
  const partes = [], indice = [];
  let pos = 0;
  for (const [nome, corpo] of arquivos) {
    const n = Buffer.from(nome, 'utf8'), crc = crc32(corpo);
    const comum = Buffer.alloc(26);
    comum.writeUInt16LE(20, 0); comum.writeUInt16LE(0x0800, 2); comum.writeUInt16LE(DATA, 8);
    comum.writeUInt32LE(crc, 10); comum.writeUInt32LE(corpo.length, 14); comum.writeUInt32LE(corpo.length, 18); comum.writeUInt16LE(n.length, 22);
    const local = Buffer.concat([Buffer.from('504b0304', 'hex'), comum, n, corpo]);
    const fim = Buffer.alloc(14); fim.writeUInt32LE(pos, 10);
    indice.push(Buffer.concat([Buffer.from('504b01021400', 'hex'), comum, fim, n]));
    // cabeçalho central: assinatura e versão, campos comuns, comentário/disco/atributos, posição, nome
    partes.push(local); pos += local.length;
  }
  const central = Buffer.concat(indice), f = Buffer.alloc(22);
  f.writeUInt32LE(0x06054b50, 0); f.writeUInt16LE(indice.length, 8); f.writeUInt16LE(indice.length, 10);
  f.writeUInt32LE(central.length, 12); f.writeUInt32LE(pos, 16);
  return Buffer.concat([...partes, central, f]);
}

// Texto sai sempre com a mesma quebra de linha, em qualquer sistema. Imagem sai como está.
export const conteudo = (url) => (/\.png$/.test(url.pathname) ? readFileSync(url) : Buffer.from(readFileSync(url, 'utf8').replace(/\r\n/g, '\n'), 'utf8'));

const raiz = new URL('../extensao/', import.meta.url);
const arquivos = (pasta) => readdirSync(raiz, { recursive: true }).map((x) => String(x).replaceAll('\\', '/')).filter((x) => statSync(new URL(x, raiz)).isFile()).sort()
  .map((n) => [pasta + n, conteudo(new URL(n, raiz))]);

// A loja quer o manifest.json na raiz do arquivo; quem baixa do site extrai uma pasta.
export const zipParaLoja = () => montarZip(arquivos(''));

let guardado = null;
export function zipDaExtensao() {
  if (guardado) return guardado;
  const zip = montarZip(arquivos('observatorio-extensao/'));
  guardado = { zip, sha256: createHash('sha256').update(zip).digest('hex'), versao: JSON.parse(readFileSync(new URL('manifest.json', raiz), 'utf8')).version };
  return guardado;
}
