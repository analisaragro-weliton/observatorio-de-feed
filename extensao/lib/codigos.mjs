// GERADO por bin/montar-extensao.mjs a partir de src/. Não edite aqui.
// Geração dos códigos do lote, do jeito que a extensão (Fase 2) vai gerar.
// Usa só Web Crypto, que existe igual no navegador e no Node — o mesmo arquivo
// roda nos dois, e o teste daqui vale para a extensão.

// Sal PÚBLICO e fixo por versão do esquema. Não é segredo (ver esquema/LEIA-ME.md):
// serve para que dois aparelhos gerem o mesmo código para a mesma publicação.
export const SAL_PUBLICO = 'observatorio-de-feed/0.1.0';

const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function codigoPublico(plataforma, idPublico) {
  const texto = `${SAL_PUBLICO}|${plataforma}:${idPublico}`;
  const dig = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return hex(dig);
}

export function sortear(bits) {
  return hex(globalThis.crypto.getRandomValues(new Uint8Array(bits / 8)));
}

export const novoContribuidor = () => sortear(128);
export const novaSessao = () => sortear(64);
export const novoParAuditoria = () => sortear(64);

// Arredonda para baixo em 15 minutos, em UTC: '2026-12-08T14:30Z'.
export function inicioArredondado(data = new Date()) {
  const d = new Date(data.getTime());
  d.setUTCSeconds(0, 0);
  d.setUTCMinutes(d.getUTCMinutes() - (d.getUTCMinutes() % 15));
  return d.toISOString().slice(0, 16) + 'Z';
}
