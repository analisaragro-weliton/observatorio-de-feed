// Verificar o nó sem instalar nada: baixa o registro, refaz a corrente, confere
// a ponta assinada e compara com pontas guardadas antes (neste navegador ou em
// arquivo). Mesma regra de src/verificar.mjs, feita no navegador.
import { el, svg, api, num, curto, quando, enderecoDe, conferirAssinatura, baixarJson, aviso } from './comum.js';
import { topoDePagina } from './paginas.js';

const GUARDADAS = 'observatorio:pontas';
const lerGuardadas = () => { try { return JSON.parse(localStorage.getItem(GUARDADAS)) || []; } catch { return []; } };

export function montar(raiz) {
  const saida = el('ol', { class: 'conferencia', 'aria-live': 'polite' });
  const corrente = el('div', { class: 'corrente-figura' });
  const objetos = el('input', { type: 'checkbox', id: 'v-objetos' });
  const arquivo = el('input', { type: 'file', id: 'v-arquivo', accept: '.json', class: 'visualmente-oculto' });
  const guardadas = el('div', { class: 'guardadas' });
  let ultimaCabeca = null;

  const listarGuardadas = () => {
    const g = lerGuardadas();
    guardadas.replaceChildren(g.length
      ? el('ul', { class: 'lista' }, g.slice(-8).reverse().map((c) => el('li', { texto: `Posição ${num(c.seq)}, assinada em ${quando(c.momento)}` })))
      : el('p', { class: 'miudo', texto: 'Nenhuma ponta guardada neste navegador ainda. Verifique e clique em “Guardar a ponta de hoje”.' }));
  };

  const rodar = async (extra = []) => {
    botao.disabled = true;
    const passos = [];
    const passo = (t, e = 'ok') => { passos.push([t, e]); saida.replaceChildren(...passos.map(([x, s]) => el('li', { class: `passo-${s}`, texto: x }))); return passos.length - 1; };
    try {
      const info = await api('/v1/no');
      passo(`Nó ${curto(info.id, 16)}, versão ${info.versao}.`);
      const entradas = [];
      for (;;) {
        const { entradas: pag } = await api(`/v1/log?desde=${entradas.length + 1}`);
        entradas.push(...pag);
        if (pag.length < 500) break;
      }
      const hashes = [];
      let quebras = 0;
      for (const [i, e] of entradas.entries()) {
        if (e.seq !== i + 1 || e.anterior !== (i ? hashes[i - 1] : null)) quebras++;
        hashes.push(await enderecoDe(e));
      }
      passo(quebras ? `A corrente está QUEBRADA em ${quebras} ponto(s): o registro foi alterado.` : `${num(entradas.length)} entradas no registro, cada uma apontando para a anterior: a corrente está inteira.`, quebras ? 'erro' : 'ok');
      desenharCorrente(corrente, entradas, hashes);

      const cab = info.cabeca;
      const sig = await conferirAssinatura(cab, info.id);
      const bate = cab.seq === 0 || hashes[cab.seq - 1] === cab.cabeca;
      if (sig === null) passo('Este navegador não confere assinaturas Ed25519; a ponta não pôde ser conferida.', 'aviso');
      else passo(sig && cab.no === info.id && bate ? `A ponta assinada pelo nó (posição ${num(cab.seq)}) confere com o registro servido.` : 'A ponta assinada NÃO confere com o registro servido.', sig && bate ? 'ok' : 'erro');
      ultimaCabeca = cab;

      const comparar = [...lerGuardadas().filter((c) => c.no === info.id), ...extra];
      for (const c of comparar) {
        const ok = (await conferirAssinatura(c, c.no)) !== false;
        if (c.no !== info.id) passo(`A ponta do arquivo é de outro nó (${curto(c.no)}).`, 'aviso');
        else if (!ok) passo('A ponta guardada tem assinatura inválida: o arquivo foi alterado.', 'erro');
        else if (c.seq > entradas.length) passo(`A ponta guardada (posição ${num(c.seq)}) é maior que o registro atual: o nó APAGOU entradas.`, 'erro');
        else if (c.seq > 0 && hashes[c.seq - 1] !== c.cabeca) passo(`O nó REESCREVEU o passado: a posição ${num(c.seq)} não é mais a que ele assinou em ${quando(c.momento)}.`, 'erro');
        else passo(`Comparado com a ponta de ${quando(c.momento)} (posição ${num(c.seq)}): nada do que havia foi mudado.`);
      }
      if (!comparar.length) passo('Ainda não há ponta guardada para comparar. Guarde a de hoje e volte outro dia.', 'aviso');

      if (objetos.checked) {
        const i = passo('Conferindo cada objeto pelo próprio código…', 'andando');
        let ruins = 0;
        for (const [k, e] of entradas.entries()) {
          try { const o = await api(`/v1/objetos/${e.objeto}`); if ((await enderecoDe(o)) !== e.objeto) ruins++; } catch { ruins++; }
          if (k % 25 === 0) { passos[i][0] = `Conferindo objetos: ${k + 1} de ${entradas.length}…`; saida.replaceChildren(...passos.map(([x, s]) => el('li', { class: `passo-${s}`, texto: x }))); }
        }
        passos[i] = [ruins ? `${ruins} objeto(s) não batem com o código ou não foram servidos.` : `Os ${num(entradas.length)} objetos batem com os seus códigos.`, ruins ? 'erro' : 'ok'];
        saida.replaceChildren(...passos.map(([x, s]) => el('li', { class: `passo-${s}`, texto: x })));
      }
      acoesPonta.hidden = false;
    } catch (e) {
      passo('A verificação parou: ' + e.message, 'erro');
    }
    botao.disabled = false;
  };

  const botao = el('button', { type: 'button', class: 'botao', texto: 'Verificar agora', onclick: () => rodar() });
  arquivo.addEventListener('change', async () => {
    try { const c = JSON.parse(await arquivo.files[0].text()); arquivo.value = ''; rodar([c]); } catch { saida.replaceChildren(aviso('Esse arquivo não é uma ponta assinada.', 'erro')); }
  });
  const acoesPonta = el('div', { class: 'acoes', hidden: true },
    el('button', { type: 'button', class: 'botao-secundario', texto: 'Guardar a ponta de hoje neste navegador', onclick: () => {
      const g = lerGuardadas();
      if (ultimaCabeca && !g.some((c) => c.assinatura === ultimaCabeca.assinatura)) { g.push(ultimaCabeca); localStorage.setItem(GUARDADAS, JSON.stringify(g.slice(-50))); }
      listarGuardadas();
    } }),
    el('button', { type: 'button', class: 'botao-secundario', texto: 'Baixar a ponta em arquivo', onclick: () => ultimaCabeca && baixarJson(`ponta-${ultimaCabeca.seq}.json`, ultimaCabeca) }));

  raiz.append(
    topoDePagina('Verificar o nó', 'O registro deste servidor é uma corrente: cada entrada aponta para a anterior, e o nó assina a ponta. Se ele apagar ou reescrever qualquer coisa, a corrente quebra ou deixa de bater com uma ponta que alguém guardou.'),
    el('div', { class: 'faixa' },
      el('div', { class: 'duas-colunas' },
        el('section', { class: 'painel painel-destaque' },
          el('h2', { texto: 'Conferir agora' }),
          el('p', { texto: 'A conta é feita no seu navegador, com o registro que o nó serve a qualquer pessoa.' }),
          el('p', {}, objetos, ' ', el('label', { for: 'v-objetos', texto: 'Conferir também cada objeto (mais lento)' })),
          el('div', { class: 'acoes' }, botao, el('label', { for: 'v-arquivo', class: 'botao-secundario', texto: 'Comparar com uma ponta em arquivo' }), arquivo),
          saida, acoesPonta),
        el('section', { class: 'painel' },
          el('h2', { texto: 'Pontas guardadas neste navegador' }),
          guardadas,
          el('p', { class: 'miudo', texto: 'Quanto mais pessoas guardam pontas em dias diferentes, mais difícil fica reescrever o passado sem ser notado. Para guardar fora do navegador, baixe em arquivo.' }))),
      corrente,
      el('section', { class: 'painel' },
        el('h2', { texto: 'Pela linha de comando' }),
        el('p', { texto: 'Quem preferir pode conferir com a ferramenta do projeto, que faz a mesma conta:' }),
        el('pre', { class: 'codigo', texto: `node bin/verificar-no.mjs ${location.origin} --guardar ponta.json\nnode bin/verificar-no.mjs ${location.origin} --comparar-com ponta.json` }))));
  listarGuardadas();
}

