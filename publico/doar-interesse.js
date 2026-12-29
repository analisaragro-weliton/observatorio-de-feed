// Doação de interesse local: a ÚNICA parte do Espelho que fala com o nó, e só
// depois de a pessoa escolher a cidade, ver exatamente o que vai sair e clicar.
// Sai só contagem por ramo de negócio (pesquisas, sites, anúncios) e a cidade
// que a própria pessoa escolheu. Nenhum termo, horário, site ou coordenada.
import { el, num, api, quantosDoaram } from './comum.js';
import { RAMOS, resumirInteresse } from '/js/radar-ramos.mjs';
import { resumirRede, palavrasDe, PLATAFORMAS, TIPOS, CONTEUDOS, ASSUNTOS } from '/js/rede-resumo.mjs';

// Com o site aberto, quem doa é um código aleatório deste navegador (sem conta). Doar de
// novo do mesmo navegador substitui a doação anterior.
function codigoDoador() {
  let c = localStorage.getItem('doador');
  if (!/^[0-9a-f]{32}$/.test(c || '')) { c = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem('doador', c); }
  return c;
}

const UFS = 'AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO'.split(' ');

export function blocoDoacao(eventos, dias) {
  const resumo = resumirInteresse(eventos, dias);
  const nomes = Object.fromEntries(RAMOS.map((r) => [r.id, r.nome]));
  const linhas = Object.entries(resumo.ramos).sort((a, b) => (b[1].pesquisas + b[1].visitas) - (a[1].pesquisas + a[1].visitas));
  const uf = el('select', { id: 'doar-uf' }, el('option', { value: '', texto: 'UF' }), ...UFS.map((u) => el('option', { value: u, texto: u })));
  const cidade = el('select', { id: 'doar-cidade', disabled: true }, el('option', { value: '', texto: 'Escolha a UF primeiro' }));
  const aceite = el('input', { type: 'checkbox', id: 'doar-aceite' });
  const msg = el('p', { class: 'miudo', 'aria-live': 'polite' });
  const previa = el('pre', { class: 'previa-doacao' });
  const botao = el('button', { type: 'button', class: 'botao', disabled: true, texto: 'Doar este resumo' });
  const corpo = () => ({ municipio: cidade.value, mes: new Date().toISOString().slice(0, 7), dias: resumo.dias, ramos: resumo.ramos });
  const corpoEnviado = () => ({ ...corpo(), doador: codigoDoador() });
  const atualizar = () => { previa.textContent = JSON.stringify(corpo(), null, 2); botao.disabled = !(cidade.value && aceite.checked && linhas.length); };

  uf.addEventListener('change', async () => {
    cidade.disabled = true;
    cidade.replaceChildren(el('option', { value: '', texto: 'Carregando…' }));
    if (!uf.value) return;
    try {
      const r = await api(`/v1/radar/municipios?uf=${uf.value}`);
      cidade.replaceChildren(el('option', { value: '', texto: 'Escolha a cidade' }), ...r.municipios.map((m) => el('option', { value: m.id, texto: m.nome })));
      cidade.disabled = false;
    } catch (e) { msg.textContent = e.message; }
    atualizar();
  });
  cidade.addEventListener('change', atualizar);
  aceite.addEventListener('change', atualizar);
  botao.addEventListener('click', async () => {
    botao.disabled = true;
    try {
      const r = await api('/v1/radar/interesse', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpoEnviado()) });
      msg.textContent = `Doado. Nesta cidade, ${quantosDoaram(r.doadoresNaCidade)}; o Radar mostra o interesse local a partir de ${r.minimo}.`;
    } catch (e) { msg.textContent = `Não foi: ${e.message}`; botao.disabled = false; }
  });
  atualizar();

  return el('section', { class: 'painel painel-doacao' },
    el('h2', { texto: 'Doar o seu interesse local para o Radar' }),
    el('p', { texto: 'Opcional. O Radar de oportunidades mostra o que as pessoas de uma cidade procuram, somando doações como esta. Sai daqui só a contagem abaixo e a cidade que você escolher: nenhuma pesquisa, nenhum site, nenhum horário e nenhuma localização.' }),
    linhas.length
      ? el('table', { class: 'tabela' }, el('thead', {}, el('tr', {}, ...['Ramo', 'Pesquisas', 'Visitas a sites', 'Anúncios'].map((t) => el('th', { texto: t })))),
        el('tbody', {}, ...linhas.map(([r, v]) => el('tr', {}, el('td', { texto: nomes[r] }), el('td', { texto: num(v.pesquisas) }), el('td', { texto: num(v.visitas) }), el('td', { texto: num(v.anuncios) })))))
      : el('p', { class: 'miudo', texto: 'Nenhum ramo de negócio apareceu nos seus dados; não há o que doar.' }),
    el('div', { class: 'doar-campos' }, el('label', {}, 'Estado ', uf), el('label', {}, 'Cidade ', cidade)),
    el('details', {}, el('summary', { texto: 'Ver exatamente o que será enviado' }), previa),
    el('label', { class: 'doar-aceite' }, aceite, ' Entendo que esta contagem fica guardada no nó do observatório, somada às de outras pessoas, e que só aparece quando 5 ou mais pessoas da cidade doaram.'),
    el('div', { class: 'acoes' }, botao), msg);
}

