# Nó da rede (Fase 3)

Um nó guarda três tipos de objeto e conversa com outros nós. Qualquer pessoa
pode subir um nó. Nenhum nó manda nos outros.

| Objeto | O que é | Assinado? |
|---|---|---|
| `lote` | doação anonimizada da extensão | não (o contribuidor é pseudônimo) |
| `nota` | nota de contexto, com evidência obrigatória; revisão aponta para a versão anterior | sim, pelo autor |
| `avaliacao` | respaldo a uma nota: forte, parcial, fraco ou **contesta** (com evidência) | sim, pelo autor |

## Por que ninguém consegue mandar sozinho

1. **Endereço = hash do conteúdo.** Mudar um objeto muda o endereço. Não dá para
   trocar uma nota "por baixo".
2. **Log em corrente.** Cada entrada aponta para o hash da anterior, e o nó
   assina a ponta (`/v1/no` → `cabeca`). Quem guarda uma ponta assinada pega o nó
   que reescrever o passado: `bin/verificar-no.mjs --comparar-com`.
3. **Notas assinadas pelo autor.** Um nó não consegue alterar uma nota, só
   deixar de tê-la. E se deixar de tê-la, os outros nós continuam servindo.
4. **Recusa pública.** O que o nó recusa vai para `/v1/recusados`, com o motivo.
   `bin/comparar-nos.mjs` mostra o que falta em cada nó e por quê: filtrar em
   silêncio fica visível.
5. **Espectro, não veredito.** A nota vem com quanto respaldo tem em cada nível.
   Contas que votam sempre igual pesam como bloco (√n), e as contestações
   aparecem com a evidência delas.

## Rodar

```
PORTA=8740 DADOS=./dados-no PARES=https://outro-no.exemplo node bin/no.mjs
```

| Variável | Padrão | Para quê |
|---|---|---|
| `PORTA` | 8740 | porta HTTP |
| `DADOS` | `./dados-no` | pasta do depósito (contém a chave do nó: faça cópia de segurança) |
| `PARES` | vazio | URLs dos outros nós, separadas por vírgula |
| `SINCRONIZAR_SEG` | 60 | intervalo entre rodadas de sincronização |
| `ESCUTAR` | 127.0.0.1 | só aceita conexão local; o nginx fica na frente |
| `CONFIAR_PROXY` | desligado | `1` para ler `X-Real-IP`, e só de conexão local |

## API aberta

| Rota | O que dá |
|---|---|
| `GET /v1/no` | identidade, quantos objetos, estado dos pares, cabeça assinada |
| `GET /v1/log?desde=N` | até 500 entradas do log, a partir de N |
| `GET /v1/objetos/<hash>` | o objeto |
| `POST /v1/objetos` | envia um objeto: 201 novo, 200 já existia, 409 falta dependência, 422 recusado |
| `GET /v1/notas?alvo_tipo=…&alvo_valor=…` | notas de um alvo, com versões e espectro |
| `GET /v1/recusados` | o que este nó recusou, e por quê |
| `GET /v1/relatorio` | comparação dos pares de auditoria e anúncios por posição, com o estado do log usado |

## Ferramentas

```
node bin/chaves.mjs minha-chave.json                       # sua identidade de autor
node bin/publicar.mjs <nó> nota.json --chave minha-chave.json
node bin/publicar.mjs <nó> doacao-observatorio-AAAA-MM-DD.json
node bin/verificar-no.mjs <nó> --guardar cabeca.json       # audita e guarda a ponta
node bin/verificar-no.mjs <nó> --comparar-com cabeca.json  # depois: reescreveu?
node bin/comparar-nos.mjs <nó1> <nó2> <nó3>
```

## Limites conhecidos (escala de piloto)

- O nó carrega o índice inteiro na memória e relê os objetos do disco para o
  espectro e o relatório. Serve para milhares de objetos, não para milhões.
