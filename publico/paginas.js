// Páginas institucionais: sobre, formação, perguntas e participar.
import { el, api, num } from './comum.js';
import { TRILHAS } from './app.js';

export const topoDePagina = (titulo, lead, ...extra) => el('section', { class: 'pagina-topo' },
  el('div', { class: 'pagina-topo-dentro' }, el('h1', { texto: titulo }), lead ? el('p', { class: 'pagina-lead', texto: lead }) : null, ...extra));

const bloco = (titulo, ...paragrafos) => el('section', { class: 'texto-bloco' }, el('h2', { texto: titulo }), ...paragrafos.map((p) => (typeof p === 'string' ? el('p', { texto: p }) : p)));
const lista = (itens) => el('ul', { class: 'lista' }, itens.map((i) => el('li', { texto: i })));

export function sobre(raiz) {
  raiz.append(
    topoDePagina('Sobre o observatório', 'Um projeto aberto para medir, com dados de gente comum, o que os algoritmos das grandes plataformas põem na tela de cada pessoa.'),
    el('div', { class: 'faixa texto-largo' },
      bloco('O problema',
        'Quem decide o que você vê no YouTube, no Google ou no feed de uma rede social é um algoritmo que ninguém de fora pode inspecionar. As plataformas conhecem cada clique, cada pesquisa e cada lugar por onde a pessoa passou; o público não conhece nem a regra do jogo.',
        'Pesquisadores dependem do acesso que a própria plataforma concede, e esse acesso pode ser fechado a qualquer momento. O resultado é que as perguntas mais importantes sobre o debate público ficam sem resposta medida.'),
      bloco('O que o projeto faz',
        lista([
          'Pessoas instalam uma extensão que anota, sem nada que as identifique, a ordem dos itens que a plataforma mostrou.',
          'Em rodadas combinadas, várias pessoas fazem a mesma busca na mesma hora, e a rede mede quanto as listas diferem.',
          'Os relatórios são objetos assinados, que listam as sessões usadas e o código que fez a conta. Qualquer pessoa refaz.',
          'Notas de contexto trazem fontes sobre um conteúdo e mostram quanto respaldo têm, sem carimbo de verdadeiro ou falso.',
          'Servidores independentes, os nós, guardam cópias uns dos outros. Nenhum deles manda nos demais.',
        ])),
      bloco('O que o projeto não faz',
        lista([
          'Não é rede social e não tem perfil, seguidor nem curtida.',
          'Não modera, não apaga e não pede que ninguém apague conteúdo.',
          'Não aceita dinheiro, servidor nem patrocínio das plataformas que audita.',
          'Não anota na extensão nome, e-mail, conta, endereço ou o texto das suas buscas.',
        ])),
      bloco('Como a conta é feita',
        'A semelhança entre duas listas é medida pela sobreposição ponderada pelo posto (RBO, com p = 0,9): o primeiro lugar pesa mais que o décimo, porque é o que quase todo mundo vê. Ao lado, a fração de itens em comum no topo 10 e a parcela de anúncios em cada faixa de posição.',
        'Nas notas, cada avaliação é forte, parcial, fraca ou contesta. Contas que votam sempre juntas, com três notas ou mais em comum e nenhuma discordância, formam um bloco, e o bloco pesa como uma pessoa só. Assim, cem contas coordenadas não abafam dez leitores independentes.',
        'Cada objeto da rede é endereçado pelo próprio conteúdo (SHA-256) e assinado com Ed25519. O registro de cada nó é uma corrente: cada entrada aponta para a anterior, e o nó assina a ponta. Reescrever o passado quebra a corrente ou contradiz uma ponta que alguém guardou.'),
      bloco('Governança',
        'O estatuto está em rascunho e será aprovado pelos fundadores. Mudança de método só vale com versão nova, publicada antes de ser usada, para que nenhum relatório seja refeito com regra escrita depois do resultado.',
        el('p', {}, 'Estado de cada item para o lançamento amplo: estatuto, auditoria de privacidade por alguém de fora, três nós de donos diferentes e uma rodada piloto. ', el('a', { href: '#/faq', texto: 'Veja as perguntas frequentes.' })))));
}

