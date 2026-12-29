# Guia do curador: notas de contexto

## As três regras

1. **Toda nota cita fonte:** fonte primária (lei, documento oficial, artigo
   científico), registro com data, ou dados da própria rede (pelo código de 64
   caracteres). Sem fonte, a rede recusa.
2. **Nota não é veredito.** Escreva o que a fonte diz e o que o conteúdo deixa
   de fora. Não escreva "falso".
3. **Contestar exige fonte também.** Discordar sem evidência não entra.

## Sua identidade

```
node bin/chaves.mjs minha-chave.json
```

Guarde o arquivo e não mande para ninguém: quem tem o arquivo escreve em seu
nome. Se perder, você não consegue mais revisar as suas notas; crie outra
identidade e diga isso numa nota.

## Escrever uma nota

Crie um arquivo `nota.json`:

```json
{
  "tipo": "nota",
  "alvo": { "tipo": "endereco", "valor": "https://www.youtube.com/watch?v=…" },
  "texto": "O vídeo cita a alíquota da proposta de 2023; a lei aprovada fixou outra.",
  "evidencias": [
    { "tipo": "fonte_primaria", "ref": "https://www.planalto.gov.br/…", "descricao": "texto da lei, art. 12" }
  ]
}
```

E publique:

```
node bin/publicar.mjs https://observatorio.analisaragro.com.br nota.json --chave minha-chave.json
```

Para **revisar** a sua nota, publique uma nova com `"anterior": "<código da
nota antiga>"`. A antiga continua visível, marcada como versão anterior.

## Avaliar uma nota

```json
{ "tipo": "avaliacao", "nota": "<código da nota>", "nivel": "parcial",
  "justificativa": "A fonte confirma a alíquota, mas a lei tem exceções que a nota não cita." }
```

Os níveis são `forte`, `parcial`, `fraco` e `contesta`. Este último precisa de
`evidencias`. Se você mudar de ideia, publique outra avaliação: vale a mais
recente.

## Sobre votar em grupo

Contas que avaliam sempre igual pesam como um bloco. Dez contas combinadas
valem pouco mais que três. Não é punição: o voto aparece, só que pesa menos.
Avalie pelo que a fonte diz, não pelo que o grupo combinou.
