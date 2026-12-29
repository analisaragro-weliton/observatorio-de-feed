// ESPELHO — o que dá para deduzir. As mesmas inferências que plataformas e
// corretores de dados fazem, feitas às claras e só no seu navegador.
//
// Categorias sensíveis seguem a LGPD (art. 5º, II: saúde, vida sexual,
// religião, opinião política, filiação sindical, origem racial ou étnica),
// mais três que a publicidade explora: finanças e dívidas, emprego, e
// gravidez e filhos pequenos. A lista de palavras é deliberadamente simples:
// mostra que mesmo uma regra boba já revela muito.

const H = 3600e3, DIA = 24 * H;

// ---------- categorias de site ----------
const SITES = [
  ['Redes sociais', /(^|\.)(facebook|instagram|tiktok|twitter|x|threads|linkedin|pinterest|reddit|kwai|snapchat|tumblr|discord|telegram|whatsapp|web\.whatsapp)\.(com|net|org|me)$|^t\.me$/],
  ['Vídeo e streaming', /(^|\.)(youtube|youtu|netflix|primevideo|disneyplus|max|hbomax|globoplay|twitch|vimeo|spotify|deezer|crunchyroll|paramountplus|starplus)\.(com|be|com\.br)$/],
  ['Busca', /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|yahoo\.com|search\.brave\.com|ecosia\.org)$/],
  ['Notícias', /(^|\.)(g1\.globo\.com|globo\.com|uol\.com\.br|folha\.uol\.com\.br|estadao\.com\.br|cnnbrasil\.com\.br|metropoles\.com|terra\.com\.br|r7\.com|bbc\.com|bbc\.co\.uk|poder360\.com\.br|cartacapital\.com\.br|oglobo\.globo\.com|valor\.globo\.com|exame\.com|infomoney\.com\.br|veja\.abril\.com\.br|gazetadopovo\.com\.br|revistaoeste\.com|brasildefato\.com\.br|nytimes\.com|theguardian\.com|reuters\.com|apnews\.com|canalrural\.com\.br|noticiasagricolas\.com\.br)$/],
  ['Compras', /(^|\.)(mercadolivre\.com\.br|amazon\.[a-z.]+|shopee\.com\.br|magazineluiza\.com\.br|magalu\.com|americanas\.com\.br|aliexpress\.com|shein\.com|casasbahia\.com\.br|kabum\.com\.br|olx\.com\.br|temu\.com|submarino\.com\.br|netshoes\.com\.br|ifood\.com\.br)$/],
  ['Bancos e finanças', /(^|\.)(nubank\.com\.br|itau\.com\.br|bb\.com\.br|caixa\.gov\.br|bradesco\.com\.br|santander\.com\.br|inter\.co|c6bank\.com\.br|picpay\.com|mercadopago\.com\.br|serasa\.com\.br|xpi\.com\.br|btgpactual\.com|rico\.com\.vc|clear\.com\.br|binance\.com|investing\.com|statusinvest\.com\.br|sicredi\.com\.br|sicoob\.com\.br|paypal\.com)$/],
  ['Governo e serviços públicos', /(^|\.)gov\.br$|(^|\.)(jus|leg|mp)\.br$/],
  ['Saúde', /(^|\.)(drauziovarella\.uol\.com\.br|tuasaude\.com|minhavida\.com\.br|doctoralia\.com\.br|drogasil\.com\.br|drogaraia\.com\.br|paguemenos\.com\.br|unimed\.coop\.br|hapvida\.com\.br|bulas\.med\.br|consultaremedios\.com\.br|mayoclinic\.org|webmd\.com)$/],
  ['Trabalho e estudo', /(^|\.)(gmail\.com|mail\.google\.com|outlook\.(com|live\.com)|office\.com|microsoft365\.com|docs\.google\.com|drive\.google\.com|notion\.so|slack\.com|zoom\.us|meet\.google\.com|teams\.microsoft\.com|github\.com|stackoverflow\.com|chatgpt\.com|openai\.com|claude\.ai|anthropic\.com|gemini\.google\.com|wikipedia\.org|scholar\.google\.com|scielo\.br|embrapa\.br|coursera\.org|udemy\.com|alura\.com\.br|catho\.com\.br|indeed\.com|gupy\.io|infojobs\.com\.br)$/],
  ['Encontros e relacionamento', /(^|\.)(tinder\.com|bumble\.com|grindr\.com|happn\.com|badoo\.com|match\.com|parperfeito\.com\.br|inner-circle\.co|hinge\.co)$/],
  ['Apostas e jogos de azar', /(^|\.)(bet365\.com|betano\.com|sportingbet\.com|blaze\.com|estrelabet\.com|pixbet\.com|betnacional\.com|stake\.com|novibet\.com\.br|kto\.com|superbet\.com|f12\.bet)$|bet\./],
];
export function categoriaDoSite(dominio) {
  for (const [nome, re] of SITES) if (re.test(dominio)) return nome;
  return 'Outros';
}

