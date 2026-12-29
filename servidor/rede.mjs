// Radar de acesso às redes: guarda as doações do Espelho (só contagens) e soma por
// região: Brasil, estado e município. Uma região só mostra números com 5 ou mais
// pessoas; uma palavra só aparece numa região quando 5 ou mais pessoas de lá a têm.
// Quem doou vira um código (HMAC com o segredo do nó): conta de usuário ou, com o
// site aberto, um código aleatório guardado no navegador de quem doou.
import { lerEstado } from './ler-estado.mjs';
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHmac, randomBytes } from 'node:crypto';
import { PLATAFORMAS, TIPOS, CONTEUDOS, ASSUNTOS } from '../src/rede-resumo.mjs';

export const MINIMO = 5;
const UF = { 11: 'RO', 12: 'AC', 13: 'AM', 14: 'RR', 15: 'PA', 16: 'AP', 17: 'TO', 21: 'MA', 22: 'PI', 23: 'CE', 24: 'RN', 25: 'PB', 26: 'PE', 27: 'AL', 28: 'SE', 29: 'BA', 31: 'MG', 32: 'ES', 33: 'RJ', 35: 'SP', 41: 'PR', 42: 'SC', 43: 'RS', 50: 'MS', 51: 'MT', 52: 'GO', 53: 'DF' };
const COD_DA_UF = Object.fromEntries(Object.entries(UF).map(([c, u]) => [u, c]));
const PALAVRA = /^[\p{L}]{4,24}$/u;
const DOACOES_POR_IP_DIA = 5;

