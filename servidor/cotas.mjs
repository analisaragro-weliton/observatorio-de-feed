// Acesso limitado ao Radar com o site aberto:
//   5 cidades grátis por endereço de internet (IP);
//   mais 5 confirmando um e-mail (código de 6 dígitos);
//   depois, pacote pago por Pix (Mercado Pago confirma sozinho).
// "Cidade" = um par município + ramo analisado; abrir de novo o mesmo par não gasta.
//
// O que fica guardado (cotas.json): o IP e o e-mail viram códigos (HMAC com o segredo do
// nó), nunca em texto. O e-mail em claro só passa pela memória para mandar o código.
// Chaves (fora do código, modo 600, dono observatorio):
//   <dados>/segredos/brevo.json        {"chave": "xkeysib-…", "remetente": "…@…", "nome": "Observatório"}
//   <dados>/segredos/mercadopago-token  token de produção (APP_USR-…)
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { lerEstado } from './ler-estado.mjs';
import { join } from 'node:path';
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export const GRATIS_IP = 5, GRATIS_EMAIL = 5;
export const PACOTE = { valor: 10, cidades: 20, descricao: 'Observatório de feed: 20 análises de cidade no Radar' };
const CODIGO_VALIDO = 15 * 60e3, TENTATIVAS = 5, PIX_POR_HORA = 10, ENVIOS_POR_HORA = 3;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;

