// Extrator do YouTube. Lê SÓ a lista que está na tela: posição, id do vídeo,
// canal, tipo de mídia e rótulo de anúncio. Não lê título, comentário, nome da
// conta logada nem nada fora da lista. Script clássico (content script), sem import.
// Conferido na página real em 08/12/2026 — o YouTube muda o HTML; quando a
// contagem cair a zero, o teste em testes/ não pega: rode o roteiro em
// extensao/LEIA-ME.md.

(function () {
  const ITEM = [
    'ytd-rich-item-renderer', 'ytd-video-renderer', 'ytd-reel-item-renderer',
    'ytm-shorts-lockup-view-model', 'ytm-shorts-lockup-view-model-v2',
    'ytd-ad-slot-renderer', 'ytd-in-feed-ad-layout-renderer', 'ytd-search-pyv-renderer',
    'yt-lockup-view-model',
  ].join(', ');
  const ANUNCIO = 'ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer, ytd-search-pyv-renderer, ytd-promoted-sparkles-web-renderer';
  // O YouTube troca o nome da classe do selo; por isso há várias, e a etiqueta <badge-shape>.
  const SELO = 'badge-shape, .ytBadgeShapeText, .badge-shape-wiz__text, .yt-badge-shape__text, ytd-badge-supported-renderer, .ytd-ad-slot-renderer [class*="badge"]';
  const TEXTO_ANUNCIO = /^(patrocinado|anúncio|sponsored|ad|parceria paga)\b/i;
  const TEXTO_AO_VIVO = /^(ao vivo|live)$/i;

  const TELA = { feed_inicial: 'ytd-browse', busca: 'ytd-search', videos_curtos: 'ytd-shorts' };

  function contexto(url) {
    if (url.pathname === '/') return 'feed_inicial';
    if (url.pathname === '/results') return 'busca';
    if (url.pathname.startsWith('/shorts')) return 'videos_curtos';
    return null; // canal, vídeo aberto, inscrições: fora do piloto
  }

  function idDoVideo(el) {
    for (const a of el.querySelectorAll('a[href]')) {
      const h = a.getAttribute('href');
      let m = /[?&]v=([\w-]{6,})/.exec(h);
      if (m) return m[1];
      m = /^\/shorts\/([\w-]{6,})/.exec(h);
      if (m) return m[1];
    }
    return null;
  }

  function idDoAnuncio(el) {
    const v = idDoVideo(el);
    if (v) return 'video:' + v;
    for (const a of el.querySelectorAll('a[href^="http"]')) {
      try {
        const u = new URL(a.href);
        if (/googleadservices|doubleclick/.test(u.hostname)) {
          const destino = u.searchParams.get('adurl');
          if (destino) { const d = new URL(destino); return 'site:' + d.hostname + d.pathname; }
          continue;
        }
        return 'site:' + u.hostname + u.pathname; // sem parâmetros: eles carregam rastreio
      } catch (e) { /* href estranho: ignora */ }
    }
    return null;
  }

  function idDoCanal(el) {
    const a = el.querySelector('a[href^="/@"], a[href^="/channel/"]');
    if (!a) return null;
    const m = /^\/(@[^/?#]+|channel\/[\w-]+)/.exec(a.getAttribute('href'));
    return m ? decodeURIComponent(m[1]) : null;
  }

  function selos(el) {
    return [...el.querySelectorAll(SELO)].map((b) => b.textContent.trim()).filter(Boolean);
  }

  function extrair(doc, href) {
    const url = new URL(href);
    const tipo = contexto(url);
    if (!tipo) return null;
    // O YouTube guarda as páginas visitadas escondidas no DOM; só a visível conta. E ela
    // tem de ser a do endereço: na troca, a lista anterior ainda fica visível um instante.
    const raiz = doc.querySelector(`ytd-page-manager > ${TELA[tipo]}:not([hidden])`);
    if (!raiz) return { tipo, itens: [] };

    const todos = [...raiz.querySelectorAll(ITEM)];
    const externos = todos.filter((e) => !e.parentElement || !e.parentElement.closest(ITEM));

    const itens = [];
    let semId = 0;
    for (const el of externos) {
      const textos = selos(el);
      const rotulo = textos.find((t) => TEXTO_ANUNCIO.test(t));
      const anuncio = el.matches(ANUNCIO) || !!el.querySelector(ANUNCIO) || !!rotulo;
      let id = anuncio ? idDoAnuncio(el) : idDoVideo(el);
      // Anúncio sem link legível: código sorteado, para não casar por engano com o
      // "anúncio sem id" de outro perfil. Cada leitura substitui o lote inteiro.
      if (!id && anuncio) id = 'anuncio-sem-id:' + crypto.randomUUID() + '#' + (++semId);
      if (!id) continue; // canal, playlist, prateleira vazia: não é item de conteúdo
      const curto = !!el.querySelector('a[href^="/shorts/"]');
      itens.push({
        idConteudo: id,
        idAutor: idDoCanal(el),
        tipo_midia: textos.some((t) => TEXTO_AO_VIVO.test(t)) ? 'ao_vivo' : 'video',
        patrocinado: anuncio,
        rotulo: anuncio ? (rotulo || '(rótulo não lido)') : undefined,
        curto,
      });
    }
    const consulta = tipo === 'busca' ? url.searchParams.get('search_query') || '' : '';
    return { tipo, itens, consulta };
  }

  globalThis.extrairYoutube = extrair;
})();