const GUIAS = [
  { passos: ['Instale a extensão pela página “Instalar a extensão” (em Participar) e leia a tela de consentimento até o fim.', 'Use a internet normalmente: a extensão anota só a ordem dos itens e se cada um era anúncio.', 'Abra o painel da extensão e veja exatamente o que seria enviado.', 'Clique em Enviar ao observatório. O navegador pede permissão para aquele endereço, e só então a doação sai.'], cuidado: 'O que entra num nó é público e não se apaga. Por isso nada que identifique você entra.' },
  { passos: ['Escolha um tópico de interesse público e uma hora em que as pessoas possam buscar juntas.', 'Crie a rodada nesta página: ela gera o código e o convite pronto para mandar.', 'Acompanhe ao vivo quantas pessoas já enviaram. Cinco perfis é o mínimo para um resultado que valha.', 'Com cinco pessoas ou mais, clique em “Fechar a rodada e publicar” na página da rodada: o seu navegador faz a conta e assina o relatório.'], cuidado: 'Nunca descarte sessões que contrariam a hipótese. O relatório lista todas, e quem refizer a conta vai notar.' },
  { passos: ['Uma nota explica um conteúdo e precisa de ao menos uma fonte primária, um registro datado ou dados auditáveis.', 'Escreva o que a fonte diz, não o que você acha dela.', 'Ao avaliar a nota de outra pessoa, escolha entre respaldo forte, parcial, fraco ou contesta.', 'Para contestar, traga evidência. A contestação fica visível ao lado da nota, sem apagá-la.'], cuidado: 'Votar em grupo não adianta: contas que votam sempre juntas pesam como uma só.' },
  { passos: ['Num servidor Linux com Node 20 ou mais novo, copie o código e gere a chave do nó.', 'Configure o serviço com limite de memória e o proxy com HTTPS e limite de pedidos.', 'Informe outros nós como pares: o seu passa a copiar o que eles têm, e eles o seu.', 'Publique a ponta assinada do primeiro dia e peça que outras pessoas a guardem.'], cuidado: 'Guarde a chave fora do servidor. Sem ela, o nó perde a identidade e começa do zero.' },
];

export function formacao(raiz) {
  raiz.append(
    topoDePagina('Formação', 'Quatro trilhas, do primeiro clique ao servidor próprio. Os guias completos também estão na pasta guias/ do código do projeto.'),
    el('div', { class: 'faixa' },
      el('ol', { class: 'trilhas-completas' }, TRILHAS.map(([nome, tempo, texto], i) =>
        el('li', { class: 'trilha-completa' },
          el('div', { class: 'trilha-cabeca' }, el('h2', { texto: nome }), el('p', { class: 'trilha-tempo', texto: tempo })),
          el('p', { class: 'trilha-resumo', texto }),
          el('ol', { class: 'passos' }, GUIAS[i].passos.map((p) => el('li', { texto: p }))),
          el('p', { class: 'aviso aviso-info', texto: GUIAS[i].cuidado }))))));
}

