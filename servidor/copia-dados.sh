#!/bin/sh
# Cópia diária do que não dá para refazer: créditos pagos, doações, registro e identidade do nó.
# Fica de fora o que se baixa de novo (mapas, CNPJ, cache) e as chaves de pagamento e e-mail.
set -eu
umask 077
DADOS=${DADOS:-/var/lib/observatorio}
DESTINO=${DESTINO:-/var/backups/observatorio/dados}
mkdir -p "$DESTINO"
ARQ="$DESTINO/dados-$(date -u +%Y-%m-%d).tgz"
tar -czf "$ARQ.novo" -C "$DADOS" --exclude=./segredos --exclude=./osm --exclude=./radar/osm --exclude=./radar/cnpj \
  --exclude=./radar/cache --exclude=./radar/mapillary-token .
# Só vale se abrir, e se o arquivo dos créditos (quando existe) estiver dentro e inteiro.
tar -tzf "$ARQ.novo" > /dev/null
if [ -f "$DADOS/acesso-livre/cotas.json" ]; then
  tar -xzOf "$ARQ.novo" ./acesso-livre/cotas.json | node -e 'let t="";process.stdin.on("data",d=>t+=d).on("end",()=>{if(!JSON.parse(t).contas)process.exit(1)})'
fi
mv "$ARQ.novo" "$ARQ"
ls -1 "$DESTINO"/dados-*.tgz | sort -r | tail -n +31 | xargs -r rm -f --
echo "cópia pronta: $ARQ ($(wc -c < "$ARQ") bytes)"
