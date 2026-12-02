#!/usr/bin/env bash
# Grupo 5 · Ejecuta las tres pruebas en orden y guarda la evidencia en resultados/
#   1) línea base 10 VU   2) carga objetivo 400 VU   3) pico 600 VU (versión corta)
# Uso (desde la raíz del repositorio):  bash k6/ejecutar-todo.sh
set -u
mkdir -p resultados

correr() {   # correr <nombre> <VUS> <RAMPA> <SOSTENIDO> <BAJADA>
  local nombre=$1
  echo ">>> [$nombre] limpiando base de datos"
  docker compose exec -T db psql -U ruta -d rutasegura -q -f - < k6/reset-carga.sql > /dev/null
  bash k6/medir-recursos.sh "resultados/$nombre-recursos.csv" &
  local monitor=$!
  echo ">>> [$nombre] inicia $(date +%H:%M:%S) con $2 VU"
  K6_WEB_DASHBOARD=true K6_WEB_DASHBOARD_EXPORT="resultados/$nombre-reporte.html" \
    k6 run -e VUS="$2" -e RAMPA="$3" -e SOSTENIDO="$4" -e BAJADA="$5" \
      --summary-export="resultados/$nombre-resumen.json" k6/carga.js \
      > "resultados/$nombre-consola.txt" 2>&1
  kill $monitor 2>/dev/null
  echo ">>> [$nombre] termina $(date +%H:%M:%S)"
  sleep 30   # deja descansar la API entre pruebas
}

correr linea-base  10  1m  5m  1m
correr objetivo    400 5m  20m 3m
correr pico        600 2m  5m  1m
echo ">>> TODO TERMINADO"