const PERGUNTAS = [
  ['O site é pago?', 'Quase tudo é gratuito: o Espelho, a extensão, as notas, os mapas de redes e os relatórios. Só o Radar de oportunidades tem limite: 5 cidades grátis, mais 5 para quem confirma um e-mail e, depois disso, R$ 10 no Pix por 20 cidades. Cada cidade vale para todos os tipos de negócio e não conta de novo quando você volta a ela. Pagou e as cidades não apareceram? Escreva para o contato no fim da página.'],
  ['O que o site faz com o meu e-mail?', 'Ele só é pedido se você quiser mais cidades no Radar. Serve para mandar o código e reconhecer as suas análises. No nosso servidor ele não fica por inteiro: guardamos um código embaralhado, as duas primeiras letras e o provedor (como an***@gmail.com), e não mandamos propaganda. Para funcionar, ele passa por duas empresas: a Brevo, que entrega o código, e o Mercado Pago, se você pagar.'],
  ['O observatório sabe quem eu sou?', 'Não. A extensão troca cada identificador por um código antes de guardar, sorteia um código de contribuidor só seu e nunca envia nome, e-mail, conta ou o texto da sua busca. O Espelho roda inteiro no seu computador; a única coisa que pode sair dele é a doação opcional do interesse local, que leva só uma contagem por tipo de negócio e a cidade que você escolher.'],
  ['Por que confiar nos números?', 'Não precisa confiar. Cada relatório lista as sessões que usou e a impressão digital do código de análise. O botão “Refazer a conta no meu navegador” baixa as sessões, confere cada uma e refaz o cálculo. Se algo não bater, a página diz onde.'],
  ['Quem decide se uma nota é verdadeira?', 'Ninguém. Uma nota mostra a fonte e quanto respaldo recebeu de quem a leu. Contestações com evidência aparecem ao lado. Grupos de contas que votam sempre juntas pesam como uma pessoa só.'],
  ['Dá para apagar o que eu enviei?', 'Não. O registro é público e encadeado, justamente para que ninguém, nem o dono do nó, possa apagar em silêncio. Por isso nada do que é enviado identifica você.'],
  ['Quem paga o projeto?', 'O primeiro nó roda num servidor da Analisar Agro. Os pacotes do Radar e os apoios por Pix ajudam a manter o site no ar. O estatuto proíbe receber dinheiro, servidor ou patrocínio das plataformas auditadas.'],
  ['O que é um nó?', 'Um servidor que guarda uma cópia do registro e confere tudo o que recebe. Quanto mais nós, de donos diferentes, mais difícil esconder ou alterar qualquer coisa.'],
  ['Funciona com qual plataforma?', 'Hoje, buscas e recomendações do YouTube. O formato dos dados foi feito para receber outras plataformas sem mudar o método.'],
  ['De onde vêm os números do Radar?', 'Da base aberta do CNPJ, que a Receita Federal publica todo mês com todas as empresas do país, da população estimada pelo IBGE e do mapa colaborativo OpenStreetMap. O observatório guarda só contagens por cidade, ramo e bairro: nenhuma ficha de empresa. O interesse local vem das doações do Espelho e só aparece quando 5 ou mais pessoas da cidade doaram.'],
  ['Como o Radar sabe que falta um negócio?', 'Ele calcula quantos estabelecimentos de cada tipo se esperam numa cidade daquele tamanho e com aquela renda por pessoa, usando todos os municípios do Brasil, e compara com cidades parecidas do mesmo estado. Só aponta falta quando a diferença é maior do que o acaso explica. Testamos com o passado: onde ele apontaria falta em 2023, o ramo cresceu 6,9% em três anos, contra 5,9% nas cidades na média. É uma ajuda para escolher onde olhar, não uma garantia: nesses lugares também fecharam mais empresas (53% em três anos, contra 48%).'],
  ['Isso é legal?', 'A pessoa doa o que a própria tela mostrou para ela, com consentimento, sem burlar senha, limite de acesso ou sistema da plataforma. O Espelho só lê arquivos que você mesmo baixou pelo Google Takeout.'],
];

export function faq(raiz) {
  raiz.append(
    topoDePagina('Perguntas frequentes', 'O que mais perguntam sobre privacidade, confiança e funcionamento.'),
    el('div', { class: 'faixa texto-largo' },
      el('div', { class: 'perguntas' }, PERGUNTAS.map(([p, r]) => el('details', { class: 'pergunta' }, el('summary', { texto: p }), el('p', { texto: r }))))));
}

