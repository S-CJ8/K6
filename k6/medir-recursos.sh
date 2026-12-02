#!/usr/bin/env bash
# Grupo 5 · Guarda cada 10 s el uso de CPU y memoria de la API y de la base de datos (docker stats).
# Uso:  bash k6/medir-recursos.sh resultados/objetivo-recursos.csv     (Ctrl+C para detener)
SALIDA="${1:-resultados/recursos.csv}"
echo "hora,contenedor,cpu,memoria,conexiones_bd" > "$SALIDA"
while true; do
  HORA=$(date +%H:%M:%S)
  CONEX=$(docker compose exec -T db psql -U ruta -d rutasegura -tAc \
    "select count(*) from pg_stat_activity where datname='rutasegura' and backend_type='client backend'" 2>/dev/null)
  docker stats --no-stream --format '{{.Name}},{{.CPUPerc}},{{.MemUsage}}' \
    rutasegura-base-api-1 rutasegura-base-db-1 2>/dev/null \
    | while IFS= read -r linea; do echo "$HORA,$linea,$CONEX" >> "$SALIDA"; done
  sleep 10
done
