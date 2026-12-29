import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { criarCotas, GRATIS_IP, GRATIS_EMAIL, PACOTE } from '../servidor/cotas.mjs';

function montar({ comEmail = true, comPix = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'obs-cotas-'));
  mkdirSync(join(dir, 'segredos'));
  if (comEmail) writeFileSync(join(dir, 'segredos', 'brevo.json'), JSON.stringify({ chave: 'xkeysib-teste', remetente: 'site@exemplo.com' }));
  if (comPix) writeFileSync(join(dir, 'segredos', 'mercadopago-token'), 'APP_USR-teste');
  const enviados = [], pagos = new Set();
  const buscar = async (u, op = {}) => {
    if (u.includes('brevo.com')) { assert.equal(op.headers['api-key'], 'xkeysib-teste'); enviados.push(JSON.parse(op.body)); return { ok: true, status: 201 }; }
    if (u.endsWith('/v1/payments') && op.method === 'POST') {
      assert.equal(op.headers.authorization, 'Bearer APP_USR-teste');
      assert.ok(op.headers['x-idempotency-key']);
      const b = JSON.parse(op.body);
      assert.equal(b.payment_method_id, 'pix'); assert.equal(b.transaction_amount, PACOTE.valor);
      return { ok: true, status: 201, json: async () => ({ id: 777, point_of_interaction: { transaction_data: { qr_code: '000201PIX', qr_code_base64: 'iVBOR' } } }) };
    }
    const m = /\/v1\/payments\/(\d+)$/.exec(u);
    if (m) return { ok: true, json: async () => ({ id: +m[1], status: pagos.has(m[1]) ? 'approved' : 'pending', transaction_amount: PACOTE.valor }) };
    throw new Error('inesperado ' + u);
  };
  return { dir, enviados, pagos, cotas: criarCotas({ dir, buscar, registrar: () => {} }) };
}

test('5 grátis pelo IP; reabrir a mesma cidade não gasta; a 6ª pede e-mail', () => {
  const { dir, cotas } = montar();
  for (let i = 0; i < GRATIS_IP; i++) assert.equal(cotas.consumir('1.1.1.1', null, `52087${i}0|farmacia`).ok, true);
  assert.equal(cotas.consumir('1.1.1.1', null, '5208700|farmacia').ok, true, 'cidade já aberta');
  assert.equal(cotas.consumir('1.1.1.1', null, '5208700').ok, true, 'outro tipo de negócio na mesma cidade não conta');
  assert.equal(cotas.liberada('1.1.1.1', null, '5208700'), true);
  const r = cotas.consumir('1.1.1.1', null, '5300108|farmacia');
  assert.equal(r.ok, false); assert.equal(r.precisa, 'email');
  assert.equal(cotas.liberada('1.1.1.1', null, '5208700|farmacia'), true);
  assert.equal(cotas.liberada('1.1.1.1', null, '5300108|farmacia'), false);
  assert.equal(cotas.consumir('2.2.2.2', null, '5300108|farmacia').ok, true, 'outro IP tem os seus 5');
  const guardado = readFileSync(join(dir, 'acesso-livre', 'cotas.json'), 'utf8');
  assert.doesNotMatch(guardado, /1\.1\.1\.1|2\.2\.2\.2/, 'IP não fica em texto');
  rmSync(dir, { recursive: true, force: true });
});

test('e-mail com código: +5; código errado, vencido e tentativas; passe assinado', async () => {
  const { dir, cotas, enviados } = montar();
  for (let i = 0; i < GRATIS_IP; i++) cotas.consumir('3.3.3.3', null, `11000${i}0|pet`);
  assert.equal((await cotas.pedirCodigo('3.3.3.3', 'nao-e-email')).status, 400);
  assert.equal((await cotas.pedirCodigo('3.3.3.3', 'Ana@Exemplo.com')).status, 200);
  const codigo = enviados[0].subject.match(/\d{6}/)[0];
  assert.equal(enviados[0].to[0].email, 'ana@exemplo.com');
  assert.equal(cotas.confirmarCodigo('ana@exemplo.com', '000000' === codigo ? '111111' : '000000').status, 400);
  const ok = cotas.confirmarCodigo('ana@exemplo.com', codigo);
  assert.equal(ok.status, 200);
  const conta = cotas.contaDoPasse(ok.passe);
  assert.ok(conta);
  assert.equal(cotas.contaDoPasse(ok.passe.slice(0, -1) + (ok.passe.endsWith('a') ? 'b' : 'a')), null, 'passe adulterado não vale');
  for (let i = 0; i < GRATIS_EMAIL; i++) assert.equal(cotas.consumir('3.3.3.3', conta, `22000${i}0|pet`).ok, true);
  const r = cotas.consumir('3.3.3.3', conta, '3300000|pet');
  assert.equal(r.precisa, 'pagar');
  assert.equal(r.situacao.conta.email, 'an***@exemplo.com');
  assert.doesNotMatch(readFileSync(join(dir, 'acesso-livre', 'cotas.json'), 'utf8'), /ana@exemplo/, 'e-mail não fica em texto');
  // limite de envios por hora
  await cotas.pedirCodigo('3.3.3.3', 'b@exemplo.com'); await cotas.pedirCodigo('3.3.3.3', 'c@exemplo.com');
  assert.equal((await cotas.pedirCodigo('3.3.3.3', 'd@exemplo.com')).status, 429);
  rmSync(dir, { recursive: true, force: true });
});

