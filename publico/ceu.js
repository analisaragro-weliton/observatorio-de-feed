// O céu do observatório: cada município do Brasil é uma luz, no lugar dele no mapa.
// Âmbar = falta aquele negócio; azul = tem de sobra; apagada = na média.
// A situação vem do nó (/v1/radar/brasil), com a mesma conta da análise da cidade.
import { el, api } from './comum.js';

const OESTE = -74.1, LESTE = -34.6, SUL = -33.9, NORTE = 5.4, K = Math.cos((14 * Math.PI) / 180);
const TEXTO = ['sem comparação', 'pouca oferta', 'na média', 'muita oferta', 'falta 40% ou mais'];
const RAIO = [1.15, 1.7, 2.6, 4.2]; // pelo tamanho da cidade
const quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let memoria = null;
const lerPontos = () => (memoria ||= fetch('/js/municipios-pontos.json').then((r) => { if (!r.ok) throw new Error('o mapa não veio'); return r.json(); }).catch((e) => { memoria = null; throw e; }));

// Halo desenhado uma vez e carimbado em cada luz: 1.000 gradientes por quadro travariam o celular.
function halo(cor) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), d = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  d.addColorStop(0, `rgba(${cor},0.75)`); d.addColorStop(0.35, `rgba(${cor},0.22)`); d.addColorStop(1, `rgba(${cor},0)`);
  g.fillStyle = d; g.fillRect(0, 0, 64, 64);
  return c;
}