export function criarCotas({ dir, agora = () => Date.now(), buscar = fetch, registrar = console.log }) {
  const raiz = join(dir, 'acesso-livre'), segs = join(dir, 'segredos');
  mkdirSync(raiz, { recursive: true });
  const arqSegredo = join(raiz, 'segredo');
  if (!existsSync(arqSegredo)) writeFileSync(arqSegredo, randomBytes(32).toString('hex'), { mode: 0o600 });
  const segredo = readFileSync(arqSegredo, 'utf8').trim();
  const h = (tipo, v) => createHmac('sha256', segredo).update(`${tipo}|${v}`).digest('hex').slice(0, 32);
  const arq = join(raiz, 'cotas.json');
  let estado;
  estado = { ips: {}, contas: {}, pagamentos: {}, ...lerEstado(arq, {}, registrar) };
  const gravar = () => { writeFileSync(arq + '.tmp', JSON.stringify(estado)); renameSync(arq + '.tmp', arq); };
  const codigos = new Map(); // conta → { codigo, ate, tentativas, email }
  const envios = new Map();  // ip → instantes

  const lerSegredo = (nome) => { try { return readFileSync(join(segs, nome), 'utf8').trim() || null; } catch { return null; } };
  const brevo = () => { try { return JSON.parse(lerSegredo('brevo.json')); } catch { return null; } };
  const tokenMp = () => lerSegredo('mercadopago-token');

  // ---------- passe: cookie assinado com a conta (e-mail confirmado) ----------
  const assinar = (conta) => `${conta}.${createHmac('sha256', segredo).update(`passe|${conta}`).digest('hex').slice(0, 32)}`;
  function contaDoPasse(valor) {
    const [conta, ass] = String(valor || '').split('.');
    if (!conta || !ass || !estado.contas[conta]) return null;
    const certo = assinar(conta).split('.')[1];
    return ass.length === certo.length && timingSafeEqual(Buffer.from(ass), Buffer.from(certo)) ? conta : null;
  }

  function situacao(ip, conta) {
    const i = estado.ips[h('ip', ip)] || { usadas: [] }, c = conta ? estado.contas[conta] : null;
    return {
      gratisIp: { usadas: Math.min(GRATIS_IP, i.usadas.length), limite: GRATIS_IP },
      conta: c ? { email: c.mascara, usadas: c.usadas.length, limite: GRATIS_EMAIL + c.creditos, creditos: c.creditos } : null,
      emailDisponivel: !!brevo(), pixDisponivel: !!tokenMp(), pacote: PACOTE,
    };
  }

  // Abrir a análise de uma cidade: gasta um uso se ainda não foi aberta por este IP ou conta.
  // Até 28/12/2026 a chave era "cidade|ramo"; as antigas continuam valendo para a cidade.
  const tem = (lista, chave) => !!lista?.some((u) => u.split('|')[0] === String(chave).split('|')[0]);
  function consumir(ip, conta, chave, { soConferir = false } = {}) {
    const kip = h('ip', ip);
    const i = estado.ips[kip] ||= { usadas: [] };
    const c = conta ? estado.contas[conta] : null;
    if (tem(i.usadas, chave) || tem(c?.usadas, chave)) return { ok: true };
    // Enquanto o passo seguinte (e-mail ou Pix) não estiver ligado, ninguém fica travado.
    const livre = () => (c ? !tokenMp() : !brevo());
    if (soConferir) {
      if (i.usadas.length < GRATIS_IP || (c && c.usadas.length < GRATIS_EMAIL + c.creditos) || livre()) return { ok: true };
      return { ok: false, precisa: c ? 'pagar' : 'email', situacao: situacao(ip, conta) };
    }
    if (i.usadas.length < GRATIS_IP) { i.usadas.push(chave); gravar(); return { ok: true, restam: GRATIS_IP - i.usadas.length + (c ? GRATIS_EMAIL + c.creditos - c.usadas.length : 0) }; }
    if (c && c.usadas.length < GRATIS_EMAIL + c.creditos) { c.usadas.push(chave); gravar(); return { ok: true, restam: GRATIS_EMAIL + c.creditos - c.usadas.length }; }
    if (livre()) { i.usadas.push(chave); gravar(); return { ok: true, livre: true }; }
    return { ok: false, precisa: c ? 'pagar' : 'email', situacao: situacao(ip, conta) };
  }
  // O mapa e o resto da análise só para cidade já aberta (não gasta de novo).
  function liberada(ip, conta, chave) {
    return tem(estado.ips[h('ip', ip)]?.usadas, chave) || (!!conta && tem(estado.contas[conta]?.usadas, chave));
  }

  // ---------- e-mail ----------
  async function pedirCodigo(ip, email) {
    email = String(email || '').trim().toLowerCase();
    if (!EMAIL.test(email)) return { status: 400, corpo: { erro: 'e-mail inválido' } };
    const b = brevo();
    if (!b?.chave || !b?.remetente) return { status: 503, corpo: { erro: 'a confirmação por e-mail ainda não está ligada neste site' } };
    const t = agora(), lista = (envios.get(ip) || []).filter((x) => t - x < 3600e3);
    if (lista.length >= ENVIOS_POR_HORA) return { status: 429, corpo: { erro: 'muitos códigos pedidos; espere uma hora' } };
    lista.push(t); envios.set(ip, lista);
    if (envios.size > 5000) for (const [k, l] of envios) if (!l.some((x) => t - x < 3600e3)) envios.delete(k);
    if (codigos.size > 5000) for (const [k, c] of codigos) if (t > c.ate) codigos.delete(k);
    const conta = h('email', email), codigo = String(randomInt(0, 1e6)).padStart(6, '0');
    codigos.set(conta, { codigo, ate: t + CODIGO_VALIDO, tentativas: 0, email });
    const r = await buscar('https://api.brevo.com/v3/smtp/email', {
      method: 'POST', signal: AbortSignal.timeout(20e3),
      headers: { 'api-key': b.chave, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: b.remetente, name: b.nome || 'Observatório de feed' }, to: [{ email }],
        subject: `Seu código: ${codigo}`,
        textContent: `Seu código para liberar mais ${GRATIS_EMAIL} análises no Radar do Observatório de feed é ${codigo}.\n\nVale por 15 minutos. Se não foi você que pediu, ignore este e-mail.`,
      }),
    }).catch((e) => ({ ok: false, status: 0, erro: e.message }));
    if (!r.ok) { registrar(`acesso: e-mail não saiu (${r.status} ${r.erro || ''})`); return { status: 502, corpo: { erro: 'o e-mail não pôde ser enviado agora; tente de novo' } }; }
    return { status: 200, corpo: { enviado: true } };
  }
  function confirmarCodigo(email, codigo) {
    email = String(email || '').trim().toLowerCase();
    const conta = h('email', email), c = codigos.get(conta);
    if (!c || agora() > c.ate) return { status: 400, corpo: { erro: 'código vencido; peça outro' } };
    if (++c.tentativas > TENTATIVAS) { codigos.delete(conta); return { status: 429, corpo: { erro: 'tentativas demais; peça outro código' } }; }
    if (String(codigo || '').trim() !== c.codigo) return { status: 400, corpo: { erro: 'código errado' } };
    codigos.delete(conta);
    const [u, d] = email.split('@');
    estado.contas[conta] ||= { mascara: `${u.slice(0, 2)}***@${d}`, usadas: [], creditos: 0, desde: new Date(agora()).toISOString().slice(0, 10) };
    gravar();
    return { status: 200, corpo: { ok: true }, passe: assinar(conta), conta };
  }

  // ---------- Pix pelo Mercado Pago ----------
  async function criarPix(conta, email) {
    const token = tokenMp();
    if (!token) return { status: 503, corpo: { erro: 'o pagamento por Pix ainda não está ligado neste site' } };
    if (!conta) return { status: 403, corpo: { erro: 'confirme o e-mail antes de pagar' } };
    const abertos = Object.values(estado.pagamentos).filter((x) => x.conta === conta && agora() - x.em < 3600e3).length;
    if (abertos >= PIX_POR_HORA) return { status: 429, corpo: { erro: 'muitos Pix gerados; espere uma hora' } };
    const chave = randomBytes(16).toString('hex');
    const r = await buscar('https://api.mercadopago.com/v1/payments', {
      method: 'POST', signal: AbortSignal.timeout(30e3),
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'x-idempotency-key': chave },
      body: JSON.stringify({
        transaction_amount: PACOTE.valor, description: PACOTE.descricao, payment_method_id: 'pix',
        payer: { email: email && EMAIL.test(email) && h('email', String(email).trim().toLowerCase()) === conta ? String(email).trim().toLowerCase() : `comprador.${conta.slice(0, 8)}@observatorio.analisaragro.com.br` },
        external_reference: conta.slice(0, 16), date_of_expiration: new Date(agora() + 30 * 60e3).toISOString().replace('Z', '-00:00'),
      }),
    }).catch((e) => ({ ok: false, status: 0, json: async () => ({ message: e.message }) }));
    const p = await r.json().catch(() => ({}));
    if (!r.ok || !p.id) { registrar(`acesso: Pix não foi criado (${r.status} ${p.message || ''})`); return { status: 502, corpo: { erro: 'o Pix não pôde ser gerado agora; tente de novo' } }; }
    estado.pagamentos[String(p.id)] = { conta, em: agora(), creditado: false };
    gravar();
    const t = p.point_of_interaction?.transaction_data || {};
    return { status: 201, corpo: { id: String(p.id), valor: PACOTE.valor, cidades: PACOTE.cidades, copiaECola: t.qr_code || null, qrPng: t.qr_code_base64 || null } };
  }
  async function conferirPix(conta, id) {
    const pg = estado.pagamentos[String(id)];
    if (!pg || pg.conta !== conta) return { status: 404, corpo: { erro: 'pagamento não encontrado' } };
    if (pg.creditado) return { status: 200, corpo: { pago: true } };
    const token = tokenMp();
    if (!token) return { status: 503, corpo: { erro: 'pagamento desligado' } };
    const r = await buscar(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(id)}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20e3) }).catch(() => null);
    const p = r?.ok ? await r.json().catch(() => ({})) : {};
    if (p.status === 'approved' && Number(p.transaction_amount) >= PACOTE.valor && !pg.creditado) {
      pg.creditado = true; pg.pagoEm = agora();
      estado.contas[conta].creditos += PACOTE.cidades;
      gravar();
      registrar('acesso: pagamento Pix confirmado e análises liberadas');
      return { status: 200, corpo: { pago: true, creditos: PACOTE.cidades } };
    }
    if (pg.creditado) return { status: 200, corpo: { pago: true } }; // outra conferência creditou enquanto esta esperava
    if (['cancelled', 'rejected'].includes(p.status) && !pg.encerrado) { pg.encerrado = true; gravar(); }
    return { status: 200, corpo: { pago: false, situacao: p.status || 'desconhecida' } };
  }

  // Quem paga e fecha a página também recebe: o servidor confere os Pix em aberto por conta própria.
  // Nas duas primeiras horas, a cada chamada; depois, até 7 dias, uma vez por hora (cobre servidor fora do ar).
  let conferindo = false;
  const ultimaVez = new Map();
  async function reconciliarPix() {
    if (conferindo || !tokenMp()) return 0;
    conferindo = true;
    let creditados = 0;
    try {
      for (const [id, pg] of Object.entries(estado.pagamentos)) {
        const idade = agora() - pg.em;
        if (pg.creditado || pg.encerrado || idade > 7 * 86400e3) { ultimaVez.delete(id); continue; }
        if (idade > 2 * 3600e3 && agora() - (ultimaVez.get(id) ?? -Infinity) < 3600e3) continue;
        ultimaVez.set(id, agora());
        if ((await conferirPix(pg.conta, id)).corpo.pago) creditados++;
      }
    } finally { conferindo = false; }
    return creditados;
  }

  return { reconciliarPix, situacao, consumir, liberada, pedirCodigo, confirmarCodigo, criarPix, conferirPix, contaDoPasse };
}
