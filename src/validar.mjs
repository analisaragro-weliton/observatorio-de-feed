// Versão para o Node: lê o esquema do disco. A extensão usa lib/esquema.mjs,
// gerado do mesmo JSON por bin/montar-extensao.mjs.
import { readFileSync } from 'node:fs';
import { validarLoteCom } from './validar-nucleo.mjs';

export const ESQUEMA = JSON.parse(
  readFileSync(new URL('../esquema/observacao.schema.json', import.meta.url), 'utf8'),
);

export const validarLote = (lote) => validarLoteCom(ESQUEMA, lote);
