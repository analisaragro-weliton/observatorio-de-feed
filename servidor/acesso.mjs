// Acesso fechado ao nó: contas de pessoas (usuário, senha e código do celular)
// e chaves de máquina (extensão e outros nós).
//
// Regras de segurança, e por quê:
// - A senha nunca é guardada: só o scrypt dela (N=2^16, r=8), com sal próprio.
//   Vazar o arquivo não entrega senha; adivinhar custa ~70 ms e 64 MB por tentativa.
// - Segundo fator obrigatório: código TOTP de 6 dígitos (RFC 6238), o mesmo do
//   Google Authenticator. Sem o celular, a senha sozinha não entra. Cada código
//   vale uma vez só.
// - Resposta igual para usuário inexistente, senha errada e código errado, e
//   o scrypt roda mesmo quando o usuário não existe: não dá para descobrir
//   quem tem conta.
// - Tentativas: 5 erros por IP em 15 min bloqueiam o IP; 10 erros na mesma
//   conta, de qualquer IP, travam a conta por 30 min.
// - Sessão: segredo aleatório de 256 bits num cookie HttpOnly, SameSite=Strict
//   e Secure; o nó guarda só o SHA-256 dele. Expira com 2 h sem uso ou 12 h
//   no total, e some ao reiniciar o nó.
// - Chave de máquina: 256 bits, mostrada uma vez; o nó guarda só o SHA-256.
import { scryptSync, randomBytes, createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, statSync, chmodSync } from 'node:fs';
import { join } from 'node:path';

const SCRYPT = { N: 2 ** 16, r: 8, p: 1, maxmem: 96 * 1024 * 1024 };
const SENHA_MINIMA = 12;
export const SESSAO_OCIOSA_MS = 2 * 3600e3;
export const SESSAO_MAXIMA_MS = 12 * 3600e3;
const JANELA_IP_MS = 15 * 60e3, ERROS_POR_IP = 5;
const ERROS_POR_CONTA = 10, TRAVA_CONTA_MS = 30 * 60e3;

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const iguais = (a, b) => a.length === b.length && timingSafeEqual(a, b);

// ---------- arquivo de contas ----------
export const arquivoDeAcesso = (dir) => join(dir, 'acesso.json');

export function lerContas(dir) {
  try { return JSON.parse(readFileSync(arquivoDeAcesso(dir), 'utf8')); } catch { return { usuarios: {}, chaves: {} }; }
}
export function gravarContas(dir, contas) {
  const f = arquivoDeAcesso(dir), tmp = f + '.tmp';
  writeFileSync(tmp, JSON.stringify(contas, null, 2), { mode: 0o600 });
  renameSync(tmp, f);
  try { chmodSync(f, 0o600); } catch { /* Windows */ }
}

// ---------- senha ----------
export function validarSenhaNova(senha, usuario) {
  if (typeof senha !== 'string' || [...senha].length < SENHA_MINIMA) return `a senha precisa de pelo menos ${SENHA_MINIMA} caracteres`;
  if (senha.toLowerCase().includes(String(usuario).toLowerCase())) return 'a senha não pode conter o nome de usuário';
  if (new Set(senha).size < 6) return 'a senha repete caracteres demais';
  if (/^(.)\1+$|123456|abcdef|qwerty|senha|password|observatorio|analisar/i.test(senha)) return 'a senha é fácil de adivinhar';
  return null;
}
export function resumoDaSenha(senha) {
  const sal = randomBytes(16);
  const hash = scryptSync(senha.normalize('NFC'), sal, 32, SCRYPT);
  return { alg: 'scrypt', N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, sal: sal.toString('base64'), hash: hash.toString('base64') };
}
const FALSO = resumoDaSenha('conta-que-nao-existe-' + randomBytes(8).toString('hex'));
function senhaConfere(senha, r) {
  const calc = scryptSync(String(senha).normalize('NFC'), Buffer.from(r.sal, 'base64'), 32, { N: r.N, r: r.r, p: r.p, maxmem: SCRYPT.maxmem });
  return iguais(calc, Buffer.from(r.hash, 'base64'));
}

