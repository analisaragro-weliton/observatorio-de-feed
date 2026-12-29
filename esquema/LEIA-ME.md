# Esquema dos dados doados

O arquivo [observacao.schema.json](observacao.schema.json) define, campo por
campo, tudo que um lote pode conter. **A regra é por lista de permitidos:**
qualquer campo que não esteja lá é recusado. Ninguém precisa lembrar de proibir
"email", "nome" ou "mensagem"; eles não passam porque não foram permitidos.

## O que entra

Por sessão: um pseudônimo do contribuidor, um código da sessão, a plataforma, de
onde veio a lista (feed inicial, busca…) e a hora de início arredondada em 15
minutos.

Por item mostrado: a posição, um código da publicação, um código do autor, o tipo
de mídia e se era anúncio (com o rótulo que apareceu).

## O que nunca entra

Nome ou identificador da conta de quem doou, mensagens privadas, comentários,
texto digitado, senhas, cookies, endereço da página com parâmetros, localização,
lista de amigos, hora exata.

## Os códigos: o que protegem e o que não protegem

Há dois tipos de código, e a diferença importa.

**O pseudônimo do contribuidor** é sorteado no aparelho. Não vem da conta, então
não existe conta para descobrir a partir dele. É ele que protege quem doa.

**O código da publicação e do autor** é um hash (SHA-256) do identificador
público, com um sal que também é público. Precisa ser assim: para comparar dois
perfis, a mesma publicação tem de gerar o mesmo código nos dois aparelhos.

A consequência, dita sem rodeio: **esse código não esconde a publicação.** Quem
tiver o identificador público de um post pode calcular o código e achá-lo nos
dados. Isso é aceitável porque a publicação já é pública. O que seria sensível é
saber *quem* a viu, e isso continua protegido pelo pseudônimo.

O risco que sobra é a reidentificação pelo padrão: uma pessoa que segue um
conjunto raro de autores pode ser reconhecida pela combinação. Por isso:

- a hora vai arredondada;
- o pseudônimo pode ser trocado a qualquer momento;
- os relatórios públicos saem em agregado, nunca o lote bruto de um pseudônimo;
- a auditoria de privacidade antes do lançamento tem de medir esse risco com
  dados reais do piloto.

## Validar um lote

```
node bin/validar.mjs exemplos/lote-valido.json
```

Sai com código 0 quando o lote serve e 1 quando não serve, listando cada motivo.
Além do esquema, o validador barra:

- posição repetida ou fora de ordem;
- `patrocinado: false` com rótulo de patrocínio (ou o contrário);
- `topico` sem `par_auditoria`, ou com cara de dado pessoal (arroba, email,
  endereço de página, sequência longa de dígitos);
- `par_auditoria` fora do contexto `busca`.