export function participar(raiz) {
  const jeito = (titulo, texto, href, acao) => el('article', { class: 'jeito' }, el('h2', { texto: titulo }), el('p', { texto }), el('a', { class: 'link-acao', href, texto: acao }));
  raiz.append(
    topoDePagina('Participar', 'Há um jeito de ajudar para cada tempo disponível. Nenhum deles exige se identificar.'),
    el('div', { class: 'faixa' },
      el('div', { class: 'jeitos' },
        jeito('Doar o seu feed', 'Instale a extensão e envie, quando quiser, a ordem do que a plataforma mostrou. Dá para instalar agora, no Chrome ou no Edge do computador, em dois minutos.', '#/instalar', 'Instalar a extensão'),
        jeito('Entrar numa rodada', 'Receba um código, faça a busca combinada na hora marcada e envie. Leva cinco minutos.', '#/rodadas', 'Ver rodadas abertas'),
        jeito('Escrever e avaliar notas', 'Crie a sua identidade de autor aqui mesmo, sem cadastro, e publique notas com fonte.', '#/notas', 'Abrir as notas'),
        jeito('Rodar um nó', 'Universidades, redações e organizações da sociedade civil podem rodar um nó e tornar a rede mais difícil de calar.', '#/formacao', 'Ver a trilha de quem opera um nó'),
        jeito('Conferir este nó', 'Guarde a prova de hoje e compare amanhã. Quem confere é a melhor defesa da rede.', '#/verificar', 'Verificar agora'),
        jeito('Ver o próprio rastro', 'Use o Espelho com os seus dados do Google e descubra o que a combinação deles revela.', '#/espelho', 'Abrir o Espelho'),
        jeito('Apoiar com Pix', 'Quase tudo no site é gratuito. Um Pix de qualquer valor ajuda a pagar o servidor e as bases de dados.', '#/apoiar', 'Apoiar o projeto'))));
}

// ---------- instalar a extensão (sem loja: baixar, extrair e carregar) ----------
export async function instalar(raiz) {
  const ficha = el('p', { class: 'miudo' });
  raiz.append(
    topoDePagina('Instalar a extensão', 'Ela anota a ordem do que o YouTube mostra para você e se cada item era anúncio. Nada sai do seu computador sem você clicar em enviar.'),
    el('div', { class: 'faixa' },
      el('section', { class: 'painel painel-destaque' },
        el('h2', { texto: 'No computador, com Chrome ou Edge' }),
        el('ol', { class: 'lista' },
          el('li', {}, 'Baixe o arquivo: ', el('a', { href: '/observatorio-extensao.zip', download: 'observatorio-extensao.zip', texto: 'observatorio-extensao.zip' }), '.'),
          el('li', { texto: 'Clique no arquivo com o botão direito e escolha “Extrair tudo”. Guarde a pasta num lugar fixo: se ela for apagada, a extensão para.' }),
          el('li', {}, 'Digite ', el('code', { texto: 'chrome://extensions' }), ' na barra de endereço (no Edge, ', el('code', { texto: 'edge://extensions' }), ') e aperte Enter.'),
          el('li', { texto: 'Ligue o “Modo do desenvolvedor” e deixe ligado. Se ele for desligado depois, o navegador desliga a extensão.' }),
          el('li', { texto: 'Clique em “Carregar sem compactação” e escolha a pasta observatorio-extensao, a que tem o arquivo manifest.json dentro.' }),
          el('li', { texto: 'Clique no ícone da extensão, leia o texto e marque “Li e quero participar”.' })),
        el('p', {}, 'Depois, entre numa ', el('a', { href: '#/rodadas', texto: 'rodada' }), ' ou use o YouTube normalmente e envie quando quiser.'), ficha),
      el('section', { class: 'painel' },
        el('h2', { texto: 'Antes de instalar, saiba' }),
        el('ul', { class: 'lista' },
          el('li', { texto: 'Ela só funciona em www.youtube.com. Não lê títulos, comentários, mensagens nem o nome da sua conta.' }),
          el('li', { texto: 'A busca que você digita não é guardada. Só fica anotado se ela é a busca combinada de uma rodada.' }),
          el('li', { texto: 'O que você envia fica público e não se apaga. É anônimo, com um pseudônimo sorteado no seu computador.' }),
          el('li', { texto: 'É uma versão de teste, com código aberto. A revisão de privacidade por alguém de fora ainda não foi feita, e ela ainda não está na loja do Chrome.' }),
          el('li', { texto: 'Não funciona no celular.' }),
          el('li', {}, 'Tudo o que ela anota está na ', el('a', { href: '#/privacidade', texto: 'política de privacidade' }), '.')))));
  try {
    const x = await api('/v1/extensao');
    ficha.textContent = `Versão ${x.versao}, ${num(x.bytes / 1024)} kB. Código do arquivo (SHA-256): ${x.sha256}`;
  } catch { /* o download funciona sem a ficha */ }
}