export function criarCeu({ aoEscolher } = {}) {
  const tela = el('canvas', { class: 'ceu-tela', role: 'img', 'aria-label': 'Mapa do Brasil com uma luz por cidade' });
  const dica = el('p', { class: 'ceu-dica', hidden: true });
  const raiz = el('div', { class: 'ceu' }, tela, dica);
  const ctx = tela.getContext('2d'), ambar = halo('242,182,50'), folhaAntes = document.createElement('canvas'), folhaAgora = document.createElement('canvas');
  let cidades = [], xy = [], agora = '', antes = '', larg = 0, alto = 0, frente = 1, quadro = 0, sobre = -1, marcada = -1, idMarcado = '';

  function medir() {
    const r = raiz.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    if (!r.width || !r.height) return;
    larg = r.width; alto = r.height;
    tela.width = Math.round(larg * dpr); tela.height = Math.round(alto * dpr);
    const e = Math.min((larg - 24) / ((LESTE - OESTE) * K), (alto - 24) / (NORTE - SUL));
    const x0 = (larg - (LESTE - OESTE) * K * e) / 2, y0 = (alto - (NORTE - SUL) * e) / 2;
    xy = cidades.map((c) => [x0 + (c[2] - OESTE) * K * e, y0 + (NORTE - c[3]) * e]);
    folhas();
    desenhar();
  }

  // Cada situação é pintada uma vez numa folha à parte; a varredura só revela a nova
  // por cima da antiga, para não repintar 5.570 luzes a cada quadro no celular.
  function pintar(folha, estados) {
    folha.width = tela.width; folha.height = tela.height;
    const c = folha.getContext('2d'), dpr = tela.width / larg, escala = Math.max(0.75, Math.min(1.25, larg / 620));
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    // as acesas por último, para não ficarem embaixo das apagadas
    for (const [grupo, cor] of [['02', 'rgba(150,166,214,0.38)'], ['3', 'rgba(143,163,255,0.95)'], ['1', '#f2b632'], ['4', '#ffd37a']]) {
      for (let i = 0; i < xy.length; i++) {
        const s = estados[i] || '0';
        if (!grupo.includes(s)) continue;
        const [x, y] = xy[i], r = RAIO[cidades[i][4]] * escala;
        if (s === '1' || s === '4') {
          const h = r * (s === '4' ? 9 : 6);
          c.globalAlpha = s === '4' ? 0.95 : 0.6;
          c.drawImage(ambar, x - h / 2, y - h / 2, h, h);
          c.globalAlpha = 1;
        }
        c.fillStyle = cor;
        c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
      }
    }
  }
  function folhas() { pintar(folhaAntes, antes); pintar(folhaAgora, agora); }

  function desenhar() {
    const dpr = tela.width / larg, L = tela.width, A = tela.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0); // folhas em pixel inteiro: sem linha fantasma na borda
    ctx.clearRect(0, 0, L, A);
    if (!xy.length) return;
    const corte = Math.max(0, Math.min(L, Math.round(frente * (larg + 70) * dpr)));
    if (corte > 0) ctx.drawImage(folhaAgora, 0, 0, corte, A, 0, 0, corte, A);
    if (corte < L) ctx.drawImage(folhaAntes, corte, 0, L - corte, A, corte, 0, L - corte, A);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (frente < 1) {
      const f = frente * (larg + 70), g = ctx.createLinearGradient(f - 70, 0, f, 0);
      g.addColorStop(0, 'rgba(143,163,255,0)'); g.addColorStop(1, 'rgba(143,163,255,0.24)');
      ctx.fillStyle = g; ctx.fillRect(f - 70, 0, 70, alto);
    }
    for (const [i, cor] of [[marcada, '#ffffff'], [sobre, '#ffd37a']]) {
      if (i < 0 || !xy[i]) continue;
      ctx.strokeStyle = cor; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(xy[i][0], xy[i][1], RAIO[cidades[i][4]] + 6, 0, 7); ctx.stroke();
    }
    if (marcada >= 0 && xy[marcada]) {
      const [x, y] = xy[marcada], direita = x > larg * 0.62;
      ctx.font = '600 15px Bahnschrift, "DIN Alternate", system-ui, sans-serif'; ctx.textAlign = direita ? 'right' : 'left';
      ctx.lineWidth = 4; ctx.strokeStyle = '#0e1836'; ctx.strokeText(cidades[marcada][1], x + (direita ? -14 : 14), y + 5);
      ctx.fillStyle = '#ffffff'; ctx.fillText(cidades[marcada][1], x + (direita ? -14 : 14), y + 5);
    }
  }

  // A varredura passa de oeste a leste e acende as cidades: só quando o negócio muda.
  function varrer(ms) {
    cancelAnimationFrame(quadro);
    if (quieto() || !larg) { frente = 1; desenhar(); return; }
    const t0 = performance.now();
    const passo = (t) => { frente = Math.min(1, Math.max(0, t - t0) / ms); desenhar(); if (frente < 1) quadro = requestAnimationFrame(passo); };
    quadro = requestAnimationFrame(passo);
  }

  function perto(ev) {
    const r = tela.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    let melhor = -1, d = 16 * 16;
    for (let i = 0; i < xy.length; i++) { const q = (xy[i][0] - x) ** 2 + (xy[i][1] - y) ** 2; if (q < d) { d = q; melhor = i; } }
    return melhor;
  }
  function apontar(i, toque) {
    if (i === sobre) return;
    sobre = i; tela.classList.toggle('ceu-clicavel', i >= 0);
    dica.hidden = i < 0;
    if (i >= 0) {
      dica.replaceChildren(el('strong', { texto: cidades[i][1] }), ` ${TEXTO[+agora[i] || 0]}`, el('span', { texto: toque ? 'Toque de novo para analisar' : 'Clique para analisar' }));
      const l = dica.offsetWidth, [x, y] = xy[i];
      dica.style.transform = `translate(${Math.round(Math.max(4, Math.min(larg - l - 4, x - l / 2)))}px, ${Math.round(y > 90 ? y - dica.offsetHeight - 14 : y + 16)}px)`;
    }
    desenhar();
  }
  tela.addEventListener('pointermove', (ev) => { if (ev.pointerType !== 'touch') apontar(perto(ev)); });
  tela.addEventListener('pointerleave', (ev) => { if (ev.pointerType !== 'touch') apontar(-1); });
  tela.addEventListener('click', (ev) => {
    const i = perto(ev), toque = ev.pointerType === 'touch';
    if (toque && i !== sobre) { apontar(i, true); return; }
    if (i >= 0 && aoEscolher) aoEscolher(cidades[i][0]);
  });
  const tamanho = new ResizeObserver(medir);
  tamanho.observe(raiz);

  return {
    raiz,
    // Troca o negócio mostrado. Devolve { pouca, media, muita, ramo, mes }.
    async mostrar(ramo) {
      const pedido = (this.pedido = ramo);
      const [c, r] = await Promise.all([lerPontos(), api(`/v1/radar/brasil?ramo=${encodeURIComponent(ramo)}`)]);
      if (this.pedido !== pedido) return null; // já pediram outro
      const primeira = !cidades.length;
      cidades = c; antes = agora || '2'.repeat(c.length); agora = r.situacoes;
      if (primeira) { marcada = cidades.findIndex((x) => x[0] === idMarcado); frente = 0; medir(); } else if (larg) folhas();
      tela.setAttribute('aria-label', `Mapa do Brasil com uma luz por cidade. ${r.ramo.nome}: ${r.pouca} cidades com pouca oferta, ${r.media} na média e ${r.muita} com muita oferta.`);
      varrer(primeira ? 1700 : 800);
      return r;
    },
    // Pode ser chamado antes de os pontos chegarem: a marca aparece com eles.
    marcar(id) { idMarcado = id; marcada = cidades.findIndex((c) => c[0] === id); if (larg) desenhar(); },
    fechar() { cancelAnimationFrame(quadro); tamanho.disconnect(); },
  };
}

// A frase viva: "Falta [padaria] em 912 cidades", ligada ao céu.
export function fraseDoCeu(ceu, ramos, inicial, aoTrocar) {
  const escolha = el('select', { class: 'ceu-escolha', 'aria-label': 'Tipo de negócio' }, ...ramos.map((r) => el('option', { value: r.id, texto: r.nome })));
  const conta = el('strong', { class: 'ceu-conta', texto: '…' });
  const mostrar = async () => {
    try { const r = await ceu.mostrar(escolha.value); if (r) conta.textContent = r.pouca.toLocaleString('pt-BR'); } catch { conta.textContent = '—'; }
  };
  escolha.value = inicial;
  escolha.addEventListener('change', () => { mostrar(); aoTrocar?.(escolha.value); });
  return { raiz: el('p', { class: 'ceu-frase', 'aria-live': 'polite' }, 'Falta ', escolha, ' em ', conta, ' cidades'), escolha, mostrar };
}

export const legendaDoCeu = () => el('div', { class: 'ceu-legenda' },
  el('span', { class: 'ceu-leg ceu-leg-forte', texto: 'falta 40% ou mais' }), el('span', { class: 'ceu-leg ceu-leg-pouca', texto: 'pouca oferta' }),
  el('span', { class: 'ceu-leg ceu-leg-media', texto: 'na média' }), el('span', { class: 'ceu-leg ceu-leg-muita', texto: 'muita oferta' }));
