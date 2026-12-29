// GERADO por bin/montar-extensao.mjs a partir de src/. Não edite aqui.
// O convite de uma rodada, em um link só. O site monta o link; a extensão lê.
// O código e a busca combinada vão depois do "#", parte do endereço que o
// navegador não manda ao servidor do YouTube.
import { caraDePessoal } from './validar-nucleo.mjs';

export const MARCA = '#observatorio=';

// → '' quando serve, ou a frase que explica por que não serve.
export function recusaDoTopico(topico) {
  const t = String(topico || '').trim();
  if (!t) return 'escreva a busca combinada';
  if ([...t].length > 60) return 'a busca combinada passa de 60 letras';
  const motivo = caraDePessoal(t);
  return motivo ? `a busca combinada parece dado pessoal (${motivo})` : '';
}

export function linkDoConvite(codigo, topico) {
  return `https://www.youtube.com/${MARCA}${codigo}&topico=${encodeURIComponent(topico.trim())}`;
}

// → { codigo, topico } ou null. Vem de um link que qualquer um pode escrever:
// só passa o que a própria rodada aceitaria.
export function lerConvite(ancora) {
  const a = String(ancora || '');
  if (!a.startsWith(MARCA) || a.length > 600) return null;
  const p = new URLSearchParams(a.slice(1));
  const codigo = p.get('observatorio') || '', topico = (p.get('topico') || '').trim();
  if (!/^[0-9a-f]{16}$/.test(codigo) || recusaDoTopico(topico)) return null;
  return { codigo, topico };
}
