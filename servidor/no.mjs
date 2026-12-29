// Um nó da rede: API aberta sobre o depósito, e sincronização com os pares.
// Sem dependências: só node:http e fetch.

import { createServer } from 'node:http';
import { Deposito } from './deposito.mjs';
import { enderecoDe } from '../src/canonico.mjs';
import { espectro } from '../src/espectro.mjs';
import { zipDaExtensao } from './zip-extensao.mjs';
import { calcularResultados } from '../src/relatorio.mjs';
import { HASH } from '../src/objetos.mjs';
import { conferirRelatorio, metodologiaLocal } from '../src/metodologia.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { criarPorteiro } from './acesso.mjs';
import { createHash } from 'node:crypto';
import { criarRadar } from './radar.mjs';
import { criarCotas } from './cotas.mjs';
import { criarRede } from './rede.mjs';

// Página pública: arquivos servidos por lista fechada, nunca por caminho livre.
const PUBLICOS = {
  '/': ['../publico/index.html', 'text/html; charset=utf-8'],
  '/entrar': ['../publico/entrar.html', 'text/html; charset=utf-8'],
  '/entrar.js': ['../publico/entrar.js', 'text/javascript; charset=utf-8'],
  '/observatorio.css': ['../publico/observatorio.css', 'text/css; charset=utf-8'],
  '/app.js': ['../publico/app.js', 'text/javascript; charset=utf-8'],
  '/comum.js': ['../publico/comum.js', 'text/javascript; charset=utf-8'],
  '/paginas.js': ['../publico/paginas.js', 'text/javascript; charset=utf-8'],
  '/espelho.js': ['../publico/espelho.js', 'text/javascript; charset=utf-8'],
  '/rodadas.js': ['../publico/rodadas.js', 'text/javascript; charset=utf-8'],
  '/notas.js': ['../publico/notas.js', 'text/javascript; charset=utf-8'],
  '/verificar.js': ['../publico/verificar.js', 'text/javascript; charset=utf-8'],
  '/js/analise.mjs': ['../src/analise.mjs', 'text/javascript; charset=utf-8'],
  '/js/convite.mjs': ['../src/convite.mjs', 'text/javascript; charset=utf-8'],
  '/js/validar-nucleo.mjs': ['../src/validar-nucleo.mjs', 'text/javascript; charset=utf-8'],
  '/js/relatorio.mjs': ['../src/relatorio.mjs', 'text/javascript; charset=utf-8'],
  '/js/canonico-nucleo.mjs': ['../src/canonico-nucleo.mjs', 'text/javascript; charset=utf-8'],
  '/js/espelho.mjs': ['../src/espelho.mjs', 'text/javascript; charset=utf-8'],
  '/js/espelho-fontes.mjs': ['../src/espelho-fontes.mjs', 'text/javascript; charset=utf-8'],
  '/js/espelho-perfil.mjs': ['../src/espelho-perfil.mjs', 'text/javascript; charset=utf-8'],
  '/js/espelho-periodo.mjs': ['../src/espelho-periodo.mjs', 'text/javascript; charset=utf-8'],
  '/js/radar-ramos.mjs': ['../src/radar-ramos.mjs', 'text/javascript; charset=utf-8'],
  '/js/radar-mapa.mjs': ['../src/radar-mapa.mjs', 'text/javascript; charset=utf-8'],
  '/ceu.js': ['../publico/ceu.js', 'text/javascript; charset=utf-8'],
  '/js/municipios-pontos.json': ['../src/municipios-pontos.json', 'application/json; charset=utf-8'],
  '/radar.js': ['../publico/radar.js', 'text/javascript; charset=utf-8'],
  '/doar-interesse.js': ['../publico/doar-interesse.js', 'text/javascript; charset=utf-8'],
  '/acesso.js': ['../publico/acesso.js', 'text/javascript; charset=utf-8'],
  '/rede.js': ['../publico/rede.js', 'text/javascript; charset=utf-8'],
  '/observatorio-extensao.zip': [() => zipDaExtensao().zip, 'application/zip'],
  '/js/rede-resumo.mjs': ['../src/rede-resumo.mjs', 'text/javascript; charset=utf-8'],
};
// Com o acesso fechado, só isto abre sem sessão: a tela de entrar e o estilo dela.
const LIVRES = new Set(['/entrar', '/entrar.js', '/observatorio.css']);
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

