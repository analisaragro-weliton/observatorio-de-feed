// Gera o arquivo que vai para a loja de extensões (Edge ou Chrome): o mesmo código da
// pasta extensao/, com o manifest.json na raiz.   node bin/montar-loja.mjs <pasta-de-saida>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { zipDaExtensao, zipParaLoja } from '../servidor/zip-extensao.mjs';

const saida = process.argv[2] || 'loja/saida';
mkdirSync(saida, { recursive: true });
const arquivo = join(saida, `observatorio-loja-${zipDaExtensao().versao}.zip`);
writeFileSync(arquivo, zipParaLoja());
console.log(arquivo);
