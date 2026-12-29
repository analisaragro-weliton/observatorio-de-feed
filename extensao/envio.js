// O ÚNICO arquivo da extensão que fala com a rede (um teste garante isso).
// Só roda quando a pessoa clica, para o nó que ela escolheu, depois de o
// navegador pedir a permissão para aquele endereço.
import { validarLoteCom } from './lib/validar-nucleo.mjs';
import { ESQUEMA } from './lib/esquema.mjs';

export const NO_PADRAO = 'https://observatorio.analisaragro.com.br';

export function normalizarNo(texto) {
  const u = new URL(String(texto).trim());
  if (u.protocol !== 'https:') throw new Error('o endereço do nó precisa começar com https://');
  return u.origin;
}

// chave: só para nó fechado (obs_…); vai no cabeçalho, nunca na URL.
// → { novos, jaExistiam, recusados, enviadosAntes, semAcesso }
export async function enviarDoacao(no, lotes, jaEnviados, chave = '') {
  const r = { novos: 0, jaExistiam: 0, recusados: 0, enviadosAntes: 0, enviados: [], semAcesso: false };
  for (const lote of lotes) {
    if (jaEnviados.has(`${no}|${lote.sessao}|${lote.itens.length}`)) { r.enviadosAntes++; continue; }
    if (validarLoteCom(ESQUEMA, lote).length) { r.recusados++; continue; }
    const resp = await fetch(new URL('/v1/objetos', no), {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(chave ? { authorization: `Bearer ${chave}` } : {}) },
      body: JSON.stringify({ tipo: 'lote', lote }),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (resp.status === 401) { r.semAcesso = true; break; }
    if (resp.status === 201) r.novos++;
    else if (resp.status === 200) r.jaExistiam++;
    else { r.recusados++; continue; }
    r.enviados.push(`${no}|${lote.sessao}|${lote.itens.length}`);
  }
  return r;
}