// Com ETag, quem volta ao site só baixa de novo o que mudou.
function servirArquivo(res, [rel, tipo], extra = {}, conhecido = '') {
  let corpo;
  try { corpo = typeof rel === 'function' ? rel() : readFileSync(new URL(rel, import.meta.url)); } catch { res.writeHead(404); return res.end(); }
  const etag = `"${createHash('sha256').update(corpo).digest('base64url').slice(0, 22)}"`;
  const igual = conhecido.split(',').some((x) => x.trim().replace(/^W\//, '') === etag);
  res.writeHead(igual ? 304 : 200, {
    etag,
    'content-type': tipo,
    'content-security-policy': CSP,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'cache-control': 'no-cache',
    ...extra,
  });
  res.end(igual ? undefined : corpo);
}

export const VERSAO = '0.7.2';
const LIMITE_CORPO = 1024 * 1024;
const LIMITE_LOG = 500;
const POSTS_POR_MINUTO = 20;

function responder(res, status, corpo, extra = {}) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    // Aberto: API pública, sem cookie. Fechado: nada de outra origem.
    ...(res.fechado ? {} : { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type' }),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...extra,
  });
  res.end(JSON.stringify(corpo));
}

function lerCorpo(req) {
  return new Promise((ok, falha) => {
    let n = 0; const partes = [];
    req.on('data', (c) => {
      n += c.length;
      if (n > LIMITE_CORPO) { falha(Object.assign(new Error('corpo maior que 1 MB'), { status: 413 })); req.destroy(); }
      else partes.push(c);
    });
    req.on('end', () => ok(Buffer.concat(partes).toString('utf8')));
    req.on('error', falha);
  });
}

// acesso: 'aberto' (padrão, rede pública) ou 'fechado' (só com conta ou chave).
// chavesPares: { 'https://par': 'obs_…' } para puxar de um par fechado.
export function criarNo({ dir, pares = [], confiarProxy = false, agora, acesso = 'aberto', chavesPares = {}, agoraAcesso, registrar, buscarFora } = {}) {
  const dep = new Deposito(dir, { agora });
  const fechado = acesso === 'fechado';
  const porteiro = fechado ? criarPorteiro({ dir, agora: agoraAcesso, registrar }) : null;
  const radar = criarRadar({ dir, buscar: buscarFora || fetch, registrar: registrar || console.log });
  // Site aberto: o Radar tem cota (5 cidades pelo IP, +5 com e-mail, depois Pix). Fechado: sem cota.
  const rede = criarRede({ dir, agora });
  const cotas = fechado ? null : criarCotas({ dir, buscar: buscarFora || fetch, agora, registrar: registrar || console.log });
  if (cotas) setInterval(() => cotas.reconciliarPix().catch(() => {}), 60e3).unref();
  // Contato e Pix são de quem mantém este nó: moram na pasta de dados (contato/), nunca no
  // código, para ninguém copiar o projeto e receber (ou mandar) dinheiro na conta errada.
  const lerContato = () => {
    let c;
    try { c = JSON.parse(readFileSync(join(dir, 'contato', 'contato.json'), 'utf8')); } catch { return {}; }
    const texto = (v) => (typeof v === 'string' && v.length <= 600 ? v : undefined);
    const pix = c.pix && texto(c.pix.codigo) ? { codigo: texto(c.pix.codigo), chave: texto(c.pix.chave), instituicao: texto(c.pix.instituicao) } : undefined;
    return { email: texto(c.email), titular: texto(c.titular), pix };
  };
  const COOKIE_PASSE = confiarProxy ? '__Host-passe' : 'passe';
  const passeDe = (req) => {
    for (const parte of String(req.headers.cookie || '').split(';')) { const [k, ...v] = parte.trim().split('='); if (k === COOKIE_PASSE) return v.join('='); }
    return null;
  };
  const COOKIE = confiarProxy ? '__Host-sessao' : 'sessao';
  const atributosCookie = `Path=/; HttpOnly; SameSite=Strict${confiarProxy ? '; Secure' : ''}`;
  const cookieDe = (req) => {
    for (const parte of String(req.headers.cookie || '').split(';')) {
      const [k, ...v] = parte.trim().split('=');
      if (k === COOKIE) return v.join('=');
    }
    return null;
  };
  let estadoPares = {};
  function definirPares(lista) {
    pares = [...lista];
    estadoPares = Object.fromEntries(pares.map((p) => [p, estadoPares[p] || { ultimoContato: null, ultimoErro: null }]));
  }
  definirPares(pares);
  const posts = new Map(); // ip → instantes

  // IP do cliente. X-Real-IP só vale quando a conexão vem do nginx da própria
  // máquina; de fora, o cabeçalho é forjável e não é lido.
  function ipDe(req) {
    const r = req.socket.remoteAddress || '';
    const local = r === '127.0.0.1' || r === '::1' || r === '::ffff:127.0.0.1';
    return confiarProxy && local && req.headers['x-real-ip'] ? String(req.headers['x-real-ip']) : r;
  }

  // O navegador manda Origin em todo POST; tem de ser este mesmo site.
  function mesmaOrigem(req) {
    try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; }
  }

  function permitirPost(ip) {
    const agoraMs = Date.now();
    const lista = (posts.get(ip) || []).filter((t) => agoraMs - t < 60e3);
    if (lista.length >= POSTS_POR_MINUTO) return false;
    lista.push(agoraMs); posts.set(ip, lista);
    if (posts.size > 5000) for (const [k, v] of posts) if (!v.some((t) => agoraMs - t < 60e3)) posts.delete(k);
    return true;
  }

  function notasDoAlvo(tipo, valor) {
    const avaliacoes = dep.todos('avaliacao').map(([, a]) => a);
    const notas = dep.todos('nota');
    const revisada = new Map(); // hash → hash da versão seguinte
    for (const [h, n] of notas) if (n.anterior) revisada.set(n.anterior, h);
    return notas
      .filter(([, n]) => n.alvo.tipo === tipo && n.alvo.valor === valor)
      .map(([h, n]) => ({ hash: h, nota: n, vigente: !revisada.has(h), revisadaPor: revisada.get(h) || null, espectro: espectro(n, h, avaliacoes) }));
  }

  async function rota(req, res) {
    const url = new URL(req.url, 'http://no');
    const p = url.pathname;

    // HEAD responde igual ao GET, só sem corpo (o Node não envia corpo em HEAD).
    // Monitor de site costuma usar HEAD; antes dava 404 e parecia queda.
    const metodo = req.method === 'HEAD' ? 'GET' : req.method;
    res.fechado = fechado;
    let quem = null; // usuário da sessão, quando o nó é fechado
    if (metodo === 'OPTIONS') return responder(res, 204, {});

    if (fechado) {
      const seguranca = confiarProxy ? { 'strict-transport-security': 'max-age=31536000' } : {};
      if (metodo === 'POST' && p === '/v1/sessao') {
        if (!mesmaOrigem(req)) return responder(res, 403, { erro: 'origem não permitida' });
        let dados;
        try { dados = JSON.parse(await lerCorpo(req)); } catch { return responder(res, 400, { erro: 'pedido inválido' }); }
        const r = porteiro.entrar(dados || {}, ipDe(req));
        if (!r.ok) return responder(res, r.status, { erro: r.erro });
        return responder(res, 200, { usuario: r.usuario }, { 'set-cookie': `${COOKIE}=${r.segredo}; ${atributosCookie}; Max-Age=${12 * 3600}`, ...seguranca });
      }
      if (metodo === 'POST' && p === '/v1/sair') {
        porteiro.sair(cookieDe(req));
        return responder(res, 200, { saiu: true }, { 'set-cookie': `${COOKIE}=; ${atributosCookie}; Max-Age=0` });
      }
      if (!(metodo === 'GET' && LIVRES.has(p))) {
        const auth = String(req.headers.authorization || '');
        const maquina = auth.startsWith('Bearer ') ? porteiro.chaveDe(auth.slice(7).trim()) : null;
        const sessao = maquina ? null : porteiro.sessaoDe(cookieDe(req));
        if (!maquina && !sessao) {
          if (metodo === 'GET' && (p === '/' || PUBLICOS[p]?.[1].startsWith('text/html'))) {
            res.writeHead(303, { location: '/entrar', 'cache-control': 'no-store' });
            return res.end();
          }
          return responder(res, 401, { erro: 'entre com usuário e senha', entrar: '/entrar' });
        }
        // Sessão de navegador só escreve vindo da própria página (contra CSRF).
        if (sessao && metodo !== 'GET' && !mesmaOrigem(req)) return responder(res, 403, { erro: 'origem não permitida' });
        quem = sessao?.usuario || null;
        if (metodo === 'GET' && p === '/v1/sessao') return responder(res, 200, { usuario: sessao?.usuario || null, maquina: maquina?.nome || null });
      }
      if (metodo === 'GET' && PUBLICOS[p]) return servirArquivo(res, PUBLICOS[p], seguranca, req.headers['if-none-match']);
    } else if (p === '/v1/sessao' && metodo === 'GET') {
      return responder(res, 200, { usuario: null, aberto: true });
    }

    if (cotas && p.startsWith('/v1/acesso')) {
      const ip = ipDe(req), conta = cotas.contaDoPasse(passeDe(req));
      if (metodo === 'GET' && p === '/v1/acesso') return responder(res, 200, cotas.situacao(ip, conta));
      const pix = /^\/v1\/acesso\/pix\/(\d{1,20})$/.exec(p);
      if (metodo === 'GET' && pix) { const r = await cotas.conferirPix(conta, pix[1]); return responder(res, r.status, r.corpo); }
      if (metodo === 'POST') {
        if (!mesmaOrigem(req)) return responder(res, 403, { erro: 'origem não permitida' });
        let dados;
        try { dados = JSON.parse((await lerCorpo(req)) || '{}'); } catch { return responder(res, 400, { erro: 'pedido inválido' }); }
        if (p === '/v1/acesso/email') { const r = await cotas.pedirCodigo(ip, dados.email); return responder(res, r.status, r.corpo); }
        if (p === '/v1/acesso/codigo') {
          const r = cotas.confirmarCodigo(dados.email, dados.codigo);
          return responder(res, r.status, r.corpo, r.passe ? { 'set-cookie': `${COOKIE_PASSE}=${r.passe}; ${atributosCookie}; Max-Age=${365 * 86400}` } : {});
        }
        if (p === '/v1/acesso/pix') { const r = await cotas.criarPix(conta, dados.email); return responder(res, r.status, r.corpo); }
      }
      return responder(res, 404, { erro: 'rota inexistente' });
    }
    let gastarDepois = null; // a cidade só gasta um uso se a análise sair
    if (cotas && metodo === 'GET' && (p === '/v1/radar/cidade' || p === '/v1/radar/mapa')) {
      const id = url.searchParams.get('municipio') || '', ramo = url.searchParams.get('ramo') || '';
      if (/^\d{7}$/.test(id) && ramo) {
        const ip = ipDe(req), conta = cotas.contaDoPasse(passeDe(req)), chave = id; // o uso é por cidade: todos os tipos de negócio dela ficam liberados
        if (p === '/v1/radar/cidade') {
          const r = cotas.consumir(ip, conta, chave, { soConferir: true });
          gastarDepois = () => cotas.consumir(ip, conta, chave);
          if (!r.ok) return responder(res, 402, { erro: r.precisa === 'email' ? 'acabaram as 5 análises grátis' : 'acabaram as análises liberadas', precisa: r.precisa, acesso: r.situacao });
        } else if (!cotas.liberada(ip, conta, chave)) return responder(res, 402, { erro: 'abra a análise da cidade antes do mapa', precisa: 'analisar' });
      }
    }
    // Site aberto: escrita só vinda da própria página (contra CSRF).
    if (!quem && metodo === 'POST' && (p.startsWith('/v1/rede/') || p.startsWith('/v1/radar/')) && !mesmaOrigem(req)) return responder(res, 403, { erro: 'origem não permitida' });
    if (p.startsWith('/v1/rede/')) {
      const r = await rede.rota(metodo, p, url, { usuario: quem, ip: ipDe(req), lerJson: async () => JSON.parse(await lerCorpo(req)) });
      if (r) return responder(res, r.status, r.corpo);
    }
    if (p.startsWith('/v1/radar/')) {
      const r = await radar.rota(metodo, p, url, quem, async () => JSON.parse(await lerCorpo(req)), ipDe(req));
      if (r && r.status === 200 && gastarDepois) gastarDepois();
      if (r) return responder(res, r.status, r.corpo);
    }
    if (metodo === 'GET' && p === '/v1/no') {
      return responder(res, 200, { id: dep.id, versao: VERSAO, objetos: dep.log.length, pares: estadoPares, cabeca: dep.cabecaAssinada() });
    }
    if (metodo === 'GET' && p === '/v1/log') {
      const desde = Math.max(1, parseInt(url.searchParams.get('desde') || '1', 10) || 1);
      return responder(res, 200, { entradas: dep.log.slice(desde - 1, desde - 1 + LIMITE_LOG), total: dep.log.length });
    }
    let m = /^\/v1\/objetos\/([0-9a-f]{64})$/.exec(p);
    if (metodo === 'GET' && m) {
      const o = dep.ler(m[1]);
      return o ? responder(res, 200, o) : responder(res, 404, { erro: 'não está neste nó' });
    }
    if (metodo === 'POST' && p === '/v1/objetos') {
      if (!permitirPost(ipDe(req))) return responder(res, 429, { erro: `mais de ${POSTS_POR_MINUTO} envios por minuto` });
      let obj;
      try { obj = JSON.parse(await lerCorpo(req)); } catch (e) { return responder(res, e.status || 400, { erro: e.status ? e.message : 'JSON inválido' }); }
      const r = dep.adicionar(obj, 'local');
      if (r.falta) return responder(res, 409, { erro: 'depende de um objeto que este nó não tem', falta: r.falta });
      if (r.erros) return responder(res, 422, { erros: r.erros });
      return responder(res, r.novo ? 201 : 200, r);
    }
    if (metodo === 'GET' && p === '/v1/notas') {
      const tipo = url.searchParams.get('alvo_tipo'), valor = url.searchParams.get('alvo_valor');
      if (url.searchParams.get('recentes')) {
        // As 20 notas vigentes mais novas, para a página não abrir vazia.
        const todas = dep.todos('nota').map(([, n]) => n);
        const alvos = [...new Map(todas.reverse().map((n) => [n.alvo.tipo + '|' + n.alvo.valor, n.alvo])).values()].slice(0, 20);
        return responder(res, 200, { notas: alvos.flatMap((a) => notasDoAlvo(a.tipo, a.valor)).filter((x) => x.vigente).slice(0, 20) });
      }
      if (!tipo || !valor) return responder(res, 400, { erro: 'informe alvo_tipo e alvo_valor' });
      return responder(res, 200, { notas: notasDoAlvo(tipo, valor) });
    }
    if (metodo === 'GET' && PUBLICOS[p]) return servirArquivo(res, PUBLICOS[p], confiarProxy ? { 'strict-transport-security': 'max-age=31536000' } : {}, req.headers['if-none-match']);

    // Endereço sem # para quem só aceita link comum, como o cadastro das lojas de extensão.
    if (metodo === 'GET' && p === '/privacidade') { res.writeHead(302, { location: '/#/privacidade' }); return res.end(); }
    if (metodo === 'GET' && p === '/v1/contato') return responder(res, 200, lerContato());
    if (metodo === 'GET' && p === '/pix-apoio.png') return servirArquivo(res, [() => readFileSync(join(dir, 'contato', 'pix-apoio.png')), 'image/png'], {}, req.headers['if-none-match']);

    if (metodo === 'GET' && p === '/v1/resumo') {
      // O que a página inicial mostra: quanto há de cada coisa e as rodadas em curso.
      const porTipo = Object.fromEntries(Object.entries(dep.porTipo).map(([t, l]) => [t, l.length]));
      const rodadas = new Map();
      for (const [, o] of dep.todos('lote')) {
        const c = o.lote.contexto;
        if (!c.par_auditoria) continue;
        const r = rodadas.get(c.par_auditoria) || { codigo: c.par_auditoria, topico: c.topico, plataforma: o.lote.plataforma, sessoes: 0, perfis: new Set(), ultima: '' };
        r.sessoes++; r.perfis.add(o.lote.contribuidor);
        if (o.lote.inicio > r.ultima) r.ultima = o.lote.inicio;
        rodadas.set(c.par_auditoria, r);
      }
      const comRelatorio = new Set(dep.todos('relatorio').map(([, r]) => r.rodada).filter(Boolean));
      return responder(res, 200, {
        no: dep.id, versao: VERSAO, porTipo,
        pares: Object.keys(estadoPares).length,
        paresAtivos: Object.values(estadoPares).filter((x) => x.ultimoContato && !x.ultimoErro).length,
        rodadas: [...rodadas.values()].map((r) => ({ ...r, perfis: r.perfis.size, temRelatorio: comRelatorio.has(r.codigo) }))
          .sort((a, b) => b.ultima.localeCompare(a.ultima)).slice(0, 50),
        recentes: dep.log.slice(-12).reverse(),
      });
    }
    m = /^\/v1\/rodadas\/([0-9a-f]{16})$/.exec(p);
    if (metodo === 'GET' && m) {
      // Andamento de uma rodada: quantas pessoas já enviaram. Sem nada que identifique.
      const lotes = dep.todos('lote').filter(([, o]) => o.lote.contexto.par_auditoria === m[1]);
      const perfis = new Set(lotes.map(([, o]) => o.lote.contribuidor));
      const rel = dep.todos('relatorio').filter(([, r]) => r.rodada === m[1]).map(([h]) => h);
      return responder(res, 200, {
        codigo: m[1], sessoes: lotes.length, perfis: perfis.size,
        topico: lotes[0]?.[1].lote.contexto.topico || null,
        relatorios: rel,
        lotes: lotes.map(([h]) => h).sort(), // para fechar a rodada no navegador
        // a mesma conta (e a mesma ordem) do relatório: a prévia não pode dar outro número
        previa: perfis.size >= 2 ? calcularResultados(lotes.map(([h, o]) => ({ hash: h, lote: o.lote }))).pares[0] : null,
      });
    }
    if (metodo === 'GET' && p === '/v1/extensao') {
      const { sha256, versao, zip } = zipDaExtensao();
      return responder(res, 200, { versao, sha256, bytes: zip.length });
    }
    if (metodo === 'GET' && p === '/v1/relatorios') {
      // Cada relatório vem com a conta refeita por ESTE nó, com o código dele.
      const lista = dep.todos('relatorio').map(([h, r]) => ({ hash: h, relatorio: r, conferenciaDoNo: conferirRelatorio(r, (x) => dep.ler(x)) }));
      lista.sort((a, b) => b.relatorio.criado.localeCompare(a.relatorio.criado));
      return responder(res, 200, { metodologiaDoNo: metodologiaLocal(), relatorios: lista });
    }
    if (metodo === 'GET' && p === '/v1/recusados') {
      return responder(res, 200, { recusados: dep.recusados.slice(-LIMITE_LOG) });
    }
    if (metodo === 'GET' && p === '/v1/relatorio') {
      const lotes = dep.todos('lote').map(([h, o]) => ({ hash: h, lote: o.lote }));
      // O relatório diz sobre qual estado do log foi calculado: qualquer um
      // baixa o log até ali e refaz a conta.
      return responder(res, 200, {
        calculadoSobre: { seq: dep.log.length, cabeca: dep.cabeca, no: dep.id },
        ...calcularResultados(lotes),
      });
    }
    return responder(res, 404, { erro: 'rota inexistente' });
  }

  const servidor = createServer((req, res) => {
    rota(req, res).catch((e) => {
      console.error(e);
      if (!res.headersSent) responder(res, 500, { erro: 'falha interna' });
    });
  });

  // Puxa o log de cada par, a partir de onde parou. Um par fora do ar não trava
  // os outros: é anotado e a rodada segue.
  async function sincronizar() {
    const resumo = {};
    for (const par of pares) {
      const st = estadoPares[par];
      const chave = chavesPares[par];
      const fetch = (u) => globalThis.fetch(u, chave ? { headers: { authorization: `Bearer ${chave}` } } : {});
      let novos = 0, recusados = 0;
      try {
        const info = await (await fetch(new URL('/v1/no', par))).json();
        const origem = info.id;
        for (;;) {
          const desde = (dep.cursores[par] || 0) + 1;
          const { entradas } = await (await fetch(new URL(`/v1/log?desde=${desde}`, par))).json();
          if (!entradas.length) break;
          let parou = false;
          for (const e of entradas) {
            if (!HASH.test(e.objeto || '')) { dep.salvarCursor(par, e.seq); continue; }
            if (!dep.presentes.has(e.objeto)) {
              const resp = await fetch(new URL(`/v1/objetos/${e.objeto}`, par));
              const obj = resp.ok ? await resp.json() : null;
              if (!obj || enderecoDe(obj) !== e.objeto) {
                dep.recusar(e.objeto, origem, ['o par entregou um objeto que não bate com o hash anunciado']);
                recusados++;
              } else {
                const r = dep.adicionar(obj, origem);
                if (r.falta) { parou = true; break; } // dependência ainda não chegou: tenta na próxima rodada
                if (r.erros) { dep.recusar(e.objeto, origem, r.erros); recusados++; }
                else if (r.novo) novos++;
              }
            }
            dep.salvarCursor(par, e.seq);
          }
          if (parou || entradas.length < LIMITE_LOG) break;
        }
        st.ultimoContato = new Date().toISOString();
        st.ultimoErro = null;
      } catch (e) {
        st.ultimoErro = String(e.cause?.code || e.message);
      }
      resumo[par] = { novos, recusados, erro: st.ultimoErro };
    }
    return resumo;
  }

  return { deposito: dep, servidor, sincronizar, definirPares, aquecer: radar.aquecer };
}