// ---------- política de privacidade (a loja de extensões pede este endereço) ----------
// Cada frase daqui descreve o que o código faz. Mudou o código, mude a frase e a data.
export async function privacidade(raiz) {
  const c = await api('/v1/contato').catch(() => ({}));
  raiz.append(
    topoDePagina('Política de privacidade', 'O que a extensão e o site anotam, para onde vai e como apagar. Vale desde 29 de dezembro de 2026.'),
    el('div', { class: 'faixa texto-largo' },
      bloco('Em resumo', lista([
        'A extensão só anota depois que você lê o aviso e aceita. Nada sai do seu computador sem você clicar em enviar.',
        'Não vendemos nem alugamos dados, não mostramos anúncio e não usamos rastreador de outras empresas.',
        'O que você envia para uma rodada fica público e não se apaga. Leia a parte “O que não dá para apagar” antes de enviar.',
      ])),
      bloco('A extensão do navegador',
        'Ela funciona só em www.youtube.com, na página inicial, na busca e nos vídeos curtos. Serve a um único fim: medir quanto a lista que o YouTube mostra muda de uma pessoa para outra. De cada lista, ela anota:',
        lista([
          'a posição de cada item, se é vídeo, transmissão ao vivo, vídeo curto ou anúncio, e o rótulo do anúncio, como “Patrocinado”;',
          'um código no lugar do vídeo e outro no lugar do canal;',
          'o tipo de página e a hora de início, arredondada para 15 minutos;',
          'o código e o assunto da rodada, só quando a sua busca é a combinada;',
          'um pseudônimo, sorteado no seu computador, igual em todos os seus envios.',
        ]),
        'Ela não anota título, comentário, mensagem, nome da conta, e-mail, senha nem o texto das suas outras buscas. Também não vê outros sites.',
        'O código de um vídeo esconde o título, mas não é segredo absoluto: quem já tem o endereço de um vídeo consegue calcular o código e ver se ele está numa lista.',
        'Tudo fica guardado no seu navegador. Para apagar, clique no ícone da extensão e em “Apagar tudo que foi anotado”, ou remova a extensão.'),
      bloco('Quando você envia',
        'Ao clicar em enviar, o navegador pergunta se a extensão pode acessar o endereço do observatório, e ela pede mais uma confirmação. Vão só os itens da lista acima. O pseudônimo permite ver que dois envios são da mesma pessoa, mas não quem ela é.'),
      bloco('O que não dá para apagar',
        'O que entra numa rodada é público, recebe assinatura e pode ser copiado por outros servidores da rede. É isso que impede alguém de mudar um resultado depois, e é por isso que não conseguimos apagar um envio, nem a pedido. Se tiver dúvida, não envie.',
        'O mesmo vale para as notas de contexto publicadas.'),
      bloco('O Espelho e as doações para os mapas',
        'O Espelho lê os seus arquivos do Google dentro do seu navegador. Eles não são enviados.',
        'Se você quiser, pode doar um resumo para os mapas. Ele leva a cidade que você escolheu, contagens por tipo de negócio, plataforma, tipo de uso, assunto, mês e hora do dia e, só se você deixar, palavras que mais pesquisou. A tela mostra antes tudo o que vai sair. O mapa só mostra um lugar quando 5 ou mais pessoas de lá doaram.'),
      bloco('O Radar de oportunidades', lista([
        'Para contar as cidades grátis, o endereço de internet (IP) vira um código embaralhado.',
        'Se você confirmar um e-mail, guardamos um código embaralhado, as duas primeiras letras e o provedor, como an***@gmail.com, e quais cidades abriu. Um cookie reconhece você por até um ano.',
        'A empresa Brevo recebe o seu e-mail para entregar o código.',
        'Se você pagar por Pix, o Mercado Pago recebe o seu e-mail e os dados do pagamento. Nós guardamos o número do pagamento, a hora e se as cidades foram liberadas.',
      ])),
      bloco('Registro de visitas do servidor',
        'Como quase todo site, o servidor anota as visitas: endereço de internet, hora, página pedida e navegador. Isso inclui o momento em que uma lista ou doação é enviada. O registro serve para achar defeito e barrar ataque, some em cerca de 15 dias e não é público.'),
      bloco('Por quanto tempo',
        'Os dados do Radar e as doações para os mapas ficam enquanto o projeto existir ou até você pedir para apagar. As cópias de segurança do servidor são apagadas depois de cerca de 30 dias.'),
      bloco('Seus direitos',
        'Pela Lei Geral de Proteção de Dados, você pode pedir para ver, corrigir ou apagar o que temos sobre você. Para achar os dados do Radar, precisamos do e-mail que você usou. A doação para os mapas não tem nome: para achá-la, precisamos do código guardado no navegador em que você doou.',
        c.email ? el('p', {}, 'Escreva para ', el('a', { href: `mailto:${c.email}`, texto: c.email }), '.') : 'Fale com quem mantém este nó.'),
      bloco('Mudanças',
        el('p', {}, 'Se esta política mudar, a data do começo muda junto, e as versões antigas continuam no ', el('a', { href: 'https://github.com/analisaragro-weliton/observatorio-de-feed', rel: 'noopener', texto: 'código aberto do projeto' }), '.'))));
}

