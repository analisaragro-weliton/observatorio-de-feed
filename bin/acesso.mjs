#!/usr/bin/env node
// Contas do nó fechado. Roda NO SERVIDOR, como o usuário do serviço:
//   sudo -u observatorio node /opt/observatorio/bin/acesso.mjs usuario criar <nome>
//   ... usuario listar | usuario senha <nome> | usuario remover <nome>
//   ... chave criar <nome> | chave listar | chave revogar <id>
// Pasta dos dados: DADOS=/var/lib/observatorio (padrão ./dados-no).
// A senha é digitada sem aparecer na tela e nunca é gravada: só o scrypt dela.
import { createInterface } from 'node:readline';
import { lerContas, gravarContas, validarSenhaNova, resumoDaSenha, novoSegredoTotp, enderecoTotp, codigoTotp, passoAtual, novaChave } from '../servidor/acesso.mjs';

const dir = process.env.DADOS || './dados-no';
const [grupo, acao, nome] = process.argv.slice(2);

function perguntar(texto, oculto = false) {
  return new Promise((ok) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (oculto) {
      rl._writeToOutput = (s) => { if (s.includes(texto)) rl.output.write(texto); };
    }
    rl.question(texto, (r) => { rl.close(); if (oculto) process.stdout.write('\n'); ok(r); });
  });
}

async function pedirSenha(usuario) {
  for (;;) {
    const a = await perguntar('Senha (não aparece na tela): ', true);
    const erro = validarSenhaNova(a, usuario);
    if (erro) { console.log(`  ${erro}.`); continue; }
    const b = await perguntar('Repita a senha: ', true);
    if (a !== b) { console.log('  As duas não são iguais.'); continue; }
    return a;
  }
}

const NOME = /^[a-z0-9._-]{3,32}$/;
const contas = lerContas(dir);
contas.usuarios ||= {}; contas.chaves ||= {};

if (grupo === 'usuario' && acao === 'criar') {
  if (!NOME.test(nome || '')) { console.error('Nome: 3 a 32 letras minúsculas, números, ponto, hífen ou sublinhado.'); process.exit(1); }
  if (contas.usuarios[nome]) { console.error(`"${nome}" já existe. Para trocar a senha: usuario senha ${nome}`); process.exit(1); }
  const senha = await pedirSenha(nome);
  const totp = novoSegredoTotp();
  console.log('\nAgora o código do celular. No Google Authenticator (ou Microsoft Authenticator, Authy):');
  console.log('  "+" → "Inserir chave de configuração" → conta: Observatório, chave:\n');
  console.log('    ' + totp.match(/.{1,4}/g).join(' '));
  console.log('\n  tipo: baseado em tempo. (Endereço para gerador de QR, se preferir:)');
  console.log('  ' + enderecoTotp(nome, totp) + '\n');
  for (let i = 0; ; i++) {
    const c = (await perguntar('Digite o código de 6 dígitos que apareceu no celular: ')).replace(/\s/g, '');
    const p = passoAtual();
    if ([p - 1, p, p + 1].some((x) => codigoTotp(totp, x) === c)) break;
    if (i === 4) { console.error('O código não conferiu. Confira a hora do celular e rode de novo. Nada foi gravado.'); process.exit(1); }
    console.log('  Não conferiu. Espere o próximo código e tente de novo.');
  }
  contas.usuarios[nome] = { senha: resumoDaSenha(senha), totp, criado: new Date().toISOString() };
  gravarContas(dir, contas);
  console.log(`\nConta "${nome}" criada. Guarde a chave do celular num lugar seguro: sem ela e sem o celular, só criando a conta de novo.`);
} else if (grupo === 'usuario' && acao === 'senha') {
  if (!contas.usuarios[nome]) { console.error(`"${nome}" não existe.`); process.exit(1); }
  contas.usuarios[nome].senha = resumoDaSenha(await pedirSenha(nome));
  gravarContas(dir, contas);
  console.log('Senha trocada. As sessões abertas continuam até expirar; para derrubar todas, reinicie o nó.');
} else if (grupo === 'usuario' && acao === 'remover') {
  if (!contas.usuarios[nome]) { console.error(`"${nome}" não existe.`); process.exit(1); }
  delete contas.usuarios[nome];
  gravarContas(dir, contas);
  console.log(`"${nome}" removido. As sessões dele caem na próxima página que abrir.`);
} else if (grupo === 'usuario' && acao === 'listar') {
  for (const [n, u] of Object.entries(contas.usuarios)) console.log(`${n}  (criado em ${u.criado})`);
  if (!Object.keys(contas.usuarios).length) console.log('Nenhum usuário. Crie com: usuario criar <nome>');
} else if (grupo === 'chave' && acao === 'criar') {
  if (!nome) { console.error('Dê um nome que diga onde a chave será usada, ex.: extensao-da-ana'); process.exit(1); }
  const k = novaChave();
  contas.chaves[k.id] = { nome, hash: k.hash, criada: new Date().toISOString() };
  gravarContas(dir, contas);
  console.log(`Chave "${nome}" (id ${k.id}). Ela aparece só agora; copie:\n\n  ${k.segredo}\n`);
} else if (grupo === 'chave' && acao === 'listar') {
  for (const [id, c] of Object.entries(contas.chaves)) console.log(`${id}  ${c.nome}  (criada em ${c.criada})`);
  if (!Object.keys(contas.chaves).length) console.log('Nenhuma chave.');
} else if (grupo === 'chave' && acao === 'revogar') {
  if (!contas.chaves[nome]) { console.error(`Não há chave com id ${nome}.`); process.exit(1); }
  delete contas.chaves[nome];
  gravarContas(dir, contas);
  console.log('Chave revogada: deixa de valer no próximo pedido.');
} else {
  console.log('Uso: acesso.mjs usuario criar|senha|remover|listar <nome>  ·  acesso.mjs chave criar|listar|revogar <nome|id>');
  process.exit(1);
}
