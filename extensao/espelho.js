import { lerArquivo, montarEspelho } from './lib/espelho.mjs';

const $ = (id) => document.getElementById(id);
const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);
const num = (x, casas = 1) => (x == null ? '—' : x.toLocaleString('pt-BR', { maximumFractionDigits: casas }));
const SITUACAO = { casa: 'Em casa', trabalho: 'No trabalho', em_transito: 'Em trânsito', outro_lugar: 'Em outro lugar', sem_dado: 'Sem localização' };
const MODO = { WALKING: 'a pé', IN_PASSENGER_VEHICLE: 'de carro', IN_VEHICLE: 'de carro', IN_BUS: 'de ônibus', CYCLING: 'de bicicleta', IN_SUBWAY: 'de metrô', IN_TRAIN: 'de trem', FLYING: 'de avião', MOTORCYCLING: 'de moto' };
const TIPOS = { atividade: 'histórico (vídeos e pesquisas)', localizacao: 'linha do tempo', pontos_brutos: 'pontos brutos (Records.json) — ainda não lido, use a linha do tempo', desconhecido: 'formato não reconhecido', ilegivel: 'não é JSON' };

function tabela(cab, linhas) {
  const t = document.createElement('table');
  const h = t.createTHead().insertRow();
  for (const c of cab) { const th = document.createElement('th'); th.textContent = c; h.appendChild(th); }
  const b = t.createTBody();
  for (const l of linhas) { const r = b.insertRow(); for (const c of l) r.insertCell().textContent = c; }
  return t;
}
const frase = (texto) => { const p = document.createElement('p'); p.textContent = texto; return p; };

$('arquivos').addEventListener('change', async (e) => {
  const dados = { eventos: [], visitas: [], trajetos: [] };
  const lidos = [];
  for (const f of e.target.files) {
    const r = lerArquivo(await f.text());
    let n = 0;
    if (r.eventos) { dados.eventos.push(...r.eventos); n = r.eventos.length; }
    if (r.visitas) { dados.visitas.push(...r.visitas); dados.trajetos.push(...r.trajetos); n = r.visitas.length + r.trajetos.length; }
    lidos.push([f.name, TIPOS[r.tipo] || r.tipo, n]);
  }
  e.target.value = ''; // o arquivo não fica preso no campo
  $('lidos').replaceChildren(tabela(['Arquivo', 'Reconhecido como', 'Registros'], lidos));
  desenhar(montarEspelho(dados));
});

function desenhar(m) {
  $('resultado').hidden = false;

  const r = m.rotina, d = m.deslocamento;
  const rot = [];
  if (!r) rot.push(frase('Sem arquivo de localização: esta parte e a ligação ficam vazias.'));
  else {
    rot.push(frase(`Em ${num(m.periodoDias, 0)} dias, você esteve em ${r.lugares} lugares diferentes.`));
    if (r.achouCasa) rot.push(frase('Dá para saber onde você dorme: é o lugar onde o celular passa a maior parte das noites.'));
    if (r.achouTrabalho) rot.push(frase(`Dá para saber onde você trabalha: o lugar fora de casa onde passa o dia útil, a ${num(r.casaTrabalhoKm)} km de casa.`));
    rot.push(frase(`Seu raio de vida (raio de giração) é de ${num(r.raioKm)} km: em geral você está a essa distância do seu ponto médio.`));
    if (d) rot.push(frase(`Você passa ${num(d.horasPorDia)} h por dia se deslocando e anda ${num(d.kmPorDia)} km por dia, principalmente ${d.modos.slice(0, 2).map(([k]) => MODO[k] || k.toLowerCase()).join(' e ')}.`));
    rot.push(frase('Este quadro não mostra o mapa nem os endereços. Quem tem estes dados, tem.'));
  }
  $('rotina').replaceChildren(...rot);

  const a = m.assistidos, p = m.pesquisas;
  $('consumo').replaceChildren(
    frase(`${a.total} vídeos assistidos (${num(a.porDia)} por dia) e ${p.total} pesquisas (${num(p.porDia)} por dia).`),
    frase(a.concentracao5 == null ? '' : `${pct(a.concentracao5)} do que você assiste vem de só 5 canais.`),
    a.topoCanais.length ? tabela(['Canal', 'Vídeos'], a.topoCanais) : frase(''),
    p.palavras.length ? tabela(['Palavra mais pesquisada', 'Vezes'], p.palavras) : frase(''),
  );

  if (m.ligacao) {
    const sit = Object.keys(SITUACAO);
    const ta = m.assistidos.total || 1, tp = m.pesquisas.total || 1;
    $('ligacao').replaceChildren(tabela(['Onde você estava', 'Vídeos', '%', 'Pesquisas', '%'],
      sit.map((s) => [SITUACAO[s], m.ligacao.assistidos[s], pct(m.ligacao.assistidos[s] / ta), m.ligacao.pesquisas[s], pct(m.ligacao.pesquisas[s] / tp)])));
  } else {
    $('ligacao').replaceChildren(frase('Precisa do histórico e da linha do tempo juntos.'));
  }

  $('horas').replaceChildren(tabela(['Hora', 'Vídeos', 'Pesquisas'],
    a.porHora.map((n, h) => [`${String(h).padStart(2, '0')}h`, n, p.porHora[h]]).filter(([, x, y]) => x || y)));
}
