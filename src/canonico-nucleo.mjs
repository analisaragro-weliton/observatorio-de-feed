// Forma canônica sem nada do Node: roda igual no navegador (página pública)
// e no servidor. O hash fica em canonico.mjs (Node) e no navegador (WebCrypto).
export function canonico(v) {
  if (v === null || typeof v !== 'object') {
    if (typeof v === 'number' && !Number.isFinite(v)) throw new Error('número não finito não tem forma canônica');
    return JSON.stringify(v);
  }
  if (Array.isArray(v)) return '[' + v.map(canonico).join(',') + ']';
  const chaves = Object.keys(v).filter((k) => v[k] !== undefined).sort();
  return '{' + chaves.map((k) => JSON.stringify(k) + ':' + canonico(v[k])).join(',') + '}';
}