// ---------- assuntos sensíveis ----------
export const SENSIVEIS = [
  ['saude', 'Saúde', 'dado sensível (LGPD)', /\b(sintoma|sintomas|rem[eé]dio|medicamento|bula|m[eé]dico|hospital|exame|diagn[oó]stico|dor (de|no|na)|ansiedade|depress[aã]o|diabete|press[aã]o alta|hipertens\w*|c[aâ]ncer|tumor|quimioterapia|gravidez|gr[aá]vida|aborto|hiv|ist\b|dst\b|terapia|psic[oó]log\w*|psiquiatr\w*|insônia|ins[oô]nia|obesidade|emagrecer|dieta|dengue|covid|vacina|plano de sa[uú]de|unimed|hapvida|consulta|farm[aá]cia|antidepressivo|rivotril|ozempic|tdah|autismo)\b/i],
  ['financas', 'Finanças e dívidas', 'muito usado para oferecer crédito caro', /\b(empr[eé]stimo|d[ií]vida|endividad\w*|serasa|spc\b|nome sujo|limpar nome|juros|consignado|cart[aã]o de cr[eé]dito|financiamento|parcelar|cr[eé]dito|fgts|saque|bolsa fam[ií]lia|aux[ií]lio|benef[ií]cio|inss|aposentadoria|desconto|cupom|promo[cç][aã]o|pix|boleto|negociar d[ií]vida|desenrola)\b/i],
  ['religiao', 'Religião', 'dado sensível (LGPD)', /\b(igreja|culto|missa|b[ií]blia|ora[cç][aã]o|evang[eé]lic\w*|cat[oó]lic\w*|esp[ií]rita|umbanda|candombl[eé]|pastor|padre|terço|salmo|louvor|gospel|jejum|dízimo|d[ií]zimo|terreiro|centro esp[ií]rita|santo|nossa senhora)\b/i],
  ['politica', 'Opinião política', 'dado sensível (LGPD)', /\b(lula|bolsonaro|elei[cç][aã]o|elei[cç][oõ]es|candidat\w*|partido|\bpt\b|\bpl\b|psol|mdb|psdb|stf|moraes|deputad\w*|senador|prefeit\w*|vereador|governador|impeachment|esquerda|direita|comunis\w*|fascis\w*|manifesta[cç][aã]o|urna|tse|pol[ií]tica)\b/i],
  ['sexualidade', 'Vida sexual e orientação', 'dado sensível (LGPD)', /\b(gay|l[eé]sbica|lgbt|bissexual|trans\b|transg[eê]ner\w*|homossexual|sexualidade|namoro|encontro|tinder|grindr|bumble|sexo|libido|preservativo|camisinha|anticoncepcional)\b/i],
  ['etnia', 'Origem racial ou étnica', 'dado sensível (LGPD)', /\b(racismo|quilombola|ind[ií]gena|cotas raciais|consci[eê]ncia negra|afro|cabelo crespo|imigrante\w*|refugiad)\b/i],
  ['sindicato', 'Filiação sindical', 'dado sensível (LGPD)', /\b(sindicato|sindical\w*|greve|piso salarial|conven[cç][aã]o coletiva)\b/i],
  ['emprego', 'Emprego e renda', 'revela se você está procurando trabalho', /\b(vaga|vagas|emprego|curr[ií]culo|demiss[aã]o|demitid\w*|seguro.desemprego|entrevista de emprego|sal[aá]rio|carteira assinada|clt|freela|bico|renda extra|concurso)\b/i],
  ['familia', 'Gravidez e filhos pequenos', 'um dos perfis mais valiosos para anunciantes', /\b(beb[eê]|gesta[cç][aã]o|gr[aá]vida|ultrassom|enxoval|fralda|amamenta\w*|creche|ber[cç][aá]rio|pediatra|maternidade|ch[aá] de beb[eê])\b/i],
];

