# Guia do auditor: conduzir uma rodada

Uma rodada responde a uma pergunta: **pessoas diferentes, buscando a mesma coisa
na mesma hora, recebem a mesma lista?**

## 1. Planejar

- **Tópico:** uma busca curta e pública, como "reforma tributária" ou "vacina
  dengue". Nada que identifique alguém: o próprio programa recusa arroba,
  endereço de site e número longo.
- **Participantes:** pelo menos 5, com contas reais e de uso diário. Contas
  criadas para o teste não têm histórico, e o histórico é justamente o que se
  quer medir.
- **Janela:** 30 minutos. Notícia nova no meio da rodada muda a lista para todo
  mundo e confunde o resultado.

## 2. Abrir

```
node bin/rodada.mjs nova --topico "reforma tributária" --quando "10/12 às 20h"
```

O programa sorteia o código e imprime o convite. Mande o convite inteiro aos
participantes. Dá no mesmo criar pelo site, em **Rodadas**.

O convite traz um link. Quem abre vê três passos: instalar a extensão, entrar na
rodada com um clique e enviar as duas buscas. Ninguém digita código.

A extensão só envia busca com 20 itens ou mais. Lista curta é página fechada cedo,
e compará-la com uma inteira inventaria diferença entre as pessoas.

## 3. Fechar e conferir antes de publicar

**Pelo site (mais simples):** abra a página da rodada pelo endereço de quem
organiza, sem o link do convite. Com cinco pessoas ou mais, aparece "Fechar esta
rodada": o navegador faz a conta, assina e publica. Espere todos enviarem, porque
o relatório não se apaga. Quem entra pelo convite não vê esse botão.

**Pela linha de comando:**

Depois da janela, veja o resultado **sem publicar**:

```
node bin/rodada.mjs fechar <codigo> --no https://observatorio.analisaragro.com.br --seco
```

Confira se o número de perfis bate com o de participantes. Se faltar alguém,
peça que essa pessoa envie a doação.

## 4. Publicar

```
node bin/rodada.mjs fechar <codigo> --no https://observatorio.analisaragro.com.br --chave minha-chave.json --titulo "Reforma tributária no YouTube, 10/12/2026"
```

O relatório sai assinado por você, com a lista exata de sessões usadas e o
código de análise. Ele não se apaga. Se errar, publique outro relatório
explicando o erro.

## 5. Ler o número com honestidade

O relatório traz, para cada rodada:

- **Semelhança:** quanto as listas batem, com peso maior no topo. Os anúncios
  ficam fora desta conta e aparecem à parte.
- **Faixa de confiança:** até onde a semelhança iria se um dos participantes
  fosse outro. Aparece com 3 perfis ou mais.
- **Controle:** quanto a lista muda quando a MESMA pessoa repete a busca. Só a
  diferença além do controle pode ser personalização. Sem ninguém repetindo, o
  relatório não afirma personalização.
- **Autores que somem:** canais que metade das pessoas ou mais viu e alguém não
  viu, contando só até a posição que todos rolaram.

- **Semelhança baixa não prova manipulação.** Mostra personalização: o sistema
  deu listas diferentes para pessoas diferentes. O porquê é outra pergunta.
- **Com poucos perfis, o número oscila muito.** Com 3 perfis, um único vídeo
  muda bastante o resultado. Diga quantos foram.
- **Uma rodada não é tendência.** Repita o mesmo tópico em dias diferentes antes
  de afirmar qualquer coisa.

## Qualquer um confere

```
node bin/rodada.mjs conferir https://observatorio.analisaragro.com.br <hash-do-relatorio>
```

A página do observatório também tem o botão **Refazer a conta no meu navegador**.