test('Pix: gera QR, só credita quando o Mercado Pago aprova, e uma vez só', async () => {
  const { dir, cotas, enviados, pagos } = montar();
  assert.equal((await cotas.criarPix(null)).status, 403, 'sem e-mail confirmado não paga');
  await cotas.pedirCodigo('4.4.4.4', 'bia@exemplo.com');
  const conta = cotas.contaDoPasse(cotas.confirmarCodigo('bia@exemplo.com', enviados[0].subject.match(/\d{6}/)[0]).passe);
  const pix = await cotas.criarPix(conta, 'bia@exemplo.com');
  assert.equal(pix.status, 201);
  assert.equal(pix.corpo.copiaECola, '000201PIX');
  assert.deepEqual((await cotas.conferirPix(conta, pix.corpo.id)).corpo, { pago: false, situacao: 'pending' });
  pagos.add(pix.corpo.id);
  assert.equal((await cotas.conferirPix(conta, pix.corpo.id)).corpo.pago, true);
  await cotas.conferirPix(conta, pix.corpo.id);
  assert.equal(cotas.situacao('4.4.4.4', conta).conta.creditos, PACOTE.cidades, 'creditou uma vez só');
  assert.equal((await cotas.conferirPix('outra', pix.corpo.id)).status, 404, 'pagamento de outra conta');
  rmSync(dir, { recursive: true, force: true });
});

test('quem paga e fecha a página recebe do mesmo jeito, uma vez só', async () => {
  const { dir, cotas, enviados, pagos } = montar();
  await cotas.pedirCodigo('8.8.8.8', 'caio@exemplo.com');
  const conta = cotas.contaDoPasse(cotas.confirmarCodigo('caio@exemplo.com', enviados[0].subject.match(/\d{6}/)[0]).passe);
  const pix = await cotas.criarPix(conta, 'caio@exemplo.com');
  assert.equal(await cotas.reconciliarPix(), 0, 'ainda não pagou');
  assert.equal(cotas.situacao('8.8.8.8', conta).conta.creditos, 0);
  pagos.add(pix.corpo.id);
  assert.equal(await cotas.reconciliarPix(), 1);
  assert.equal(await cotas.reconciliarPix(), 0);
  await cotas.conferirPix(conta, pix.corpo.id);
  assert.equal(cotas.situacao('8.8.8.8', conta).conta.creditos, PACOTE.cidades);
  // duas conferências ao mesmo tempo creditam uma vez e as duas dizem que está pago
  const { dir: d2, cotas: c2, enviados: e2, pagos: p2 } = montar();
  await c2.pedirCodigo('8.8.8.9', 'lia@exemplo.com');
  const conta2 = c2.contaDoPasse(c2.confirmarCodigo('lia@exemplo.com', e2[0].subject.match(/\d{6}/)[0]).passe);
  const pix2 = await c2.criarPix(conta2, 'lia@exemplo.com'); p2.add(pix2.corpo.id);
  const rs = await Promise.all([c2.conferirPix(conta2, pix2.corpo.id), c2.conferirPix(conta2, pix2.corpo.id)]);
  assert.deepEqual(rs.map((r) => r.corpo.pago), [true, true]);
  assert.equal(c2.situacao('8.8.8.9', conta2).conta.creditos, PACOTE.cidades);
  for (const d of [dir, d2]) rmSync(d, { recursive: true, force: true });
});

test('arquivo de créditos estragado não é apagado', () => {
  const { dir } = montar();
  const arq = join(dir, 'acesso-livre', 'cotas.json');
  writeFileSync(arq, '{"contas":{"abc":{"credi');
  const avisos = [];
  const c = criarCotas({ dir, registrar: (m) => avisos.push(m) });
  c.consumir('9.9.9.9', null, '5208707|pet'); // grava o estado novo
  const guardado = readdirSync(join(dir, 'acesso-livre')).find((f) => f.includes('estragado'));
  assert.ok(guardado, 'o estragado fica guardado');
  assert.equal(readFileSync(join(dir, 'acesso-livre', guardado), 'utf8'), '{"contas":{"abc":{"credi');
  assert.match(avisos.join(), /ATENÇÃO/);
  rmSync(dir, { recursive: true, force: true });
});

test('sem chaves: e-mail e Pix avisam que estão desligados', async () => {
  const { dir, cotas } = montar({ comEmail: false, comPix: false });
  assert.equal((await cotas.pedirCodigo('5.5.5.5', 'x@exemplo.com')).status, 503);
  assert.equal((await cotas.criarPix('qualquer')).status, 503);
  const s = cotas.situacao('5.5.5.5', null);
  assert.equal(s.emailDisponivel, false); assert.equal(s.pixDisponivel, false);
  rmSync(dir, { recursive: true, force: true });
});

test('só conferir não gasta', () => {
  const { dir, cotas } = montar();
  for (let i = 0; i < 10; i++) assert.equal(cotas.consumir('6.6.6.6', null, `6600${i}00|pet`, { soConferir: true }).ok, true);
  assert.equal(cotas.situacao('6.6.6.6', null).gratisIp.usadas, 0);
  rmSync(dir, { recursive: true, force: true });
});

test('sem e-mail nem Pix ligados, o uso fica livre', () => {
  const { dir, cotas } = montar({ comEmail: false, comPix: false });
  for (let i = 0; i < 12; i++) assert.equal(cotas.consumir('7.7.7.7', null, `7700${i}00|pet`).ok, true);
  rmSync(dir, { recursive: true, force: true });
});
