# Checklist de prontidão para o lançamento

Os cinco itens são os do documento de escopo. O estado de cada um está dito sem
arredondar. Conferido em 28/12/2026.

| # | Item | Estado | O que falta |
|---|---|---|---|
| 1 | Estatuto de governança e regras contra a captura, revisados e publicados | **Rascunho** | Consenso fundador; decidir as "propostas" em aberto. O código já está público |
| 2 | Auditoria independente de privacidade da coleta | **Não feita** | Alguém de fora revisar a extensão. O código dela está neste repositório e no site, com a impressão digital do arquivo |
| 3 | Pelo menos três nós independentes sincronizando | **1 de 3** | O primeiro está no ar. Faltam dois, de outros donos ([guia](guias/4-operador-de-no.md)) |
| 4 | Primeiro relatório-piloto com dados reproduzíveis | **Pronto para rodar, sem participantes** | Cinco pessoas ou mais numa rodada ([guia](guias/2-auditor.md)) |
| 5 | Canal público de contestação e revisão por pares | **No ar, sem uso** | Notas, avaliações, contestação e e-mail de contato funcionam; falta gente usando |

O que nenhum código resolve: os itens 1, 2 e 3 dependem de outras pessoas e
instituições. O documento sugere universidades e jornalismo investigativo como
parceiros.

## O que já foi provado, e como

- **Anúncio reconhecido em tela real (28/12/2026):** numa busca do YouTube com 44 itens, os
  5 anúncios foram marcados, com o rótulo e a posição. O YouTube tinha trocado a classe do
  selo; se trocar de novo, o item sai como "rótulo não lido", e não como se não fosse anúncio.
- **Radar de oportunidades contra o passado (28/12/2026):** a conta antiga apontava falta em 55%
  dos casos nas cidades pobres e em 8% nas ricas; a nova, em 14% e 19%. Onde a nova apontaria
  falta em 2023, o ramo cresceu 6,9% em três anos, contra 5,9% na média. É um sinal fraco, e o
  site diz isso. Qualquer pessoa refaz com `bin/provar-radar.mjs`.
- **Interface nova (28/12/2026):** a capa e o Radar abrem com o mapa das cidades acesas conforme o
  que falta em cada uma (`publico/ceu.js`, `/v1/radar/brasil`). As 15 telas conferidas em 1366 e em
  375 pontos de largura, sem erro no console. O mapa tem os 5.571 municípios,
  com Boa Esperança do Norte (MT), criado em 2025, desde que o contorno vem da malha v4 do IBGE.
- **Extensão instalada do zero:** baixada do site num Chrome limpo, gravou duas buscas reais.
  Nada foi enviado ao nó.
- **Rodada completa, em ensaio local com dados fictícios:** 6 perfis; o método achou o canal
  escondido de propósito, o relatório foi assinado no navegador e a conta refeita bateu.
  Ensaio não é resultado: ainda não há rodada com pessoas reais.
