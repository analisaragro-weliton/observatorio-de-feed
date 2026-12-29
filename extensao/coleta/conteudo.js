// Content script. Não anota nada sem consentimento. Lê a lista de tempos em tempos
// e manda ao service worker, que transforma os ids em códigos e guarda.
// A consulta digitada na busca NUNCA sai daqui: só é comparada com o tópico do
// par de auditoria, e o que segue é "casou" (com o tópico combinado) ou nada.

(function () {
  const ESPERA_MS = 2000;
  // Voltar com a seta do navegador mostra a MESMA lista guardada: é a mesma sessão, e
  // não uma repetição da busca (que serviria de controle e daria 100% à toa).
  const jaVistas = new Map();
  let voltou = false;
  let sessao = null, inicioMs = 0, endereco = '', timer = null;

  // Igual a normalizarConsulta em src/lote.mjs (script clássico não importa).
  const normalizar = (t) => String(t || '').normalize('NFC').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim();
  const sortear = (bytes) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');

  function novaSessaoSePreciso() {
    if (location.href === endereco && sessao) return;
    endereco = location.href;
    const antes = voltou && jaVistas.get(endereco);
    voltou = false;
    sessao = antes ? antes.sessao : sortear(8);
    inicioMs = antes ? antes.inicioMs : Date.now();
    jaVistas.set(endereco, { sessao, inicioMs });
  }

  // O consentimento e a rodada ficam à mão, e não são buscados a cada leitura: ao fechar
  // a aba só dá tempo do que não espera por nada.
  let config = {};
  const buscarConfig = () => chrome.storage.local.get(['consentimento', 'par']).then((c) => { config = c; agendar(); }).catch(() => {});
  chrome.storage.onChanged.addListener((m) => { if (m.consentimento || m.par) buscarConfig(); });

  let ultimaMandada = '';

  // Entre o começo e o fim de uma troca de página, o YouTube já mudou o endereço mas
  // ainda mostra a lista anterior. Ler ali gravaria a lista errada na busca nova.
  const PACIENCIA_MS = 10000;
  let trocandoDesde = 0;
  // Na primeira visita o YouTube recarrega a página sozinho para acertar o tema claro ou
  // escuro. O pedaço lido antes disso não é outra busca: o service worker o descarta.
  // Vale só para a primeira lista desta página; a próxima busca já é outra.
  let recarregou = new URLSearchParams(location.search).has('themeRefresh');
  const trocando = () => trocandoDesde && Date.now() - trocandoDesde < PACIENCIA_MS;

  function ler() {
    const { consentimento, par } = config;
    if (!consentimento || !consentimento.aceito || trocando()) return;
    if (!consentimento.plataformas || !consentimento.plataformas.includes('youtube')) return;

    novaSessaoSePreciso();
    const r = globalThis.extrairYoutube(document, location.href);
    if (!r || !r.itens.length) return;

    const contexto = { tipo: r.tipo };
    if (r.tipo === 'busca' && par && par.codigo && normalizar(r.consulta) === normalizar(par.topico)) {
      contexto.par = { codigo: par.codigo, topico: par.topico };
    }
    const itens = r.itens.map(({ idConteudo, idAutor, tipo_midia, patrocinado, rotulo }) =>
      ({ idConteudo, idAutor, tipo_midia, patrocinado, rotulo }));

    // A mesma lista não é gravada de novo: num computador lento, regravar a cada dois
    // segundos forma fila e a leitura que importa chega tarde. O anúncio sem link tem
    // código sorteado a cada leitura, e por isso fica fora da comparação.
    const retrato = JSON.stringify([sessao, contexto, itens.map((i) => (i.idConteudo.startsWith('anuncio-sem-id:') ? 'sem-id' : i))]);
    if (retrato === ultimaMandada) return;
    ultimaMandada = retrato;
    chrome.runtime.sendMessage({ tipo: 'leitura', plataforma: 'youtube', sessao, inicioMs, contexto, itens, recarregou })
      .catch(() => { ultimaMandada = ''; /* extensão recarregada: a próxima leitura tenta de novo */ });
  }

  // Limita a uma leitura a cada ESPERA_MS. Não é "espera parar de mexer": o
  // YouTube mexe no DOM o tempo todo (prévia de vídeo) e a leitura nunca viria.
  function agendar() {
    if (timer) return;
    timer = setTimeout(() => { timer = null; ler(); }, ESPERA_MS);
  }

  // Link de convite: quem confere e abre a página da rodada é o service worker. Tirar
  // o convite do endereço evita que ele volte a cada recarga.
  if (location.hash.startsWith('#observatorio=')) {
    chrome.runtime.sendMessage({ tipo: 'convite', ancora: location.hash }).catch(() => {});
    history.replaceState(history.state, '', location.pathname + location.search);
  }

  new MutationObserver(agendar).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('popstate', () => { voltou = true; });
  document.addEventListener('yt-navigate-start', () => { ler(); trocandoDesde = Date.now(); });
  document.addEventListener('yt-navigate-finish', () => {
    // Ao abrir a aba o YouTube avisa só o fim, sem o começo: é a mesma visita.
    if (trocandoDesde) { sessao = null; recarregou = false; }
    trocandoDesde = 0;
    agendar();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(timer); timer = null; ler(); } });
  buscarConfig();
})();
