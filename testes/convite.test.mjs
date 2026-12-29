import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fraseDoEnvio } from '../extensao/doar.js';
import { lerConvite, linkDoConvite, recusaDoTopico } from '../src/convite.mjs';

const COD = '0123456789abcdef', raiz = new URL('../', import.meta.url);
const ler = (f) => readFileSync(new URL(f, raiz), 'utf8');

test('convite: o que o site monta, a extensão lê igual', () => {
  for (const topico of ['reforma tributária', 'preço da soja & milho', 'café 100% #1']) {
    const u = new URL(linkDoConvite(COD, topico));
    assert.equal(u.origin + u.pathname + u.search, 'https://www.youtube.com/'); // nada vai para o servidor do YouTube
    assert.deepEqual(lerConvite(u.hash), { codigo: COD, topico });
  }
});

test('convite: link estranho não vira rodada', () => {
  for (const ruim of ['', '#', '#observatorio=', `#observatorio=${COD}`, `#observatorio=${COD}&topico=`, '#observatorio=XYZ&topico=soja',
    `#observatorio=${COD}0&topico=soja`, `#observatorio=${COD}&topico=${'a'.repeat(61)}`, `#observatorio=${COD}&topico=ana%40exemplo`,
    `#observatorio=${COD}&topico=soja&x=${'y'.repeat(700)}`, `#outra&observatorio=${COD}&topico=soja`]) assert.equal(lerConvite(ruim), null, ruim);
  assert.match(recusaDoTopico('ligar 91988887777'), /dado pessoal/);
  assert.equal(recusaDoTopico('soja'), '');
});

test('convite: abrir o link só mostra; entrar depende do clique', () => {
  const sw = ler('extensao/sw.js');
  assert.match(sw, /const convite = lerConvite\(ancora\);\s+if \(!convite\) return;/);
  assert.doesNotMatch(sw, /set\(\{ par/);
  assert.match(ler('extensao/rodada.js'), /\$\('entrar'\)\.addEventListener\('click'[\s\S]*set\(\{ par: convite \}\)/);
});

test('o texto do aceite é o mesmo no popup e na página da rodada', () => {
  const aceite = (f) => [...ler(f).matchAll(/<p>(Esta extensão anota|<b>Não lê:|O id de cada)[\s\S]*?<\/p>/g)].map((m) => m[0]);
  assert.equal(aceite('extensao/popup.html').length, 3);
  assert.deepEqual(aceite('extensao/popup.html'), aceite('extensao/rodada.html'));
});

test('bin/rodada.mjs nova: o link do convite abre a rodada certa', () => {
  const saida = execFileSync(process.execPath, ['bin/rodada.mjs', 'nova', '--topico', 'reforma tributária', '--quando', '10/12 às 20h'], { cwd: raiz, encoding: 'utf8' });
  const codigo = /Código da rodada: ([0-9a-f]{16})/.exec(saida)[1];
  const [minha, convite] = saida.match(/https:\/\/observatorio\S+/g);
  assert.ok(minha.endsWith(`/#/rodada/${codigo}`)); // a página de quem organiza vem antes, sem "convite"
  const [caminho, busca] = new URL(convite).hash.slice(2).split('?');
  assert.equal(caminho, `rodada/${codigo}`);
  assert.deepEqual(Object.fromEntries(new URLSearchParams(busca)), { topico: 'reforma tributária', quando: '10/12 às 20h', convite: '1' });
});

test('depois de enviar, a pessoa lê uma frase, não uma contagem', () => {
  const f = (novos, jaExistiam, enviadosAntes, recusados) => fraseDoEnvio({ novos, jaExistiam, enviadosAntes, recusados });
  assert.equal(f(2, 0, 0, 0), 'Pronto: 2 sessões enviadas.');
  assert.equal(f(1, 0, 1, 0), 'Pronto: 1 sessão enviada. 1 já tinha sido enviada antes.');
  assert.equal(f(0, 1, 1, 0), '2 já tinham sido enviadas antes.');
  assert.equal(f(0, 0, 0, 2), 'O observatório recusou 2 sessões.');
});

test('quem entra pelo convite não vê o botão de fechar a rodada', () => {
  assert.match(ler('publico/rodadas.js'), /!fechar\.childElementCount && !convidado\) fechar\.replaceChildren\(formularioFechar/);
  assert.match(ler('extensao/rodada.js'), /convite: 'enviado'/);
});