- A detecção de bloco compara todo autor com todo autor (n²). Serve para
  centenas de avaliadores.
- Limite de 60 envios por minuto por IP. Não impede quem tem muitos IPs; o
  peso de bloco é a outra metade da defesa.
- Um nó com o relógio muito errado pode recusar nota "no futuro" que outro
  aceitou. A recusa aparece em `/v1/recusados`.

## Primeiro nó (no ar desde 08/12/2026)

Identidade do nó: `Zric8ml0xEVMieA78hWZ3K8YGZrVhZ6pt2RqM3o3bLo`.
Cabeça assinada guardada no dia da instalação, com o log vazio:
[cabeca-no-vps-inicial.json](cabeca-no-vps-inicial.json).

| O quê | Onde |
|---|---|
| Código | `/opt/observatorio` (dono root, só leitura para o serviço) |
| Dados e chave do nó | `/var/lib/observatorio` (usuário `observatorio`, 700) |
| Cópia da chave | `/var/backups/observatorio/chave-do-no.json` |
| Serviço | `observatorio-no.service`, porta 127.0.0.1:8740, teto 256 MB e 50% de CPU, só escreve na pasta de dados |
| nginx | `sites-available/observatorio`, limite próprio de 10 req/s, corpo até 1 MB |

Usuário, pasta, porta e zona de limite são só do nó, para ele poder dividir a máquina
com outros serviços. Ao mexer no nginx, rode `nginx -t`, depois
`systemctl restart nginx` e `systemctl is-active nginx` (o reload esconde
configuração quebrada até o próximo boot).

Atualizar o código (guarda a versão anterior antes de trocar):

```
git archive --format=tar HEAD src servidor bin esquema publico extensao package.json LICENCA.md LICENSE | ssh usuario@seu-servidor 'set -e
rm -rf /var/backups/observatorio/codigo-anterior; cp -a /opt/observatorio /var/backups/observatorio/codigo-anterior
tar -x -C /opt/observatorio; chown -R root:root /opt/observatorio; chmod -R go-w /opt/observatorio
systemctl restart observatorio-no; sleep 6; systemctl is-active observatorio-no'
```

A versão no ar aparece em `/v1/no`.

Endereço público: **https://observatorio.analisaragro.com.br** (certificado Let's Encrypt
renovado pelo `certbot.timer`; http redireciona para https).

## Quem entra

O primeiro nó roda com `ACESSO=aberto`: qualquer pessoa vê e usa o site. Só o Radar tem
limite por cidade (`servidor/cotas.mjs`): 5 grátis por endereço, mais 5 com e-mail
confirmado e, depois, pacote no Pix. O limite só vale com as duas chaves em
`/var/lib/observatorio/segredos/` (`mercadopago-token` e `brevo.json`); sem elas o Radar
fica livre. O servidor confere os Pix em aberto sozinho, a cada minuto.

Para um nó só de convidados, use `ACESSO=fechado`. Pessoas entram com usuário, senha e
código do celular; máquinas (extensão, outros nós, `verificar-no`) com
`Authorization: Bearer obs_…`:

    sudo -u observatorio env DADOS=/var/lib/observatorio node /opt/observatorio/bin/acesso.mjs usuario criar <nome>
    sudo -u observatorio env DADOS=/var/lib/observatorio node /opt/observatorio/bin/acesso.mjs chave criar <onde-vai-usar>

## Contato e Pix de quem mantém o nó

Não ficam no código. Crie `contato/contato.json` na pasta de dados; todos os campos são
opcionais, e sem eles o site só esconde o contato e a doação:

    { "email": "voce@exemplo.org", "titular": "Seu nome",
      "pix": { "codigo": "<Pix copia e cola>", "chave": "<sua chave>", "instituicao": "<seu banco>" } }

O QR Code vai em `contato/pix-apoio.png`. Tudo o que está nesse arquivo é público.

## Cópia dos dados