// ---------- apoiar com Pix (QR fixo; não libera nada, é apoio) ----------
// O contato e o Pix são de quem mantém o nó: vêm da pasta de dados dele, não do código.
export async function apoiar(raiz) {
  const c = await api('/v1/contato').catch(() => ({}));
  const contato = c.email ? el('section', { class: 'painel' },
    el('h2', { texto: 'Contato' }),
    el('p', {}, 'Dúvidas, parcerias, correções ou pedidos sobre os seus dados: ', el('a', { href: `mailto:${c.email}`, texto: c.email }), '.')) : null;
  if (!c.pix) {
    raiz.append(topoDePagina('Apoiar o projeto', 'Este nó não recebe apoio em dinheiro. Dá para ajudar participando de uma rodada, escrevendo notas ou montando outro nó.'),
      el('div', { class: 'faixa' }, ...[contato, el('a', { class: 'botao', href: '#/participar', texto: 'Ver como participar' })].filter(Boolean)));
    return;
  }
  const campo = el('textarea', { readonly: true, rows: 3, class: 'pix-copia', 'aria-label': 'Pix copia e cola' });
  campo.value = c.pix.codigo;
  const copiar = el('button', { type: 'button', class: 'botao', texto: 'Copiar o código Pix' });
  copiar.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(c.pix.codigo); copiar.textContent = 'Copiado'; } catch { campo.select(); copiar.textContent = 'Selecionado: copie com Ctrl+C'; }
    setTimeout(() => { copiar.textContent = 'Copiar o código Pix'; }, 3000);
  });
  raiz.append(
    topoDePagina('Apoiar o projeto', 'O Observatório tem código aberto e quase tudo nele é gratuito; só o Radar cobra de quem analisa muitas cidades. O servidor, as bases de mapas e de empresas e o tempo de quem mantém tudo isso custam. Se o site foi útil, um Pix de qualquer valor ajuda a manter tudo no ar.'),
    el('div', { class: 'faixa' },
      el('section', { class: 'painel apoio' },
        el('div', { class: 'apoio-qr' }, el('img', { src: '/pix-apoio.png', alt: 'QR Code do Pix para apoiar o projeto', width: 240, height: 240 })),
        el('div', {},
          el('h2', { texto: 'Pix de qualquer valor' }),
          el('ol', {},
            el('li', { texto: 'Abra o aplicativo do seu banco, na área Pix.' }),
            el('li', { texto: 'Escolha pagar com QR Code e aponte a câmera para este código.' }),
            el('li', { texto: 'Digite o valor que quiser e confirme.' })),
          el('p', { texto: `No celular, sem como apontar a câmera? Copie o código abaixo e cole em "Pix copia e cola" no app do banco. A chave Pix é ${c.pix.chave}.` }),
          campo, el('div', { class: 'acoes' }, copiar),
          c.titular ? el('p', { texto: `O Pix cai na conta de ${c.titular}${c.pix.instituicao ? `, no ${c.pix.instituicao}` : ''}, que mantém este nó. O banco mostra esse nome antes de você confirmar.` }) : null,
          el('p', { class: 'miudo', texto: 'Apoio é voluntário: não libera nada a mais no site e não é cobrança. O observatório não aceita dinheiro das plataformas que audita.' }))),
      contato));
}
