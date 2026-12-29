# Guia do operador: rodar um nó

Cada nó novo, de um dono diferente, torna a rede mais difícil de calar. Uma
universidade, um coletivo de jornalismo ou uma pessoa com um servidor pequeno
servem.

## Do que precisa

- Um servidor Linux com Node 20 ou mais novo. 256 MB de memória sobram para
  um piloto.
- Um endereço com HTTPS (nginx e certbot, por exemplo).
- Nenhuma dependência para instalar: o nó usa só o Node.

## Subir

```
git clone https://github.com/analisaragro-weliton/observatorio-de-feed.git /opt/observatorio
PORTA=8740 DADOS=/var/lib/observatorio PARES=https://observatorio.analisaragro.com.br node /opt/observatorio/bin/no.mjs
```

O modelo de serviço do systemd usado no primeiro nó (usuário próprio, teto de
memória, só escreve na pasta de dados) está em `servidor/LEIA-ME.md`.

## Entrar na rede

1. Coloque nos `PARES` do seu nó o endereço de um ou mais nós que já existem.
2. Peça aos operadores desses nós que ponham o seu endereço nos `PARES` deles.
   A cópia funciona nos dois sentidos.
3. Confira:

```
node bin/comparar-nos.mjs https://seu-no.exemplo https://observatorio.analisaragro.com.br
```

Quando os dois estiverem sincronizados, os dois aparecem com "faltam 0".

## Suas obrigações

- **Não filtrar em silêncio.** Se o seu nó recusar algo, a recusa aparece em
  `/v1/recusados`. Recusar só pelas regras do programa, nunca por gosto.
- **Guardar a chave do nó** (`chave-do-no.json`). Sem ela, o nó perde a
  identidade e as pontas assinadas antigas deixam de valer como prova.
- **Não aceitar dinheiro das plataformas auditadas.**

## Auditar os outros

Guarde de tempos em tempos a ponta assinada dos outros nós:

```
node bin/verificar-no.mjs https://outro-no.exemplo --guardar ponta-AAAA-MM-DD.json
```

É isso que impede alguém de reescrever o passado da rede.