`observatorio-copia.timer` copia todo dia, às 03:30 UTC, o que não dá para refazer
(créditos, doações, logins, registro) para `/var/backups/observatorio/dados`, confere que o
arquivo abre e guarda 30. As chaves de pagamento e de e-mail ficam de fora. O computador
do responsável busca essa cópia com `servidor/copiar-dados-para-o-pc.ps1`, que lê o endereço do servidor de
`servidor.txt`, na pasta de destino.

## Radar de oportunidades (desde 09/12/2026)

A base de empresas vem da Receita Federal (CNPJ aberto) e é agregada em
contagens por `bin/cnpj-agregar.mjs`, que leva uns 20 minutos e precisa de uns
2,5 GB livres. Ele roda todo dia 22 pelo timer:

    cp servidor/observatorio-cnpj.service servidor/observatorio-cnpj.timer /etc/systemd/system/
    systemctl daemon-reload && systemctl enable --now observatorio-cnpj.timer
    systemctl start observatorio-cnpj     # rodar agora
    journalctl -u observatorio-cnpj -f    # acompanhar

Além da foto do mês, ele grava `cnpj/serie/<UF>.json`: quantos estabelecimentos existiam,
abriram e fecharam em cada um dos últimos 5 anos, pelas datas de cada empresa
(`src/radar-serie.mjs`). A conta de "pouca oferta" está em `src/radar-modelo.mjs` e pode
ser posta à prova com o passado:

    node bin/provar-radar.mjs /var/lib/observatorio/radar 3

Resultado com a base de dezembro de 2026 (1.755 cidades com 20 mil habitantes ou mais, 24
ramos, veredito de 3 anos antes):

| Conta | Apontava falta: cidades pobres / ricas | Cresceu depois: falta / média / muita |
|---|---|---|
| Antiga, só o porte | 54,7% / 7,6% | 4,8% / 5,8% / 6,4% |
| Porte e renda, contra o Brasil | 18,5% / 20,9% | 6,7% / 6,2% / 3,9% |
| Porte e renda, contra o estado (em uso) | 14,1% / 19,3% | 6,9% / 5,9% / 4,1% |

Com 2 e com 4 anos a ordem é a mesma. O sinal é fraco: parte dele é efeito de quem parte de
um número menor, e onde faltava também saíram mais empresas (53,4% contra 48,4%). Serve
para escolher onde investigar, não para prever sucesso.

Se a Receita trocar o token do compartilhamento, rode com `CNPJ_TOKEN=<novo>`.
O mapa (OpenStreetMap) e o IBGE ficam em cache em /var/lib/observatorio/radar/cache.

## Leitura das placas nas fotos de rua

O Radar lê o texto das placas com o RapidOCR, numa pasta Python à parte (não mexe no
Python do sistema):

    python3 -m venv /opt/observatorio-ocr
    /opt/observatorio-ocr/bin/pip install rapidocr_onnxruntime
    chmod -R a+rX /opt/observatorio-ocr

Sem essa pasta, `servidor/ler-placas.py` roda no Python do sistema com o Tesseract
(`apt install tesseract-ocr tesseract-ocr-por python3-pil`), que lê bem menos.
A chave do Mapillary fica em `/var/lib/observatorio/radar/mapillary-token` (modo 600,
dono observatorio).

## Base local do OpenStreetMap (mapa do Radar)

O servidor público do Overpass não aguenta as consultas de um site aberto. O mapa
da cidade lê, então, uma base local por município em `/var/lib/observatorio/radar/osm`,
montada por `servidor/osm-atualizar.sh` (Geofabrik → osmium → `bin/osm-local.mjs`).
Precisa do `osmium-tool` (apt). Atualiza todo dia 5:

    cp servidor/observatorio-osm.service servidor/observatorio-osm.timer /etc/systemd/system/
    systemctl daemon-reload && systemctl enable --now observatorio-osm.timer

Sem a base, o mapa volta a tentar o Overpass.
