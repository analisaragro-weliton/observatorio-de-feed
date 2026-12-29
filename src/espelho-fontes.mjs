// ESPELHO — leitores de cada formato de exportação.
// Reconhece o arquivo pelo CONTEÚDO, não pelo nome (as plataformas traduzem os
// nomes). Tudo em memória, no navegador; nada daqui sai do computador.
//
// Formato comum de evento: { t (ms), tipo, fonte, canal?, termo?, dominio?, titulo? }
//   tipo: assistido | pesquisa | pesquisa_youtube | navegacao | ouvido | anuncio_visto | curtida
//   fonte: youtube | google | chrome | navegador | tiktok | instagram | facebook | netflix | spotify | x
// Além dos eventos: anunciantes (quem diz ter seus dados) e interesses (o que a
// plataforma acha que você gosta), quando o arquivo traz.
import { lerArquivo as lerGoogleJson } from './espelho.mjs';

// ---------- datas ----------
const MESES = { jan: 0, fev: 1, feb: 1, mar: 2, abr: 3, apr: 3, mai: 4, may: 4, jun: 5, jul: 6, ago: 7, aug: 7, set: 8, sep: 8, out: 9, oct: 9, nov: 10, dez: 11, dec: 11 };

// Número: segundos, milissegundos ou microssegundos desde 1970.
export function deNumero(n) {
  n = Number(n);
  if (!Number.isFinite(n) || n <= 0) return NaN;
  if (n > 1e14) return n / 1000;
  if (n > 1e11) return n;
  return n * 1000;
}