export function criarRede({ dir, agora = () => Date.now() }) {
  const raiz = join(dir, 'rede');
  mkdirSync(raiz, { recursive: true });
  const arqSeg = join(raiz, 'segredo');
  if (!existsSync(arqSeg)) writeFileSync(arqSeg, randomBytes(32).toString('hex'), { mode: 0o600 });
  const segredo = readFileSync(arqSeg, 'utf8').trim();
  const arq = join(raiz, 'doacoes.json');
  let doacoes;
  doacoes = lerEstado(arq, {});
  const gravar = () => { writeFileSync(arq + '.tmp', JSON.stringify(doacoes)); renameSync(arq + '.tmp', arq); };
  const porIp = new Map();

  function limpo(obj, chaves) {
    const o = {};
    if (obj == null) return o;
    if (typeof obj !== 'object' || Array.isArray(obj)) throw new Error('formato inválido');
    for (const [k, v] of Object.entries(obj)) {
      if (!chaves[k]) throw new Error(`campo não aceito: ${k}`);
      if (!Number.isInteger(v) || v < 0 || v > 1e6) throw new Error(`número inválido em ${k}`);
      if (v) o[k] = v;
    }
    return o;
  }

  function doar({ usuario, ip, corpo }) {
    const c = corpo || {};
    const extras = Object.keys(c).filter((k) => !['doador', 'municipio', 'mes', 'dias', 'plataformas', 'tipos', 'conteudos', 'assuntos', 'horas', 'palavras', 'meses'].includes(k));
    if (extras.length) return { status: 400, corpo: { erro: `campo não aceito: ${extras.join(', ')}` } };
    const id = String(c.municipio || '');
    if (!/^\d{7}$/.test(id) || !UF[id.slice(0, 2)]) return { status: 400, corpo: { erro: 'município inválido' } };
    if (!/^\d{4}-\d{2}$/.test(String(c.mes || ''))) return { status: 400, corpo: { erro: 'mês inválido' } };
    if (!usuario && !/^[0-9a-f]{32}$/.test(String(c.doador || ''))) return { status: 400, corpo: { erro: 'código de quem doa inválido' } };
    let d;
    try {
      const horas = c.horas == null ? Array(24).fill(0) : c.horas;
      if (!Array.isArray(horas) || horas.length !== 24 || !horas.every((x) => Number.isInteger(x) && x >= 0 && x <= 1e6)) throw new Error('horas inválidas');
      const palavras = c.palavras == null ? [] : c.palavras;
      if (!Array.isArray(palavras) || palavras.length > 30 || !palavras.every((w) => typeof w === 'string' && PALAVRA.test(w))) throw new Error('palavras inválidas');
      const meses = {};
      const mesesIn = c.meses == null ? {} : c.meses;
      if (typeof mesesIn !== 'object' || Array.isArray(mesesIn) || Object.keys(mesesIn).length > 36) throw new Error('meses inválidos');
      for (const [m, v] of Object.entries(mesesIn)) {
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m) || typeof v !== 'object' || v == null || Object.keys(v).some((k) => !['plataformas', 'tipos', 'conteudos', 'assuntos'].includes(k))) throw new Error('meses inválidos');
        meses[m] = { plataformas: limpo(v.plataformas, PLATAFORMAS), tipos: limpo(v.tipos, TIPOS), conteudos: limpo(v.conteudos, CONTEUDOS), assuntos: limpo(v.assuntos, ASSUNTOS) };
      }
      d = {
        meses,
        mun: id, mes: c.mes, dias: Math.max(1, Math.min(3650, parseInt(c.dias, 10) || 30)),
        plataformas: limpo(c.plataformas, PLATAFORMAS), tipos: limpo(c.tipos, TIPOS), conteudos: limpo(c.conteudos, CONTEUDOS), assuntos: limpo(c.assuntos, ASSUNTOS),
        horas, palavras: [...new Set(palavras.map((w) => w.toLowerCase()))], em: new Date(agora()).toISOString().slice(0, 10),
      };
    } catch (e) { return { status: 400, corpo: { erro: e.message } }; }
    const t = agora(), lista = (porIp.get(ip) || []).filter((x) => t - x < 864e5);
    if (ip && lista.length >= DOACOES_POR_IP_DIA) return { status: 429, corpo: { erro: 'muitas doações deste endereço hoje; tente amanhã' } };
    lista.push(t); porIp.set(ip, lista);
    if (porIp.size > 5000) for (const [k, l] of porIp) if (!l.some((x) => t - x < 864e5)) porIp.delete(k);
    const chave = createHmac('sha256', segredo).update(usuario ? `u|${usuario}` : `t|${c.doador}`).digest('hex').slice(0, 24);
    doacoes[chave] = d; // uma doação por pessoa: a última vale
    gravar();
    const naCidade = Object.values(doacoes).filter((x) => x.mun === id).length;
    return { status: 201, corpo: { ok: true, naCidade, minimo: MINIMO } };
  }

  // ---------- somas ----------
  // Cada pessoa pesa igual: médias de parcelas, não soma de eventos (quem usa muito não domina).
  function somar(lista) {
    const n = lista.length;
    if (n < MINIMO) return { pessoas: n };
    const porMes = (d, v) => (v / d.dias) * 30;
    const bloco = (campo, nomes) => Object.fromEntries(Object.keys(nomes).map((k) => {
      let usam = 0, mes = 0, parcela = 0, taxa = 0;
      for (const d of lista) {
        const v = d[campo][k] || 0, tot = Object.values(d[campo]).reduce((s, x) => s + x, 0);
        const acessos = Object.entries(d.tipos).filter(([t]) => t !== 'anuncio_visto').reduce((s, [, x]) => s + x, 0);
        if (v) usam++;
        mes += porMes(d, v);
        parcela += tot ? v / tot : 0;
        taxa += acessos ? Math.min(1, v / acessos) : 0; // de cada acesso da pessoa, quantos tocam no assunto
      }
      return [k, { pessoas: usam / n, porMes: mes / n, parcela: parcela / n, taxa: taxa / n }];
    }));
    const horas = Array(24).fill(0);
    for (const d of lista) { const tot = d.horas.reduce((s, x) => s + x, 0); if (tot) d.horas.forEach((v, h) => { horas[h] += v / tot / n; }); }
    const contaPalavras = new Map();
    for (const d of lista) for (const w of d.palavras) contaPalavras.set(w, (contaPalavras.get(w) || 0) + 1);
    const palavras = [...contaPalavras].filter(([, k]) => k >= MINIMO).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 40).map(([w, k]) => ({ palavra: w, pessoas: k / n }));
    return { pessoas: n, plataformas: bloco('plataformas', PLATAFORMAS), tipos: bloco('tipos', TIPOS), conteudos: bloco('conteudos', CONTEUDOS), assuntos: bloco('assuntos', ASSUNTOS), horas, palavras };
  }

  // Período: refaz cada doação só com os meses de "de" a "ate" (AAAA-MM). Quem não usou nada
  // no período sai da conta. Hora do dia e palavras não têm mês: valem do período todo da pessoa.
  function noPeriodo(lista, de, ate) {
    if (!de && !ate) return lista;
    const out = [];
    for (const d of lista) {
      const ms = Object.keys(d.meses || {}).filter((m) => (!de || m >= de) && (!ate || m <= ate));
      if (!ms.length) continue;
      const soma = { plataformas: {}, tipos: {}, conteudos: {}, assuntos: {} };
      for (const m of ms) for (const b of Object.keys(soma)) for (const [k, v] of Object.entries(d.meses[m][b])) soma[b][k] = (soma[b][k] || 0) + v;
      if (!Object.keys(soma.tipos).length) continue;
      out.push({ ...d, ...soma, dias: ms.length * 30 });
    }
    return out;
  }
  const mesesDe = (base) => [...new Set(Object.values(base).flatMap((d) => Object.keys(d.meses || {})))].sort();

  function regioes(base, nivel, uf, de, ate) {
    const lista = noPeriodo(Object.values(base), de, ate);
    if (nivel === 'uf') {
      const cod = COD_DA_UF[uf];
      const daUf = lista.filter((d) => d.mun.slice(0, 2) === cod);
      const porMun = {};
      for (const d of daUf) (porMun[d.mun] ||= []).push(d);
      return { nivel, uf, total: somar(daUf), regioes: Object.fromEntries(Object.entries(porMun).map(([m, l]) => [m, somar(l)])) };
    }
    const porUf = {};
    for (const d of lista) (porUf[UF[d.mun.slice(0, 2)]] ||= []).push(d);
    return { nivel: 'brasil', total: somar(lista), regioes: Object.fromEntries(Object.entries(porUf).map(([u, l]) => [u, somar(l)])) };
  }

  function palavra(base, q) {
    const w = String(q || '').trim().toLowerCase();
    if (!PALAVRA.test(w)) return { status: 400, corpo: { erro: 'escreva uma palavra só, com 4 a 24 letras' } };
    const lista = Object.values(base);
    // a palavra ou qualquer palavra que comece por ela ("agro" pega "agronomia", "agrotóxico")
    const tem = (d) => d.palavras.some((p) => p.startsWith(w));
    const conta = (l) => { const k = l.filter(tem).length; return k >= MINIMO ? { pessoas: k, parcela: k / l.length } : null; };
    // palavras que existem (5+ pessoas no Brasil): as que começam pelo termo primeiro, depois as mais comuns
    const freq = new Map();
    for (const d of lista) for (const p of d.palavras) freq.set(p, (freq.get(p) || 0) + 1);
    const validas = [...freq].filter(([, k]) => k >= MINIMO).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const parecidas = validas.filter(([p]) => p.startsWith(w)).map(([p]) => p);
    const sugestoes = [...new Set([...parecidas, ...validas.map(([p]) => p)])].slice(0, 12);
    const porUf = {}, porMun = {};
    for (const d of lista) { (porUf[UF[d.mun.slice(0, 2)]] ||= []).push(d); (porMun[d.mun] ||= []).push(d); }
    const ufs = Object.fromEntries(Object.entries(porUf).map(([u, l]) => [u, conta(l)]).filter(([, v]) => v));
    const municipios = Object.fromEntries(Object.entries(porMun).map(([m, l]) => [m, conta(l)]).filter(([, v]) => v));
    return { status: 200, corpo: { palavra: w, brasil: conta(lista), ufs, municipios, minimo: MINIMO, parecidas: parecidas.slice(0, 8), sugestoes } };
  }

  // Dados de exemplo, sorteados com semente fixa e marcados como exemplo: servem para ver a tela antes das doações.
  let exemplo = null;
  function baseExemplo() {
    if (exemplo) return exemplo;
    let s = 42;
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    const capitais = ['1100205', '1200401', '1302603', '1400100', '1501402', '1600303', '1721000', '2111300', '2211001', '2304400', '2408102', '2507507', '2611606', '2704302', '2800308', '2927408', '3106200', '3205309', '3304557', '3550308', '4106902', '4205407', '4314902', '5002704', '5103403', '5208707', '5300108', '2112803', '2105302', '5201405', '5201108'];
    const termos = ['eleição', 'lula', 'bolsonaro', 'emprego', 'vagas', 'receita', 'futebol', 'novela', 'dengue', 'aposta', 'igreja', 'concurso', 'previsão', 'soja', 'gado', 'chuva', 'empréstimo', 'música', 'agro', 'agronomia', 'agrotóxico', 'colheita', 'fazenda', 'trator'];
    exemplo = {};
    let i = 0;
    for (const mun of capitais) {
      const vies = rnd();
      for (let k = 0; k < 6 + Math.floor(rnd() * 20); k++) {
        const r = (a) => Math.floor(rnd() * a);
        exemplo[`ex${i++}`] = {
          mun, mes: '2026-11', dias: 30,
          plataformas: { youtube: r(600) + 50, google: r(400) + 20, instagram: r(500), tiktok: Math.floor(r(500) * vies), facebook: r(150), spotify: r(200) },
          tipos: { pesquisa: r(300) + 10, assistido: r(700) + 30, navegacao: r(400), ouvido: r(200), anuncio_visto: r(300) },
          conteudos: { redes: r(200), video: r(150), noticias: Math.floor(r(120) * (1 - vies)), compras: r(80), financas: r(40), governo: r(30), apostas: Math.floor(r(60) * vies), trabalho: r(90), outros: r(100) },
          assuntos: { politica: Math.floor(r(40) * (0.3 + vies)), saude: r(25), religiao: r(20), financas: r(30), emprego: r(25), familia: r(8) },
          horas: Array.from({ length: 24 }, (_, h) => Math.floor((h >= 7 && h <= 23 ? 30 : 4) * rnd() + (h >= 19 && h <= 22 ? 25 * vies : 0))),
          palavras: termos.filter((w) => rnd() < (/^(agro|soja|gado|colheita|fazenda|trator)/.test(w) ? (/^(5|17|21|15|11)/.test(mun) ? 0.7 : 0.15) : 0.45)), em: '2026-12-01',
        };
        // 24 meses (dez/2024 a nov/2026): política sobe perto da eleição de outubro de 2026, TikTok cresce
        const ex = exemplo[`ex${i - 1}`];
        ex.meses = {};
        for (let j = 0; j < 24; j++) {
          const m = `${2024 + Math.floor((11 + j) / 12)}-${String(((11 + j) % 12) + 1).padStart(2, '0')}`;
          const eleicao = /^2026-(0[89]|10)$/.test(m) ? 4 : /^2026-(0[67]|11)$/.test(m) ? 2 : 0.6;
          const parte = (v, peso = 1) => Math.round((v / 24) * peso * (0.6 + rnd() * 0.8));
          const bloco = (o, pesos = {}) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, parte(v, pesos[k] ?? 1)]).filter(([, v]) => v > 0));
          ex.meses[m] = {
            plataformas: bloco(ex.plataformas, { tiktok: 0.3 + (j / 24) * 1.4 }), tipos: bloco(ex.tipos),
            conteudos: bloco(ex.conteudos, { noticias: eleicao > 1 ? 1.8 : 1 }), assuntos: bloco(ex.assuntos, { politica: eleicao }),
          };
        }
      }
    }
    return exemplo;
  }

  async function rota(metodo, p, url, { usuario, ip, lerJson }) {
    const ex = url.searchParams.get('exemplo') === '1';
    const base = ex ? baseExemplo() : doacoes;
    if (metodo === 'POST' && p === '/v1/rede/doar') {
      let corpo;
      try { corpo = await lerJson(); } catch { return { status: 400, corpo: { erro: 'pedido inválido' } }; }
      return doar({ usuario, ip, corpo });
    }
    if (metodo === 'GET' && p === '/v1/rede/regioes') {
      const nivel = url.searchParams.get('nivel') === 'uf' ? 'uf' : 'brasil';
      const uf = String(url.searchParams.get('uf') || '').toUpperCase();
      if (nivel === 'uf' && !COD_DA_UF[uf]) return { status: 400, corpo: { erro: 'UF inválida' } };
      const mes = (v) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(v || '') ? v : null);
      const de = mes(url.searchParams.get('de')), ate = mes(url.searchParams.get('ate'));
      return { status: 200, corpo: { exemplo: ex, minimo: MINIMO, de, ate, meses: mesesDe(base), ...regioes(base, nivel, uf, de, ate) } };
    }
    if (metodo === 'GET' && p === '/v1/rede/palavra') {
      const r = palavra(base, url.searchParams.get('q'));
      if (r.status === 200) r.corpo.exemplo = ex;
      return r;
    }
    return null;
  }

  return { rota, doar, regioes: (n, u, de, ate) => regioes(doacoes, n, u, de, ate), palavra: (q) => palavra(doacoes, q) };
}