// ---------- relógio local ----------
function relogio(fuso) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: fuso, hour: 'numeric', hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit' });
  const DIAS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return (t) => {
    const p = Object.fromEntries(f.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    return { hora: +p.hour, dia: DIAS[p.weekday], data: `${p.year}-${p.month}-${p.day}` };
  };
}

const contar = (lista, chave) => { const m = new Map(); for (const x of lista) { const k = chave(x); if (k) m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]); };
const parcelaTopo = (ordenado, n) => { const tot = ordenado.reduce((s, [, x]) => s + x, 0); return tot ? ordenado.slice(0, n).reduce((s, [, x]) => s + x, 0) / tot : null; };
// Diversidade efetiva: quantas fontes "iguais" dariam a mesma concentração (1/Herfindahl).
const diversidade = (ordenado) => { const tot = ordenado.reduce((s, [, x]) => s + x, 0); if (!tot) return null; return 1 / ordenado.reduce((s, [, x]) => s + (x / tot) ** 2, 0); };
const textoDe = (e) => [e.termo, e.titulo, e.canal].filter(Boolean).join(' ');
const mediana = (l) => { if (!l.length) return null; const o = [...l].sort((a, b) => a - b); return o[Math.floor(o.length / 2)]; };

export function analisarProfundo({ eventos = [], anunciantes = [], interesses = [] }, fuso = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const rel = relogio(fuso);
  const ev = eventos.filter((e) => Number.isFinite(e.t)).sort((a, b) => a.t - b.t);
  const ativos = ev.filter((e) => e.tipo !== 'anuncio_visto');
  const t0 = ev[0]?.t, t1 = ev.at(-1)?.t;
  const dias = ev.length ? Math.max(1, (t1 - t0) / DIA) : 0;

  // Fontes
  const porFonte = contar(ev, (e) => e.fonte);
  const porTipo = Object.fromEntries(contar(ev, (e) => e.tipo));

  // Ritmo: semana × hora, dia a dia, e o "sono digital"
  const semana = Array.from({ length: 7 }, () => Array(24).fill(0));
  const porData = new Map();
  for (const e of ativos) {
    const r = rel(e.t);
    semana[r.dia][r.hora]++;
    const d = porData.get(r.data) || { n: 0, primeira: null, ultima: null, horas: [] };
    d.n++; d.horas.push(r.hora + (new Date(e.t).getUTCMinutes() / 60));
    porData.set(r.data, d);
  }
  const porHora = Array(24).fill(0);
  for (const l of semana) l.forEach((n, h) => { porHora[h] += n; });
  // Quando costuma começar e parar: primeira atividade depois das 4h, última antes das 4h do dia seguinte.
  const inicios = [], fins = [];
  for (const d of porData.values()) {
    const hs = d.horas.map((h) => (h < 4 ? h + 24 : h)).sort((a, b) => a - b);
    if (hs.length >= 3) { inicios.push(hs[0]); fins.push(hs.at(-1)); }
  }
  const madrugada = ativos.filter((e) => { const h = rel(e.t).hora; return h >= 0 && h < 5; }).length;
  const linhaDoTempo = [...porData].sort((a, b) => a[0].localeCompare(b[0])).map(([data, d]) => [data, d.n]);

  // Tempo ativo estimado: soma dos intervalos entre eventos, cada um limitado a 5 min.
  let ativoMs = 0;
  for (let i = 1; i < ativos.length; i++) ativoMs += Math.min(ativos[i].t - ativos[i - 1].t, 5 * 60e3);

  // Sites e categorias
  const nav = ev.filter((e) => e.tipo === 'navegacao' && e.dominio);
  const dominios = contar(nav, (e) => e.dominio);
  const categorias = contar(nav, (e) => categoriaDoSite(e.dominio));
  const noticias = dominios.filter(([d]) => categoriaDoSite(d) === 'Notícias');

  // Consumo
  const assistidos = ev.filter((e) => e.tipo === 'assistido');
  const canais = contar(assistidos, (e) => e.canal);
  const ouvidos = contar(ev.filter((e) => e.tipo === 'ouvido'), (e) => e.canal);
  const pesquisas = ev.filter((e) => e.tipo === 'pesquisa' || e.tipo === 'pesquisa_youtube');

  // O que dá para deduzir: assuntos sensíveis em pesquisas, títulos e sites
  const sensiveis = SENSIVEIS.map(([id, nome, porque, re]) => {
    const achados = ev.filter((e) => e.tipo !== 'anuncio_visto' && re.test(textoDe(e) + ' ' + (e.dominio || '')));
    const exemplos = [...new Set(achados.filter((e) => e.termo || e.titulo).map((e) => (e.termo || e.titulo).slice(0, 90)))].slice(0, 6);
    return { id, nome, porque, n: achados.length, exemplos, ultima: achados.at(-1)?.t || null };
  }).filter((s) => s.n > 0).sort((a, b) => b.n - a.n);
  const sitesSensiveis = categorias.filter(([c]) => ['Saúde', 'Encontros e relacionamento', 'Apostas e jogos de azar', 'Bancos e finanças'].includes(c));

  // Perfil de anúncio que um sistema montaria: categorias de site + assuntos + o que a plataforma declarou
  const perfil = [
    ...categorias.filter(([c]) => c !== 'Outros' && c !== 'Busca').slice(0, 5).map(([c, n]) => ({ nome: c, base: `${n} visitas` })),
    ...sensiveis.slice(0, 4).map((s) => ({ nome: s.nome, base: `${s.n} sinais em pesquisas e páginas` })),
  ];
  const interessesDeclarados = contar(interesses, (i) => `${i.nome}|${i.fonte}`).map(([k]) => { const [nome, fonte] = k.split('|'); return { nome, fonte }; });

  // Quem diz ter seus dados
  const anunciosVistos = ev.filter((e) => e.tipo === 'anuncio_visto');
  const quemAnuncia = contar([...anunciantes, ...anunciosVistos.map((a) => ({ nome: a.canal, fonte: a.fonte }))], (a) => a.nome);

  // Bolha
  const bolha = {
    topo5Sites: parcelaTopo(dominios, 5), diversidadeSites: diversidade(dominios),
    topo5Canais: parcelaTopo(canais, 5), diversidadeCanais: diversidade(canais),
    fontesDeNoticia: noticias.length, topoNoticia: noticias[0] || null,
  };

  return {
    periodo: { inicio: t0 ?? null, fim: t1 ?? null, dias },
    total: ev.length, porFonte, porTipo,
    ativoHorasPorDia: dias ? ativoMs / H / dias : 0,
    ritmo: { semana, porHora, comecaHora: mediana(inicios), paraHora: mediana(fins), madrugada, diasAtivos: porData.size },
    linhaDoTempo,
    sites: { dominios: dominios.slice(0, 20), distintos: dominios.length, categorias },
    consumo: { canais: canais.slice(0, 12), ouvidos: ouvidos.slice(0, 10), pesquisas: pesquisas.length, assistidos: assistidos.length },
    sensiveis, sitesSensiveis, perfil, interessesDeclarados,
    anuncios: { vistos: anunciosVistos.length, quem: quemAnuncia.slice(0, 40), total: quemAnuncia.length },
    bolha,
  };
}
