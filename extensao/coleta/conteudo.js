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

  async function ler() {
    const { consentimento, par } = await chrome.storage.local.get(['consentimento', 'par']);
    if (!consentimento || !consentimento.aceito) return;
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
    chrome.runtime.sendMessage({ tipo: 'leitura', plataforma: 'youtube', sessao, inicioMs, contexto, itens })
      .catch(() => { /* extensão recarregada: a próxima leitura tenta de novo */ });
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
  document.addEventListener('yt-navigate-finish', () => { sessao = null; agendar(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(timer); timer = null; ler(); } });
  agendar();
})();
