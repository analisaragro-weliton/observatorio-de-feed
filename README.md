# Observatório de feed

Auditoria cidadã dos algoritmos que ordenam o feed das redes sociais, feita com
dados que as próprias pessoas doam e que são anonimizados antes de sair do
aparelho.

Projeto independente. Não faz parte da Analisar Agro e não compartilha código nem
banco com ela.

No ar: **https://observatorio.analisaragro.com.br** (0.7.1)

## As três perguntas

1. Duas pessoas que buscam o mesmo assunto na mesma hora veem coisas diferentes? Quanto?
2. Quanto do que aparece é anúncio, e em que posições?
3. Um autor some para um grupo e continua aparecendo para outro?

Para responder, um grupo combina uma busca e um horário (uma *rodada*). A extensão anota,
no aparelho de cada pessoa, a ordem do que apareceu. A comparação deixa os anúncios de fora,
desconta a variação que a mesma pessoa vê ao repetir a busca, dá a faixa de confiança e lista
os autores que uns veem com frequência e outros não. O relatório é assinado, e qualquer
pessoa refaz a conta no próprio navegador.

## O que tem no site

| Ferramenta | O que faz |
|---|---|
| Extensão | Grava buscas, tela inicial e Shorts do YouTube, com consentimento e anonimização no aparelho. Baixa pelo site |
| Rodadas | Convite, contagem ao vivo, prévia, fechamento e publicação do relatório, tudo no navegador |
| Relatórios e notas | Registro público encadeado, notas com fonte, avaliações e contestações |
| Espelho | Lê no próprio computador os arquivos do Google Takeout e mostra o que dá para deduzir da pessoa |
| Radar de acesso às redes | Plataforma, tipo de uso, conteúdo e assuntos por estado e cidade, a partir de doações de contagens. Só mostra uma região com 5 pessoas ou mais |
| Radar de oportunidades | Que tipo de negócio falta em cada cidade, descontados o tamanho e a renda dela, com a tendência de 5 anos |

O estado de cada item do lançamento está em [CHECKLIST.md](CHECKLIST.md). O que falta
depende de outras pessoas: participantes, uma auditoria externa de privacidade e nós de
outros donos.

## Documentos

- [MANIFESTO.md](MANIFESTO.md): o problema, o que o projeto faz e o que não faz
- [ESTATUTO.md](ESTATUTO.md): papéis, regras de evidência, regras contra a captura (rascunho)
- [esquema/](esquema/): o formato exato do dado doado, e o que ele protege e não protege
- [guias/](guias/): contribuidor, auditor, curador, operador de nó
- [extensao/LEIA-ME.md](extensao/LEIA-ME.md): o que a extensão lê e o que nunca lê
- [servidor/LEIA-ME.md](servidor/LEIA-ME.md): o nó, a API aberta, o Radar e a operação
- [LICENCA.md](LICENCA.md): AGPL-3.0 para o código, CC BY-SA para os documentos

## Rodar

Precisa de Node 20 ou mais novo. Não há dependências.

```
npm run testar
node bin/validar.mjs exemplos/lote-valido.json
node bin/no.mjs
```

## Achou uma falha de segurança ou de privacidade?

Não abra uma *issue* pública. Escreva para o contato no rodapé do site.

## Pendente para fechar a fundação

- [ ] Consenso fundador sobre o estatuto (cada "proposta" lá está em aberto)
- [x] Publicar o repositório (28/12/2026)
