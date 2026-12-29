// Lê um arquivo de estado (JSON). Se não existe, começa vazio. Se existe mas está estragado,
// GUARDA o estragado ao lado antes de começar vazio: gravar por cima apagaria créditos pagos.
import { readFileSync, renameSync } from 'node:fs';

export function lerEstado(arq, vazio, registrar = console.error) {
  let texto;
  try { texto = readFileSync(arq, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return vazio; throw e; }
  try {
    const v = JSON.parse(texto);
    if (v && typeof v === 'object') return v;
  } catch { /* cai abaixo */ }
  const guardado = `${arq}.estragado-${Date.now()}`;
  renameSync(arq, guardado);
  registrar(`ATENÇÃO: ${arq} estava estragado; guardado em ${guardado}. Recupere da cópia em /var/backups/observatorio/dados.`);
  return vazio;
}
