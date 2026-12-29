// Nó fechado: só entra com usuário, senha e código do celular, ou com chave de máquina.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarNo } from '../servidor/no.mjs';
import { gravarContas, resumoDaSenha, novoSegredoTotp, codigoTotp, passoAtual, novaChave, validarSenhaNova, arquivoDeAcesso } from '../servidor/acesso.mjs';
import { enviarDoacao } from '../extensao/envio.js';
import { montarLote } from '../src/lote.mjs';

const SENHA = 'cavalo-azul-Pasto-27!';
let dir, no, base, totp, chave, relogio = Date.UTC(2026, 11, 8, 12);
const agora = () => relogio;
const codigo = (d = 0) => codigoTotp(totp, passoAtual(relogio) + d);
const entrar = (corpo, origem = base) => fetch(base + '/v1/sessao', { method: 'POST', headers: { 'content-type': 'application/json', origin: origem }, body: JSON.stringify(corpo) });
const cookieDe = (r) => (r.headers.get('set-cookie') || '').split(';')[0];

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'obs-acesso-'));
  totp = novoSegredoTotp();
  const k = novaChave();
  chave = k.segredo;
  gravarContas(dir, { usuarios: { ana: { senha: resumoDaSenha(SENHA), totp, criado: 'x' } }, chaves: { [k.id]: { nome: 'teste', hash: k.hash, criada: 'x' } } });
  no = criarNo({ dir, acesso: 'fechado', agoraAcesso: agora, registrar: () => {} });
  await new Promise((ok) => no.servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${no.servidor.address().port}`;
});
after(() => { no.servidor.close(); rmSync(dir, { recursive: true, force: true }); });

test('a senha não fica no arquivo, só o scrypt', () => {
  const txt = readFileSync(arquivoDeAcesso(dir), 'utf8');
  assert.ok(!txt.includes(SENHA));
  assert.match(txt, /"alg": "scrypt"/);
  assert.ok(!txt.includes(chave), 'a chave de máquina também não');
});

test('senha fraca é recusada na criação', () => {
  for (const s of ['curta', 'ana12345678901', '123456789012', 'aaaaaaaaaaaaaa', 'observatorio2026']) assert.ok(validarSenhaNova(s, 'ana'), s);
  assert.equal(validarSenhaNova(SENHA, 'ana'), null);
});

test('sem sessão: a página manda para /entrar e a API responde 401', async () => {
  const r = await fetch(base + '/', { redirect: 'manual' });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/entrar');
  for (const p of ['/app.js', '/v1/no', '/v1/log', '/v1/resumo', '/js/analise.mjs']) assert.equal((await fetch(base + p)).status, 401, p);
  assert.equal((await fetch(base + '/v1/objetos', { method: 'POST', body: '{}' })).status, 401);
  assert.equal((await fetch(base + '/entrar')).status, 200);
  assert.equal((await fetch(base + '/entrar.js')).status, 200);
  assert.equal((await fetch(base + '/v1/no')).headers.get('access-control-allow-origin'), null);
});

test('senha certa sem o código do celular não entra; a mensagem não diz o que errou', async () => {
  const a = await entrar({ usuario: 'ana', senha: SENHA, codigo: '000000' });
  const b = await entrar({ usuario: 'ninguem', senha: SENHA, codigo: codigo() });
  const c = await entrar({ usuario: 'ana', senha: 'errada-errada-1', codigo: codigo() });
  for (const r of [a, b, c]) assert.equal(r.status, 401);
  const msgs = await Promise.all([a, b, c].map((r) => r.json()));
  assert.equal(new Set(msgs.map((m) => m.erro)).size, 1);
});

test('entrar: cookie HttpOnly e SameSite=Strict; o código não vale duas vezes', async () => {
  relogio += 120e3; // outro IP? não: o mesmo, mas abaixo do limite (3 erros)
  const r = await entrar({ usuario: 'ana', senha: SENHA, codigo: codigo() });
  assert.equal(r.status, 200);
  const sc = r.headers.get('set-cookie');
  assert.match(sc, /HttpOnly/);
  assert.match(sc, /SameSite=Strict/);
  const cookie = cookieDe(r);
  assert.ok(cookie.split('=')[1].length >= 40);
  const s = await (await fetch(base + '/v1/sessao', { headers: { cookie } })).json();
  assert.equal(s.usuario, 'ana');
  assert.equal((await fetch(base + '/v1/resumo', { headers: { cookie } })).status, 200);
  assert.equal((await fetch(base + '/', { headers: { cookie }, redirect: 'manual' })).status, 200);
  const repetido = await entrar({ usuario: 'ana', senha: SENHA, codigo: codigo() });
  assert.equal(repetido.status, 401, 'código já usado');

  // escrever com a sessão exige que o pedido venha da própria página
  assert.equal((await fetch(base + '/v1/objetos', { method: 'POST', headers: { cookie }, body: '{}' })).status, 403);
  assert.equal((await fetch(base + '/v1/objetos', { method: 'POST', headers: { cookie, origin: 'https://malicioso.exemplo' }, body: '{}' })).status, 403);
  assert.equal((await fetch(base + '/v1/objetos', { method: 'POST', headers: { cookie, origin: base }, body: '{}' })).status, 422);

  // sair derruba a sessão
  await fetch(base + '/v1/sair', { method: 'POST', headers: { cookie, origin: base } });
  assert.equal((await fetch(base + '/v1/resumo', { headers: { cookie } })).status, 401);
});

test('sessão expira depois de 2 h sem uso', async () => {
  relogio += 60e3;
  const r = await entrar({ usuario: 'ana', senha: SENHA, codigo: codigo() });
  const cookie = cookieDe(r);
  assert.equal((await fetch(base + '/v1/resumo', { headers: { cookie } })).status, 200);
  relogio += 2 * 3600e3 + 1000;
  assert.equal((await fetch(base + '/v1/resumo', { headers: { cookie } })).status, 401);
});

test('chave de máquina: a extensão envia e um par lê; chave falsa não entra', async () => {
  assert.equal((await fetch(base + '/v1/log', { headers: { authorization: `Bearer ${chave}` } })).status, 200);
  assert.equal((await fetch(base + '/v1/log', { headers: { authorization: 'Bearer obs_' + 'A'.repeat(43) } })).status, 401);
  const lote = await montarLote({ contribuidor: 'a'.repeat(32), sessao: 'b'.repeat(16), plataforma: 'youtube', contexto: { tipo: 'busca', par: { codigo: 'a1b2c3d4e5f60718', topico: 'teste' } }, inicioMs: Date.parse('2026-12-08T10:05:00Z'), itensBrutos: [{ idConteudo: 'v1', idAutor: '@c', tipo_midia: 'video' }, { idConteudo: 'v2', idAutor: '@d', tipo_midia: 'video' }] });
  const semChave = await enviarDoacao(base, [lote], new Set());
  assert.equal(semChave.semAcesso, true);
  const comChave = await enviarDoacao(base, [lote], new Set(), chave);
  assert.equal(comChave.novos + comChave.jaExistiam + comChave.recusados, 1);
  assert.equal(comChave.semAcesso, false);
});

test('um par fechado é lido com a chave dele', async () => {
  const dir2 = mkdtempSync(join(tmpdir(), 'obs-par-'));
  const outro = criarNo({ dir: dir2, pares: [base], chavesPares: { [base]: chave } });
  const r = await outro.sincronizar();
  assert.equal(r[base].erro, null);
  const semChave = criarNo({ dir: mkdtempSync(join(tmpdir(), 'obs-par2-')), pares: [base] });
  const r2 = await semChave.sincronizar();
  assert.ok(r2[base].erro || r2[base].novos === 0);
  rmSync(dir2, { recursive: true, force: true });
});

test('5 erros do mesmo IP bloqueiam por 15 min, mesmo com a senha certa', async () => {
  relogio += 20 * 60e3; // zera a janela
  for (let i = 0; i < 5; i++) assert.equal((await entrar({ usuario: 'ana', senha: 'errada-errada-' + i, codigo: '123456' })).status, 401);
  const r = await entrar({ usuario: 'ana', senha: SENHA, codigo: codigo(1) });
  assert.equal(r.status, 429);
  relogio += 16 * 60e3;
  assert.equal((await entrar({ usuario: 'ana', senha: SENHA, codigo: codigo() })).status, 200);
});

test('pedido de entrar vindo de outro site é recusado', async () => {
  relogio += 60e3;
  assert.equal((await entrar({ usuario: 'ana', senha: SENHA, codigo: codigo() }, 'https://malicioso.exemplo')).status, 403);
});

test('reiniciar o serviço não derruba quem entrou; o arquivo guarda só o hash', async () => {
  relogio += 60e3;
  const r = await entrar({ usuario: 'ana', senha: SENHA, codigo: codigo() });
  const cookie = cookieDe(r);
  no.servidor.close();
  no = criarNo({ dir, acesso: 'fechado', agoraAcesso: agora, registrar: () => {} });
  await new Promise((ok) => no.servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${no.servidor.address().port}`;
  assert.equal((await fetch(base + '/v1/resumo', { headers: { cookie } })).status, 200);
  assert.ok(!readFileSync(join(dir, 'sessoes.json'), 'utf8').includes(cookie.split('=')[1]));
});
