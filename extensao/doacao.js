// Arquivo de doação: um JSON com a lista de lotes, revalidados na saída.
import { validarLoteCom } from './lib/validar-nucleo.mjs';
import { ESQUEMA } from './lib/esquema.mjs';

export function baixarDoacao(lotes) {
  const validos = lotes.filter((l) => validarLoteCom(ESQUEMA, l).length === 0);
  const doc = { formato: 'doacao-observatorio', versao_esquema: '0.1.0', lotes: validos };
  const blob = new Blob([JSON.stringify(doc, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `doacao-observatorio-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return validos.length;
}

// Aceita um arquivo de doação ou um lote solto.
export function lerDoacao(texto) {
  const j = JSON.parse(texto);
  const lotes = Array.isArray(j?.lotes) ? j.lotes : Array.isArray(j) ? j : [j];
  const aceitos = [], recusados = [];
  for (const l of lotes) (validarLoteCom(ESQUEMA, l).length ? recusados : aceitos).push(l);
  return { aceitos, recusados: recusados.length };
}
