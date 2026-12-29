# Extensão (Fase 2)

## Instalar para testar (Chrome ou Edge)

1. `node bin/montar-extensao.mjs` (copia o código compartilhado para `lib/`)
2. Abra `chrome://extensions` e ligue o **Modo do desenvolvedor** (e deixe
   ligado: sem ele o navegador desliga a extensão na abertura seguinte)
3. **Carregar sem compactação** → escolha a pasta `extensao`
4. Clique no ícone da extensão, leia, marque "Li e quero participar"

## O que ela faz

| Parte | Onde | O que guarda |
|---|---|---|
| Coletor | YouTube: tela inicial, busca, shorts | Lote anonimizado, no armazenamento da extensão, até 200 sessões |
| Doação | botão "Baixar minha doação" | Gera um arquivo; nada é enviado sozinho |
| Rodada | link do convite, ou “Continuar a rodada” | O convite aceito; envia só as buscas da rodada, no clique |
| Painel | botão "Abrir painel" | Nada: calcula na hora, sobre as suas sessões e as importadas |
| Espelho | botão "Abrir o Espelho no site" | Abre a página do site, que lê os arquivos do Google no próprio navegador e esquece ao fechar |

Permissões: só `storage`, e só roda em `www.youtube.com`. A única chamada de rede
está em `envio.js`, chamada por `doar.js` depois do clique em Enviar, e um teste reprova
se aparecer outra.

## Caminho do dado

1. `coleta/youtube.js` lê a lista que está na tela: ids de vídeo e de canal,
   tipo de mídia e rótulo de anúncio.
2. `coleta/conteudo.js` compara a busca digitada com o tópico do par, se houver
   um. A busca nunca sai do content script: segue só "casou com o tópico" ou nada.
3. `sw.js` troca cada id por um código (`lib/lote.mjs`), passa no validador e
   guarda. O id cru não é gravado.

## Conferir o extrator depois de uma mudança do YouTube

O YouTube muda o HTML sem aviso. Se o painel parar de receber sessões, abra uma
busca no YouTube e cole no console (F12) o conteúdo de `coleta/youtube.js`,
seguido de:

```js
extrairYoutube(document, location.href)
```

O número de itens tem de bater com o que aparece na tela. Em 08/12/2026, numa
busca, 16 itens (6 vídeos + 10 shorts), na ordem e sem repetição.

**Anúncio provado em tela real em 28/12/2026:** numa busca por "comprar celular",
os 5 anúncios da lista foram reconhecidos, com o rótulo "Patrocinado" e a posição.