// ---------- TOTP (RFC 6238, SHA-1, 30 s, 6 dígitos) ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(buf) {
  let bits = 0, valor = 0, s = '';
  for (const b of buf) { valor = (valor << 8) | b; bits += 8; while (bits >= 5) { s += B32[(valor >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits) s += B32[(valor << (5 - bits)) & 31];
  return s;
}
function deBase32(s) {
  let bits = 0, valor = 0; const out = [];
  for (const c of s.replace(/[\s=]/g, '').toUpperCase()) { valor = (valor << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { out.push((valor >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
export const novoSegredoTotp = () => base32(randomBytes(20));
export function codigoTotp(segredo, passo) {
  const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(passo));
  const h = createHmac('sha1', deBase32(segredo)).update(c).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
export const passoAtual = (agoraMs = Date.now()) => Math.floor(agoraMs / 30e3);
export const enderecoTotp = (usuario, segredo) => `otpauth://totp/${encodeURIComponent('Observatório de feed:' + usuario)}?secret=${segredo}&issuer=${encodeURIComponent('Observatório de feed')}&digits=6&period=30`;

// ---------- chaves de máquina ----------
export function novaChave() {
  const segredo = 'obs_' + randomBytes(32).toString('base64url');
  return { segredo, id: sha256(segredo).slice(0, 12), hash: sha256(segredo) };
}

// ---------- porteiro ----------
export function criarPorteiro({ dir, agora = () => Date.now(), registrar = (m) => console.log(m) }) {
  let cache = null, mtime = -1;
  const contas = () => {
    let m = 0;
    try { m = statSync(arquivoDeAcesso(dir)).mtimeMs; } catch { /* sem arquivo */ }
    if (m !== mtime) { cache = lerContas(dir); mtime = m; }
    return cache;
  };
  // sha256(segredo) → { usuario, criada, usada }. Fica também em sessoes.json
  // (só o hash, nunca o segredo) para que reiniciar o serviço não derrube quem entrou.
  const arqSessoes = join(dir, 'sessoes.json');
  const sessoes = new Map();
  try {
    const t0 = agora();
    for (const [k, v] of Object.entries(JSON.parse(readFileSync(arqSessoes, 'utf8')))) {
      if (t0 - v.usada <= SESSAO_OCIOSA_MS && t0 - v.criada <= SESSAO_MAXIMA_MS) sessoes.set(k, v);
    }
  } catch { /* sem arquivo ainda */ }
  let gravadoEm = 0;
  const gravarSessoes = () => {
    gravadoEm = agora();
    try {
      const tmp = arqSessoes + '.tmp';
      writeFileSync(tmp, JSON.stringify(Object.fromEntries(sessoes)), { mode: 0o600 });
      renameSync(tmp, arqSessoes);
    } catch (e) { registrar(`acesso: não gravou sessoes.json (${e.message})`); }
  };
  const errosIp = new Map(); // ip → [instantes]
  const errosConta = new Map(); // usuario → { n, travadaAte }
  const ultimoPasso = new Map(); // usuario → passo TOTP já usado

  function bloqueioDoIp(ip) {
    const t = agora();
    const l = (errosIp.get(ip) || []).filter((x) => t - x < JANELA_IP_MS);
    errosIp.set(ip, l);
    return l.length >= ERROS_POR_IP ? Math.ceil((l[0] + JANELA_IP_MS - t) / 60e3) : 0;
  }

  // → { ok: true, segredo, usuario } | { ok: false, status, erro }
  function entrar({ usuario, senha, codigo }, ip) {
    const minutos = bloqueioDoIp(ip);
    if (minutos) return { ok: false, status: 429, erro: `Muitas tentativas deste endereço. Tente de novo em ${minutos} min.` };
    const nome = String(usuario || '').trim().toLowerCase().slice(0, 64);
    const u = contas().usuarios[nome];
    const trava = errosConta.get(nome);
    const senhaOk = senhaConfere(String(senha || '').slice(0, 1024), u ? u.senha : FALSO) && !!u; // scrypt roda sempre
    let codigoOk = false;
    if (u && /^\d{6}$/.test(String(codigo || ''))) {
      const p = passoAtual(agora());
      for (const d of [0, -1, 1]) {
        if (p + d <= (ultimoPasso.get(nome) ?? -Infinity)) continue; // código já usado
        if (iguais(Buffer.from(codigoTotp(u.totp, p + d)), Buffer.from(String(codigo)))) { codigoOk = true; ultimoPasso.set(nome, p + d); break; }
      }
    }
    if (trava?.travadaAte > agora()) {
      registrar(`acesso: tentativa em conta travada "${nome}" de ${ip}`);
      return { ok: false, status: 429, erro: 'Esta conta está travada por excesso de tentativas. Tente de novo mais tarde.' };
    }
    if (!senhaOk || !codigoOk) {
      errosIp.get(ip).push(agora());
      if (u) {
        const e = { n: (trava?.n || 0) + 1, travadaAte: 0 };
        if (e.n >= ERROS_POR_CONTA) { e.travadaAte = agora() + TRAVA_CONTA_MS; e.n = 0; registrar(`acesso: conta "${nome}" travada por 30 min`); }
        errosConta.set(nome, e);
      }
      registrar(`acesso: falhou para "${nome}" de ${ip}`);
      return { ok: false, status: 401, erro: 'Usuário, senha ou código não conferem.' };
    }
    errosConta.delete(nome);
    const segredo = randomBytes(32).toString('base64url');
    sessoes.set(sha256(segredo), { usuario: nome, criada: agora(), usada: agora() });
    gravarSessoes();
    registrar(`acesso: "${nome}" entrou de ${ip}`);
    return { ok: true, segredo, usuario: nome };
  }

  function sessaoDe(segredo) {
    if (!segredo) return null;
    const k = sha256(segredo), s = sessoes.get(k);
    if (!s) return null;
    const t = agora();
    if (t - s.usada > SESSAO_OCIOSA_MS || t - s.criada > SESSAO_MAXIMA_MS || !contas().usuarios[s.usuario]) { sessoes.delete(k); gravarSessoes(); return null; }
    s.usada = t;
    if (t - gravadoEm > 5 * 60e3) gravarSessoes(); // o "último uso" no disco pode atrasar até 5 min
    return s;
  }
  const sair = (segredo) => { if (segredo && sessoes.delete(sha256(segredo))) gravarSessoes(); };

  function chaveDe(segredo) {
    if (!segredo || !segredo.startsWith('obs_')) return null;
    const h = Buffer.from(sha256(segredo));
    for (const [id, c] of Object.entries(contas().chaves || {})) if (iguais(Buffer.from(c.hash), h)) return { id, nome: c.nome };
    return null;
  }

  const temContas = () => Object.keys(contas().usuarios).length > 0;
  return { entrar, sessaoDe, sair, chaveDe, temContas };
}