function desenharCorrente(raiz, entradas, hashes) {
  const ult = entradas.slice(-6), hs = hashes.slice(-6);
  if (!ult.length) { raiz.replaceChildren(el('p', { class: 'vazio', texto: 'O registro está vazio: este nó ainda não recebeu nenhum objeto.' })); return; }
  const larg = 150, g = svg('svg', { viewBox: `0 0 ${ult.length * (larg + 24)} 110`, class: 'corrente', role: 'img', 'aria-label': `As últimas ${ult.length} entradas do registro, encadeadas` });
  ult.forEach((e, i) => {
    const x = i * (larg + 24);
    g.append(svg('rect', { x, y: 10, width: larg, height: 84, rx: 6, class: i === ult.length - 1 ? 'elo elo-ponta' : 'elo' }));
    g.append(svg('text', { x: x + 12, y: 34, class: 'elo-titulo' }, `Posição ${e.seq}`));
    g.append(svg('text', { x: x + 12, y: 56, class: 'elo-texto' }, `aponta: ${e.anterior ? e.anterior.slice(0, 8) : 'início'}`));
    g.append(svg('text', { x: x + 12, y: 76, class: 'elo-texto' }, `código: ${hs[i].slice(0, 8)}`));
    if (i) g.append(svg('path', { d: `M${x - 24} 52 h24`, class: 'elo-ligacao' }));
  });
  raiz.replaceChildren(el('h2', { texto: 'As últimas entradas' }), el('div', { class: 'rolagem' }, g));
}
