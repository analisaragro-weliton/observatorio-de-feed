// Peças comuns da página. Regra da casa: tudo que vem da rede é texto de
// terceiros e entra na página só por textContent, nunca como HTML.
import { canonico } from '/js/canonico-nucleo.mjs';

export { canonico };
export const $ = (sel, raiz = document) => raiz.querySelector(sel);
export const quantosDoaram = (n) => (!n ? 'ninguém doou' : n === 1 ? '1 pessoa doou' : `${num(n)} pessoas doaram`);
export const pct = (x) => (x == null || Number.isNaN(x) ? '—' : `${Math.round(x * 100)}%`);
export const num = (x, casas = 0) => (x == null ? '—' : x.toLocaleString('pt-BR', { maximumFractionDigits: casas }));
export const curto = (h, n = 10) => (h ? h.slice(0, n) + '…' : '');
export const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'medium', timeStyle: 'short' });

export function el(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'texto') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat()) if (f != null && f !== false) e.append(f);
  return e;
}

const SVG = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...filhos) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  for (const f of filhos.flat()) if (f != null) e.append(f);
  return e;
}

export async function api(caminho, opcoes) {
  const r = await fetch(caminho, opcoes);
  if (r.status === 401) { location.replace('/entrar'); throw new Error('sessão encerrada'); } // nó fechado: volta para entrar
  let corpo = null;
  try { corpo = await r.json(); } catch { /* sem corpo */ }
  if (!r.ok) {
    const e = new Error(corpo?.erros?.[0] || corpo?.erro || `o nó respondeu ${r.status}`);
    e.status = r.status; e.corpo = corpo;
    throw e;
  }
  return corpo;
}

export async function sha256(texto) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export const enderecoDe = (obj) => sha256(canonico(obj));

export function deB64url(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
export function paraB64url(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Ed25519 pelo WebCrypto. Navegador sem suporte: null (não conferiu), nunca true.
export async function conferirAssinatura(obj, chave) {
  try {
    const { assinatura, ...corpo } = obj;
    const k = await crypto.subtle.importKey('raw', deB64url(chave), { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'Ed25519' }, k, deB64url(assinatura), new TextEncoder().encode(canonico(corpo)));
  } catch {
    return null;
  }
}

export async function ed25519Disponivel() {
  try {
    await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']);
    return true;
  } catch {
    return false;
  }
}

// Mesmo formato de bin/chaves.mjs: { publica, privada } em base64url.
export async function gerarIdentidade() {
  const par = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', par.privateKey);
  return { publica: jwk.x, privada: jwk.d };
}

export async function assinar(obj, id) {
  const { assinatura, ...corpo } = obj;
  const k = await crypto.subtle.importKey('jwk', { kty: 'OKP', crv: 'Ed25519', x: id.publica, d: id.privada, ext: true }, { name: 'Ed25519' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'Ed25519' }, k, new TextEncoder().encode(canonico(corpo)));
  return { ...corpo, assinatura: paraB64url(sig) };
}

export function baixarJson(nome, dado) {
  const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(dado, null, 2)], { type: 'application/json' })), download: nome });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// Planilha para o Excel em português: ponto e vírgula, vírgula decimal e BOM para os acentos.
export function baixarCsv(nome, linhas) {
  const celula = (v) => {
    const t = typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? '');
    return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const texto = String.fromCharCode(0xfeff) + linhas.map((l) => l.map(celula).join(';')).join('\r\n');
  const a = el('a', { href: URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' })), download: nome });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export async function copiar(texto, botao) {
  try {
    await navigator.clipboard.writeText(texto);
    const antes = botao.textContent;
    botao.textContent = 'Copiado';
    setTimeout(() => { botao.textContent = antes; }, 1600);
  } catch {
    botao.textContent = 'Selecione e copie à mão';
  }
}

export function aviso(texto, tipo = 'info') {
  return el('p', { class: `aviso aviso-${tipo}`, role: tipo === 'erro' ? 'alert' : 'status', texto });
}

// ---------- gráficos (SVG, uma série por gráfico, tabela ao lado) ----------

// Colunas verticais: valores[i] com rótulos[i]. Uma cor só (a série é o título).
export function colunas(valores, rotulos, { altura = 150, unidade = '', destaque = null } = {}) {
  const max = Math.max(1, ...valores);
  const larg = 640, base = altura - 22, slot = larg / valores.length;
  const barra = Math.min(18, slot - 4);
  const g = svg('svg', { viewBox: `0 0 ${larg} ${altura}`, class: 'grafico', role: 'img', 'aria-label': 'gráfico de colunas; os valores estão na tabela abaixo' });
  for (const f of [0.5, 1]) {
    const y = base - (base - 8) * f;
    g.append(svg('line', { x1: 0, x2: larg, y1: y, y2: y, class: 'grade' }));
  }
  valores.forEach((v, i) => {
    const h = v ? Math.max(6, ((base - 8) * v) / max) : 0;
    const x = i * slot + (slot - barra) / 2;
    const grupo = svg('g', { class: 'marca' + (destaque === i ? ' destaque' : '') });
    grupo.append(svg('title', {}, `${rotulos[i]}: ${num(v)}${unidade}`));
    grupo.append(svg('rect', { x: i * slot, y: 0, width: slot, height: base, class: 'alvo' }));
    if (h) grupo.append(svg('path', { d: `M${x},${base} v${-(h - 4)} q0,-4 4,-4 h${barra - 8} q4,0 4,4 v${h - 4} z`, class: 'barra' }));
    g.append(grupo);
    if (i % Math.ceil(valores.length / 12) === 0) g.append(svg('text', { x: i * slot + slot / 2, y: altura - 6, class: 'eixo', 'text-anchor': 'middle' }, rotulos[i]));
  });
  g.append(svg('line', { x1: 0, x2: larg, y1: base, y2: base, class: 'base' }));
  return g;
}

// Largura por CSSOM, não por atributo style: a CSP da página bloqueia estilo
// em atributo, e isso é de propósito.
function larguraDe(e, fracao) { e.style.width = `${(fracao * 100).toFixed(2)}%`; return e; }

// Barras horizontais com rótulo à esquerda e valor na ponta.
export function barras(itens, { formato = (v) => num(v), total = null } = {}) {
  const max = Math.max(1e-9, ...itens.map((i) => i.valor));
  const lista = el('div', { class: 'barras', role: 'list' });
  for (const it of itens) {
    const fracao = it.valor / max;
    lista.append(el('div', { class: 'barras-linha', role: 'listitem', title: `${it.rotulo}: ${formato(it.valor)}` },
      el('span', { class: 'barras-rotulo', texto: it.rotulo }),
      el('span', { class: 'barras-trilho' }, larguraDe(el('span', { class: 'barras-barra' }), fracao)),
      el('span', { class: 'barras-valor', texto: formato(it.valor) + (total ? ` (${pct(it.valor / total)})` : '') })));
  }
  return lista;
}

export function tabela(cab, linhas, legenda) {
  const t = el('table');
  if (legenda) t.append(el('caption', { texto: legenda }));
  const h = t.createTHead().insertRow();
  for (const c of cab) h.append(el('th', { scope: 'col', texto: c }));
  const b = t.createTBody();
  for (const l of linhas) { const r = b.insertRow(); for (const c of l) r.insertCell().append(c instanceof Node ? c : document.createTextNode(String(c))); }
  return el('div', { class: 'rolagem' }, t); // tabela larga rola sozinha no celular
}

export const verTabela = (t) => el('details', { class: 'ver-tabela' }, el('summary', { texto: 'Ver em tabela' }), t);
