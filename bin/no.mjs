#!/usr/bin/env node
// Sobe um nó. Configuração por variável de ambiente:
//   PORTA=8740  DADOS=./dados-no  PARES=https://no2.exemplo,https://no3.exemplo
//   SINCRONIZAR_SEG=60  CONFIAR_PROXY=1 (só atrás do nginx da mesma máquina)
//   ESCUTAR=127.0.0.1 (padrão; use 0.0.0.0 só se não houver nginx na frente)
//   ACESSO=fechado  (só entra quem tem conta ou chave; contas: bin/acesso.mjs)
//   CHAVES_PARES=https://no2.exemplo=obs_…,https://no3.exemplo=obs_…
import { criarNo } from '../servidor/no.mjs';

const porta = +(process.env.PORTA || 8740);
const pares = (process.env.PARES || '').split(',').map((s) => s.trim()).filter(Boolean);
const intervalo = +(process.env.SINCRONIZAR_SEG || 60) * 1000;
const { deposito, servidor, sincronizar, aquecer } = criarNo({
  dir: process.env.DADOS || './dados-no',
  pares,
  confiarProxy: process.env.CONFIAR_PROXY === '1',
  acesso: process.env.ACESSO === 'fechado' ? 'fechado' : 'aberto',
  chavesPares: Object.fromEntries((process.env.CHAVES_PARES || '').split(',').map((s) => s.trim()).filter(Boolean)
    .map((s) => { const i = s.lastIndexOf('='); return [new URL(s.slice(0, i)).origin, s.slice(i + 1)]; })),
});
if (process.env.ACESSO === 'fechado') console.log('acesso FECHADO: só com usuário, senha e código, ou chave de máquina');

servidor.listen(porta, process.env.ESCUTAR || '127.0.0.1', () => {
  console.log(`nó ${deposito.id} na porta ${porta}, ${deposito.log.length} objetos, ${pares.length} par(es)`);
});

// Contas do Radar prontas antes do primeiro visitante; de hora em hora, para pegar a base do mês novo.
const aquecerRadar = () => aquecer().catch((e) => console.log(`radar: contas adiantadas falharam (${e.message})`));
setTimeout(aquecerRadar, 1000);
setInterval(aquecerRadar, 3600e3);

let rodando = false;
async function rodada() {
  if (rodando || !pares.length) return;
  rodando = true;
  try {
    const r = await sincronizar();
    for (const [par, x] of Object.entries(r)) if (x.novos || x.recusados || x.erro) console.log(`sync ${par}:`, x);
  } finally { rodando = false; }
}
setInterval(rodada, intervalo);
setTimeout(rodada, 2000);
