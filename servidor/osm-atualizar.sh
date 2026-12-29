#!/bin/sh
# Atualiza a base local do OpenStreetMap do Radar (comércio por município).
# Baixa o Brasil da Geofabrik, separa comércio e serviços e monta um arquivo por
# cidade em $DADOS/radar/osm. Roda como o usuário do serviço (ver observatorio-osm.timer).
set -eu
D="$DADOS/osm"
mkdir -p "$D"
cd "$D"
curl -sS -L --fail -o brasil.osm.pbf.part https://download.geofabrik.de/south-america/brazil-latest.osm.pbf
mv brasil.osm.pbf.part brasil.osm.pbf
BASE=$(osmium fileinfo -g header.option.osmosis_replication_timestamp brasil.osm.pbf 2>/dev/null | cut -c1-10)
osmium tags-filter brasil.osm.pbf nwr/shop nwr/amenity nwr/office nwr/leisure nwr/healthcare nwr/tourism n/place=suburb,neighbourhood,quarter,village,hamlet -o pois.osm.pbf --overwrite
osmium export pois.osm.pbf -f geojsonseq --geometry-types=point,polygon -o pois.geojsonseq --overwrite
cd /opt/observatorio
node --max-old-space-size=2048 bin/osm-local.mjs "$D/pois.geojsonseq" "${BASE:-$(date +%F)}"
# o Brasil inteiro não fica no disco: só a base por município
rm -f "$D/brasil.osm.pbf" "$D/pois.osm.pbf" "$D/pois.geojsonseq"
# mapas guardados com a base antiga saem, para refazer com a nova
find "$DADOS/radar/cache" -name 'mapa3-*.json' -delete