// ---------- doação para o Radar de acesso às redes ----------
export function blocoDoacaoRede(eventos, dias) {
  const resumo = resumirRede(eventos, dias);
  const todas = palavrasDe(eventos);
  const escolhidas = new Set();
  const uf = el('select', { id: 'rede-doar-uf' }, el('option', { value: '', texto: 'UF' }), ...UFS.map((u) => el('option', { value: u, texto: u })));
  const cidade = el('select', { id: 'rede-doar-cidade', disabled: true }, el('option', { value: '', texto: 'Escolha a UF primeiro' }));
  const aceite = el('input', { type: 'checkbox', id: 'rede-doar-aceite' });
  const msg = el('p', { class: 'miudo', 'aria-live': 'polite' });
  const previa = el('pre', { class: 'previa-doacao' });
  const botao = el('button', { type: 'button', class: 'botao', disabled: true, texto: 'Doar este resumo' });
  const corpo = () => ({ municipio: cidade.value, mes: new Date().toISOString().slice(0, 7), ...resumo, palavras: [...escolhidas] });
  const atualizar = () => { previa.textContent = JSON.stringify(corpo(), null, 2); botao.disabled = !(cidade.value && aceite.checked && Object.keys(resumo.tipos).length); };
  const chips = el('div', { class: 'rede-chips' }, ...todas.map((w) => {
    const b = el('button', { type: 'button', class: 'etiqueta etiqueta-escolha', 'aria-pressed': 'false', texto: w });
    b.addEventListener('click', () => { const on = !escolhidas.has(w); on ? escolhidas.add(w) : escolhidas.delete(w); b.setAttribute('aria-pressed', String(on)); atualizar(); });
    return b;
  }));
  uf.addEventListener('change', async () => {
    cidade.disabled = true;
    cidade.replaceChildren(el('option', { value: '', texto: 'Carregando…' }));
    if (!uf.value) return;
    try {
      const r = await api(`/v1/radar/municipios?uf=${uf.value}`);
      cidade.replaceChildren(el('option', { value: '', texto: 'Escolha a cidade' }), ...r.municipios.map((m) => el('option', { value: m.id, texto: m.nome })));
      cidade.disabled = false;
    } catch (e) { msg.textContent = e.message; }
    atualizar();
  });
  cidade.addEventListener('change', atualizar);
  aceite.addEventListener('change', atualizar);
  botao.addEventListener('click', async () => {
    botao.disabled = true;
    try {
      const r = await api('/v1/rede/doar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...corpo(), doador: codigoDoador() }) });
      msg.replaceChildren(`Doado. Na sua cidade, ${quantosDoaram(r.naCidade)}; ela aparece no mapa a partir de ${r.minimo}. `, el('a', { href: '#/rede', texto: 'Ver o Radar de acesso' }));
    } catch (e) { msg.textContent = `Não foi: ${e.message}`; botao.disabled = false; }
  });
  atualizar();
  const linha = (nomes, obj) => Object.entries(obj).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${nomes[k]} ${num(v)}`).join(', ') || 'nada';
  return el('section', { class: 'painel painel-doacao' },
    el('h2', { texto: 'Doar seus hábitos para o Radar de acesso às redes' }),
    el('p', { texto: 'Opcional. O Radar de acesso mostra, por estado e cidade, em que plataforma as pessoas estão, de que jeito usam e que assuntos procuram. Sai daqui só a contagem abaixo e a cidade que você escolher: nenhum site, nenhum vídeo, nenhum horário exato. As palavras só saem se você marcar uma a uma.' }),
    el('ul', { class: 'rede-resumo' },
      el('li', { texto: `Plataformas: ${linha(PLATAFORMAS, resumo.plataformas)}` }),
      el('li', { texto: `Tipo de acesso: ${linha(TIPOS, resumo.tipos)}` }),
      el('li', { texto: `Conteúdo dos sites: ${linha(CONTEUDOS, resumo.conteudos)}` }),
      el('li', { texto: `Assuntos: ${linha(ASSUNTOS, resumo.assuntos)}` }),
      el('li', { texto: 'Hora do dia: quantos registros em cada uma das 24 horas.' })),
    todas.length ? el('div', {}, el('h3', { texto: 'Palavras das suas pesquisas (opcional)' }),
      el('p', { class: 'miudo', texto: 'Marque só as que quiser doar. Uma palavra só aparece num lugar quando 5 ou mais pessoas de lá a doaram.' }), chips) : null,
    el('div', { class: 'doar-campos' }, el('label', {}, 'Estado ', uf), el('label', {}, 'Cidade ', cidade)),
    el('details', {}, el('summary', { texto: 'Ver exatamente o que será enviado' }), previa),
    el('label', { class: 'doar-aceite' }, aceite, ' Entendo que esta contagem fica guardada no nó do observatório, somada às de outras pessoas, e só aparece num lugar com 5 ou mais pessoas. Doar de novo deste navegador substitui a doação anterior.'),
    el('div', { class: 'acoes' }, botao), msg);
}