// Texto: ISO; "AAAA-MM-DD HH:MM[:SS]" (utc=true quando a plataforma grava em UTC);
// "DD/MM/AAAA HH:MM" ou "MM/DD/AAAA h:mm AM" (ordem decidida pela coluna toda);
// "8 de dez. de 2026, 10:00:00" e "Dec 8, 2026, 10:00:00 AM" (Takeout em HTML).
export function deTexto(s, { utc = false, ordem = 'dmy' } = {}) {
  s = String(s ?? '').trim();
  if (!s) return NaN;
  if (/^\d{9,17}(\.\d+)?$/.test(s)) return deNumero(s);
  let m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(\.\d+)?\s*(Z|[+-]\d{2}:?\d{2}|UTC)?$/i.exec(s);
  if (m) {
    const [, a, me, d, h, mi, se = '0', fr = '', z] = m;
    const ms = fr ? Math.round(+fr * 1000) : 0;
    if (z || utc) return Date.UTC(+a, +me - 1, +d, +h, +mi, +se, ms) - (z && /^[+-]/.test(z) ? (z[0] === '-' ? -1 : 1) * (+z.slice(1, 3) * 60 + +z.slice(-2)) * 60e3 : 0);
    return new Date(+a, +me - 1, +d, +h, +mi, +se, ms).getTime();
  }
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return Date.parse(s);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM|a\.?m\.?|p\.?m\.?)?)?/i.exec(s);
  if (m) {
    let [, x, y, a, h = '0', mi = '0', se = '0', ap] = m;
    const [d, me] = ordem === 'mdy' ? [y, x] : [x, y];
    let hh = +h;
    if (ap) { const pm = /^p/i.test(ap); if (pm && hh < 12) hh += 12; if (!pm && hh === 12) hh = 0; }
    const ano = a.length === 2 ? 2000 + +a : +a;
    return new Date(ano, +me - 1, +d, hh, +mi, +se).getTime();
  }
  m = /(\d{1,2}) de (\w{3})\w*\.? de (\d{4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/i.exec(s);
  if (m && MESES[m[2].toLowerCase()] != null) return new Date(+m[3], MESES[m[2].toLowerCase()], +m[1], +m[4], +m[5], +(m[6] || 0)).getTime();
  m = /(\w{3})\w*\.? (\d{1,2}), (\d{4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i.exec(s);
  if (m && MESES[m[1].toLowerCase()] != null) {
    let hh = +m[4];
    if (m[7]) { const pm = /pm/i.test(m[7]); if (pm && hh < 12) hh += 12; if (!pm && hh === 12) hh = 0; }
    return new Date(+m[3], MESES[m[1].toLowerCase()], +m[2], hh, +m[5], +(m[6] || 0)).getTime();
  }
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : NaN;
}

// Decide DMY ou MDY olhando a coluna inteira.
function ordemDaColuna(valores) {
  let dmy = 0, mdy = 0, ampm = 0;
  for (const v of valores.slice(0, 2000)) {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/.exec(String(v).trim());
    if (!m) continue;
    if (+m[1] > 12) dmy++;
    if (+m[2] > 12) mdy++;
    if (/\b(AM|PM)\b/i.test(v)) ampm++;
  }
  return mdy > dmy || (dmy === 0 && ampm > 0) ? 'mdy' : 'dmy';
}

// ---------- utilidades ----------
export function dominioDe(url) {
  try {
    const u = new URL(String(url));
    if (!/^https?:$/.test(u.protocol)) return null;
    return u.hostname.replace(/^www\d?\./, '').toLowerCase();
  } catch { return null; }
}
const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ', apos: "'" };
const semTags = (h) => String(h).replace(/<[^>]*>/g, '').replace(/&(#?\w+);/g, (x, k) => ENTIDADES[k] ?? (k[0] === '#' ? String.fromCharCode(+k.slice(1)) : x)).replace(/\s+/g, ' ').trim();

// CSV com aspas, separador , ou ; ou tab, e BOM.
export function lerCsv(texto) {
  texto = texto.replace(/^﻿/, '');
  const primeira = texto.slice(0, texto.indexOf('\n') + 1 || texto.length);
  const sep = [',', ';', '\t'].sort((a, b) => primeira.split(b).length - primeira.split(a).length)[0];
  const linhas = [];
  let campo = '', linha = [], aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') aspas = false; else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      linha.push(campo); campo = '';
      if (linha.some((x) => x !== '')) linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}

// ---------- CSV: navegador (Edge, Chrome por extensão), Netflix ----------
function lerCsvConhecido(texto) {
  const linhas = lerCsv(texto);
  if (linhas.length < 2) return null;
  const cab = linhas[0].map((c) => c.trim().toLowerCase());
  const col = (re) => cab.findIndex((c) => re.test(c));
  const corpo = linhas.slice(1);

  // Netflix: ViewingActivity.csv
  if (col(/^profile name$/) >= 0 && col(/^start time$/) >= 0 && col(/^title$/) >= 0) {
    const iT = col(/^start time$/), iTit = col(/^title$/), iD = col(/^duration$/);
    const eventos = [];
    for (const l of corpo) {
      const t = deTexto(l[iT], { utc: true });
      if (!Number.isFinite(t)) continue;
      const titulo = l[iTit] || '';
      eventos.push({ t, tipo: 'assistido', fonte: 'netflix', canal: titulo.split(':')[0].trim(), titulo, duracao: l[iD] });
    }
    return { tipo: 'netflix', rotulo: 'Netflix: o que você assistiu', eventos };
  }

  // Histórico do navegador: precisa de uma coluna de endereço e uma de data.
  const iUrl = col(/^(url|navigatedtourl|endereço|endereco|link|page url|uri)$/) >= 0 ? col(/^(url|navigatedtourl|endereço|endereco|link|page url|uri)$/) : col(/url|endere/);
  if (iUrl < 0) return null;
  let iData = col(/^(datetime|date time|visit time|visittime|last visit time|lastvisittime|data e hora|data|date|time|timestamp|visited on|hora)$/);
  if (iData < 0) iData = col(/date|time|data|visit|hora/);
  const iHora = cab[iData] === 'date' || cab[iData] === 'data' ? col(/^(time|hora)$/) : -1;
  const iTit = col(/title|título|titulo|pagetitle/);
  if (iData < 0) return null;
  const ordem = ordemDaColuna(corpo.map((l) => l[iData]));
  const eventos = [];
  for (const l of corpo) {
    const bruto = iHora >= 0 ? `${l[iData]} ${l[iHora]}` : l[iData];
    const t = deTexto(bruto, { ordem });
    const dominio = dominioDe(l[iUrl]);
    if (!Number.isFinite(t) || !dominio) continue;
    eventos.push(...eventoDeEndereco(t, l[iUrl], dominio, iTit >= 0 ? l[iTit] : '', 'navegador'));
  }
  return { tipo: 'navegador', rotulo: 'Histórico do navegador', eventos };
}

// Um endereço visitado vira navegação, e também vídeo assistido ou pesquisa
// quando é o caso (o histórico do navegador guarda isso tudo).
function eventoDeEndereco(t, url, dominio, titulo, fonte) {
  const ev = [{ t, tipo: 'navegacao', fonte, dominio, titulo: titulo || '' }];
  try {
    const u = new URL(url);
    if (/(^|\.)youtube\.com$/.test(u.hostname) && u.pathname === '/watch') ev.push({ t, tipo: 'assistido', fonte: 'youtube', canal: null, titulo: String(titulo || '').replace(/ - YouTube$/, '') });
    else if (/(^|\.)youtube\.com$/.test(u.hostname) && u.pathname === '/results' && u.searchParams.get('search_query')) ev.push({ t, tipo: 'pesquisa_youtube', fonte: 'youtube', termo: u.searchParams.get('search_query') });
    else if (/(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com)$/.test(u.hostname) && /\/search/.test(u.pathname) && u.searchParams.get('q')) ev.push({ t, tipo: 'pesquisa', fonte: 'google', termo: u.searchParams.get('q') });
  } catch { /* endereço estranho: fica só a navegação */ }
  return ev;
}

// ---------- JSON ----------
function lerChromeTakeout(lista) {
  const eventos = [];
  for (const x of lista) {
    const t = deNumero(x.time_usec ?? x.timeUsec);
    const dominio = dominioDe(x.url);
    if (Number.isFinite(t) && dominio) eventos.push(...eventoDeEndereco(t, x.url, dominio, x.title, 'chrome'));
  }
  return eventos;
}

// "Minha atividade" além de YouTube e Pesquisa: Chrome, Discover, Anúncios…
function lerAtividadeCompleta(lista) {
  const eventos = [];
  for (const a of lista) {
    const t = Date.parse(a?.time);
    if (!Number.isFinite(t)) continue;
    const cab = String(a.header || ''), titulo = String(a.title || '');
    const detalhes = (a.details || []).map((d) => d.name).join(' ');
    if (/google ads|anúncio|anuncio|\bads\b/i.test(detalhes) || /^(viu um anúncio|saw an ad)/i.test(titulo)) {
      eventos.push({ t, tipo: 'anuncio_visto', fonte: /youtube/i.test(cab) ? 'youtube' : 'google', canal: a.subtitles?.[0]?.name || titulo.replace(/^\S+\s+/, '') });
      continue;
    }
    if (/^(visitou|visited)\s/i.test(titulo) && a.titleUrl) {
      const dominio = dominioDe(String(a.titleUrl).replace(/^https:\/\/www\.google\.com\/url\?q=/, '').split('&')[0]);
      if (dominio) eventos.push({ t, tipo: 'navegacao', fonte: /chrome/i.test(cab) ? 'chrome' : 'google', dominio, titulo: titulo.replace(/^(visitou|visited)\s+/i, '') });
    }
  }
  return eventos;
}

function lerSpotify(lista) {
  const eventos = [];
  for (const x of lista) {
    const t = x.ts ? Date.parse(x.ts) : deTexto(x.endTime, { utc: true });
    const artista = x.artistName || x.master_metadata_album_artist_name || x.episode_show_name;
    const ms = +(x.msPlayed ?? x.ms_played ?? 0);
    if (Number.isFinite(t) && artista && ms > 30e3) eventos.push({ t, tipo: 'ouvido', fonte: 'spotify', canal: artista, titulo: x.trackName || x.master_metadata_track_name || x.episode_name || '' });
  }
  return eventos;
}

// TikTok: user_data.json (as chaves mudaram de nome com o tempo; procura pelas listas).
function lerTikTok(j) {
  const eventos = [], interesses = [];
  const visitar = (o, chave = '') => {
    if (Array.isArray(o)) {
      for (const x of o) {
        if (!x || typeof x !== 'object') continue;
        const t = deTexto(x.Date ?? x.date, { utc: true });
        if (!Number.isFinite(t)) continue;
        if (/video ?list|browsing|watch/i.test(chave)) eventos.push({ t, tipo: 'assistido', fonte: 'tiktok', canal: null, titulo: '' });
        else if (/search/i.test(chave) && (x.SearchTerm || x.searchTerm)) eventos.push({ t, tipo: 'pesquisa', fonte: 'tiktok', termo: x.SearchTerm || x.searchTerm });
        else if (/like|favorite/i.test(chave)) eventos.push({ t, tipo: 'curtida', fonte: 'tiktok' });
      }
    } else if (o && typeof o === 'object') {
      for (const [k, v] of Object.entries(o)) {
        if (/interest/i.test(k) && Array.isArray(v)) for (const i of v) if (typeof i === 'string' || i?.name) interesses.push({ nome: i.name || i, fonte: 'tiktok' });
        visitar(v, k);
      }
    }
  };
  visitar(j);
  return { eventos, interesses };
}

// Meta (Instagram e Facebook): objetos com string_map_data / label_values.
// A chave de fora diz o que é: pesquisa, anúncio visto, post visto, tópico…
function lerMeta(j, nomeArquivo = '') {
  const eventos = [], anunciantes = [], interesses = [];
  const fonte = /facebook|fb_/i.test(nomeArquivo) || JSON.stringify(j).slice(0, 4000).includes('facebook') ? 'facebook' : 'instagram';
  const ctx = (k) => `${nomeArquivo} ${k}`.toLowerCase();
  const visitar = (o, chave = '') => {
    if (Array.isArray(o)) { for (const x of o) visitar(x, chave); return; }
    if (!o || typeof o !== 'object') return;
    const c = ctx(chave);
    if (o.string_map_data) {
      const campos = Object.fromEntries(Object.entries(o.string_map_data).map(([k, v]) => [k.toLowerCase(), v]));
      const tempo = Object.values(campos).map((v) => v?.timestamp).find((x) => x) || o.timestamp;
      const t = deNumero(tempo);
      const valor = (re) => Object.entries(campos).find(([k]) => re.test(k))?.[1]?.value;
      const autor = valor(/author|autor|nome de usuário|username|name|nome/);
      if (/topic|tópico|interest/.test(c)) { const n = valor(/name|nome/) || autor; if (n) interesses.push({ nome: n, fonte }); }
      else if (Number.isFinite(t) && /search|pesquis/.test(c)) { const termo = valor(/search|pesquisa|busca/) || autor; if (termo) eventos.push({ t, tipo: 'pesquisa', fonte, termo }); }
      else if (Number.isFinite(t) && /ads?_(seen|viewed)|anúncio|ads_viewed|ads_seen/.test(c)) eventos.push({ t, tipo: 'anuncio_visto', fonte, canal: autor || null });
      else if (Number.isFinite(t) && /posts?_(seen|viewed)|videos?_watched|reels|viewed|watched|visto/.test(c)) eventos.push({ t, tipo: 'assistido', fonte, canal: autor || null, titulo: '' });
      else if (Number.isFinite(t) && /like|curtid/.test(c)) eventos.push({ t, tipo: 'curtida', fonte, canal: autor || null });
      return;
    }
    if (o.label_values && /topic|interest|categor/.test(c)) {
      for (const lv of o.label_values) { if (lv.value) interesses.push({ nome: lv.value, fonte }); for (const v of lv.vec || []) if (v.value) interesses.push({ nome: v.value, fonte }); }
    }
    if (/advertis|anunciante|custom_audience|audiences/.test(c)) {
      if (typeof o.advertiser_name === 'string') anunciantes.push({ nome: o.advertiser_name, fonte });
      else if (o.title && typeof o.title === 'string' && !o.string_map_data) anunciantes.push({ nome: o.title, fonte });
    }
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === 'string' && /advertis|audience|anunciante/.test(ctx(k)) && /^[^\s].{1,80}$/.test(v) && !/^https?:/.test(v) && Array.isArray(o) === false && k !== 'title') continue;
      if (Array.isArray(v) && v.every((x) => typeof x === 'string') && /advertis|audience|anunciante/.test(ctx(k))) { for (const s of v) anunciantes.push({ nome: s, fonte }); continue; }
      visitar(v, /^\d+$/.test(k) ? chave : k);
    }
  };
  visitar(j);
  return { eventos, anunciantes, interesses };
}

// X (Twitter): arquivos .js "window.YTD.xxx.part0 = [ … ]".
function lerX(texto) {
  const j = JSON.parse(texto.replace(/^[^=[]*=\s*/, ''));
  const eventos = [], anunciantes = [], interesses = [];
  const visitar = (o, chave = '') => {
    if (Array.isArray(o)) { for (const x of o) visitar(x, chave); return; }
    if (!o || typeof o !== 'object') return;
    if (o.advertiserInfo?.advertiserName) {
      anunciantes.push({ nome: o.advertiserInfo.advertiserName, fonte: 'x' });
      const t = Date.parse(o.impressionTime);
      if (Number.isFinite(t)) eventos.push({ t, tipo: 'anuncio_visto', fonte: 'x', canal: o.advertiserInfo.advertiserName });
    }
    if (/interests/.test(chave) && Array.isArray(o.interests)) for (const i of o.interests) if (i?.name) interesses.push({ nome: i.name, fonte: 'x' });
    for (const [k, v] of Object.entries(o)) visitar(v, k);
  };
  visitar(j);
  return { tipo: 'x', rotulo: 'X (Twitter): anúncios e interesses', eventos, anunciantes, interesses };
}

// ---------- HTML do Takeout ("Minha atividade" em HTML) ----------
function lerAtividadeHtml(html) {
  const eventos = [];
  for (const bloco of html.split(/class="outer-cell/).slice(1)) {
    const produto = semTags((/mdl-typography--title">([\s\S]*?)<\/p>/.exec(bloco) || [])[1] || '');
    const corpo = (/content-cell[^"]*mdl-typography--body-1">([\s\S]*?)<\/div>/.exec(bloco) || [])[1];
    if (!corpo) continue;
    const partes = corpo.split(/<br\s*\/?>/i).map((p) => p.trim()).filter(Boolean);
    const t = deTexto(semTags(partes[partes.length - 1] || ''));
    if (!Number.isFinite(t)) continue;
    const links = [...corpo.matchAll(/<a href="([^"]+)">([\s\S]*?)<\/a>/g)].map((m) => ({ href: m[1].replace(/&amp;/g, '&'), texto: semTags(m[2]) }));
    const verbo = semTags(corpo.split('<a')[0]).toLowerCase();
    if (/assistiu|watched/.test(verbo) && links[0]) eventos.push({ t, tipo: 'assistido', fonte: 'youtube', titulo: links[0].texto, canal: links[1]?.texto || null });
    else if (/pesquisou|searched/.test(verbo) && links[0]) eventos.push({ t, tipo: /youtube/i.test(produto) ? 'pesquisa_youtube' : 'pesquisa', fonte: /youtube/i.test(produto) ? 'youtube' : 'google', termo: links[0].texto });
    else if (/visitou|visited/.test(verbo) && links[0]) {
      const alvo = links[0].href.replace(/^https:\/\/www\.google\.com\/url\?q=/, '').split('&')[0];
      const dominio = dominioDe(decodeURIComponent(alvo));
      if (dominio) eventos.push({ t, tipo: 'navegacao', fonte: /chrome/i.test(produto) ? 'chrome' : 'google', dominio, titulo: links[0].texto });
    }
  }
  return eventos;
}

// ---------- entrada única ----------
const juntar = (...listas) => listas.flat().filter(Boolean);

export function lerFonte(nome, texto) {
  const n = String(nome || '').toLowerCase();
  const t = texto.replace(/^﻿/, '');
  const inicio = t.trimStart().slice(0, 200);

  if (/^window\.YTD\./.test(inicio)) { try { return lerX(t); } catch { return { tipo: 'ilegivel' }; } }
  if (/^</.test(inicio) || n.endsWith('.html') || n.endsWith('.htm')) {
    const eventos = lerAtividadeHtml(t);
    return eventos.length ? { tipo: 'atividade_html', rotulo: 'Minha atividade do Google (HTML)', eventos } : { tipo: 'desconhecido' };
  }
  if (/^[[{]/.test(inicio)) {
    let j;
    try { j = JSON.parse(t); } catch { return { tipo: 'ilegivel' }; }
    if (Array.isArray(j) && j.length && (j[0].endTime || j[0].ms_played != null || j[0].msPlayed != null)) return { tipo: 'spotify', rotulo: 'Spotify: o que você ouviu', eventos: lerSpotify(j) };
    if (Array.isArray(j)) {
      const g = lerGoogleJson(t);
      const fontes = (e) => ({ ...e, fonte: e.fonte || (e.tipo === 'pesquisa' ? 'google' : 'youtube') });
      return { tipo: 'atividade', rotulo: 'Minha atividade do Google', eventos: juntar(g.eventos.map(fontes), lerAtividadeCompleta(j)) };
    }
    const chrome = j['Browser History'] || j.BrowserHistory || j['Histórico do navegador'];
    if (Array.isArray(chrome)) return { tipo: 'chrome', rotulo: 'Histórico do Chrome (Takeout)', eventos: lerChromeTakeout(chrome) };
    const g = lerGoogleJson(t);
    if (g.tipo === 'localizacao') return { ...g, rotulo: g.bruto ? `Histórico de localização (Records.json): ${g.pontos.toLocaleString('pt-BR')} pontos viraram paradas e trajetos` : 'Linha do tempo do Maps' };
    const bruto = t.slice(0, 20000);
    if (/"(Activity|Your Activity|Video Browsing History|Watch History)"/.test(bruto) || /tiktok/i.test(n)) {
      const r = lerTikTok(j);
      if (r.eventos.length || r.interesses.length) return { tipo: 'tiktok', rotulo: 'TikTok', ...r };
    }
    if (/string_map_data|label_values|advertis|custom_audiences|topics/.test(bruto)) {
      const r = lerMeta(j, n);
      if (r.eventos.length || r.anunciantes.length || r.interesses.length) return { tipo: r.eventos[0]?.fonte || r.anunciantes[0]?.fonte || r.interesses[0]?.fonte || 'instagram', rotulo: 'Instagram / Facebook', ...r };
    }
    return { tipo: 'desconhecido' };
  }
  const csv = lerCsvConhecido(t);
  if (csv) return csv;
  return { tipo: 'desconhecido' };
}

// ---------- ZIP (o pacote inteiro do Takeout, do TikTok, da Meta…) ----------
// Lê o índice do zip e descompacta só os arquivos de texto que interessam, com
// o DecompressionStream do próprio navegador. Nada é enviado.
const INTERESSA = /\.(json|csv|html?|js)$/i;
const IGNORA = /(\/|^)(media|photos|fotos|videos|stickers|messages|mensagens|inbox|google fotos|google photos|drive|gmail|mail|contacts|contatos|calendar|agenda|keep)\//i;
export const LIMITE_ARQUIVO_ZIP = 300 * 1024 * 1024;

export async function lerZip(arquivo, aoProgredir = () => {}) {
  const buf = new Uint8Array(await arquivo.arrayBuffer());
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let fimDir = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { fimDir = i; break; }
  if (fimDir < 0) throw new Error('não é um arquivo .zip válido');
  let total = dv.getUint16(fimDir + 10, true), pos = dv.getUint32(fimDir + 16, true);
  if (pos === 0xffffffff || total === 0xffff) { // ZIP64
    const loc = fimDir - 20;
    if (dv.getUint32(loc, true) !== 0x07064b50) throw new Error('zip64 sem localizador');
    const fim64 = Number(dv.getBigUint64(loc + 8, true));
    total = Number(dv.getBigUint64(fim64 + 32, true));
    pos = Number(dv.getBigUint64(fim64 + 48, true));
  }
  const dec = new TextDecoder('utf-8');
  const saida = [];
  for (let k = 0; k < total; k++) {
    if (dv.getUint32(pos, true) !== 0x02014b50) break;
    const metodo = dv.getUint16(pos + 10, true);
    let comprimido = dv.getUint32(pos + 20, true), tamanho = dv.getUint32(pos + 24, true);
    const nLen = dv.getUint16(pos + 28, true), xLen = dv.getUint16(pos + 30, true), cLen = dv.getUint16(pos + 32, true);
    let local = dv.getUint32(pos + 42, true);
    const nome = dec.decode(buf.subarray(pos + 46, pos + 46 + nLen));
    // campos ZIP64 no extra
    let x = pos + 46 + nLen;
    while (x < pos + 46 + nLen + xLen) {
      const id = dv.getUint16(x, true), sz = dv.getUint16(x + 2, true);
      if (id === 1) {
        let p = x + 4;
        if (tamanho === 0xffffffff) { tamanho = Number(dv.getBigUint64(p, true)); p += 8; }
        if (comprimido === 0xffffffff) { comprimido = Number(dv.getBigUint64(p, true)); p += 8; }
        if (local === 0xffffffff) { local = Number(dv.getBigUint64(p, true)); }
      }
      x += 4 + sz;
    }
    pos += 46 + nLen + xLen + cLen;
    if (nome.endsWith('/') || !INTERESSA.test(nome) || IGNORA.test(nome) || tamanho > LIMITE_ARQUIVO_ZIP) continue;
    const ini = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const dados = buf.subarray(ini, ini + comprimido);
    let bytes;
    if (metodo === 0) bytes = dados;
    else if (metodo === 8) bytes = new Uint8Array(await new Response(new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    else continue;
    saida.push({ nome, texto: dec.decode(bytes) });
    aoProgredir(nome, k + 1, total);
  }
  return saida;
}
