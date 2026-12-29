// Ed25519. A chave pública (43 caracteres base64url) É a identidade: de autor de
// nota ou de nó. Não há cadastro, e-mail nem senha; quem guarda a chave privada
// é o dono da identidade.
import { generateKeyPairSync, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { canonico } from './canonico.mjs';

export const FORMATO_CHAVE = /^[A-Za-z0-9_-]{43}$/;

export function gerarChaves() {
  const { privateKey } = generateKeyPairSync('ed25519');
  const jwk = privateKey.export({ format: 'jwk' });
  return { publica: jwk.x, privada: jwk.d };
}

const privada = (c) => createPrivateKey({ key: { kty: 'OKP', crv: 'Ed25519', x: c.publica, d: c.privada }, format: 'jwk' });
const publica = (x) => createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x }, format: 'jwk' });

// Assina o objeto inteiro menos o campo `assinatura`, na forma canônica.
export function assinar(obj, chaves) {
  const { assinatura, ...corpo } = obj;
  if (corpo.autor !== undefined && corpo.autor !== chaves.publica) throw new Error('autor do objeto não é o dono da chave');
  const sig = sign(null, Buffer.from(canonico(corpo), 'utf8'), privada(chaves)).toString('base64url');
  return { ...corpo, assinatura: sig };
}

export function conferirAssinatura(obj, chavePublica = obj.autor) {
  if (typeof obj?.assinatura !== 'string' || !FORMATO_CHAVE.test(chavePublica || '')) return false;
  const { assinatura, ...corpo } = obj;
  try {
    return verify(null, Buffer.from(canonico(corpo), 'utf8'), publica(chavePublica), Buffer.from(assinatura, 'base64url'));
  } catch {
    return false;
  }
}
