// Forma canônica e hash. Dois nós que recebem o mesmo objeto calculam o mesmo
// endereço, não importa a ordem das chaves em que ele chegou.
import { createHash } from 'node:crypto';
import { canonico } from './canonico-nucleo.mjs';

export { canonico };
export const sha256 = (texto) => createHash('sha256').update(texto, 'utf8').digest('hex');
export const enderecoDe = (obj) => sha256(canonico(obj));
