# Grupo 5 · Pruebas de carga de RutaSegura

**Integrantes:** Sara Corrales Jaramillo · Manuela Escobar Hernández
**Herramienta:** k6 · **Sistema bajo prueba:** API de RutaSegura en Docker (1 CPU, 512 MB)

El informe completo está en [informe/informe-grupo5.html](informe/informe-grupo5.html). Para la entrega se exporta a PDF.

## Archivos que agregamos

| Archivo | Para qué sirve |
|---|---|
| `k6/carga.js` | Script de carga: escenario `ramping-vus`, umbrales (thresholds) por transacción, checks, etiquetas y datos desde CSV con `SharedArray` |
| `k6/datos/rutas.csv` | Los 20 pares origen–destino que se usan en las búsquedas |
| `k6/datos/viajes.csv` | Id de los viajes futuros, para el mapa de asientos y las compras |
| `k6/datos/usuarios.csv` | usuario1 … usuario1000; cada usuario virtual inicia sesión con uno distinto |
| `k6/reset-carga.sql` | Libera asientos y borra reservas antes de cada ejecución, para que todas empiecen igual |
| `k6/medir-recursos.sh` | Guarda cada 10 s la CPU y la memoria (`docker stats`) y las conexiones a PostgreSQL |
| `k6/ejecutar-todo.sh` | Ejecuta en orden la línea base, la carga objetivo y el pico, y guarda la evidencia |
| `docker-compose.override.yml` | Solo cambia los puertos (API en **3100**, BD en **5440**) porque en nuestro equipo 3000 y 5432 estaban ocupados. No cambia los límites |
| `resultados/` | Evidencia: reporte HTML de k6, resumen JSON, salida de consola y consumo de recursos de cada ejecución |

No modificamos nada en `src/`.

## Cómo ejecutarlo

Requisitos: Docker Desktop encendido, k6 y Git Bash (en Windows).

```bash
# 1. Levantar el sistema (API, base de datos y pasarela simulada)
docker compose up -d --build
curl http://localhost:3100/salud            # debe responder {"estado":"ok"}
# Si responde {"error":"Error interno"}, la API arrancó antes que la BD: docker compose restart api

# 2. Prueba de humo
k6 run -e BASE_URL=http://localhost:3100 k6/humo.js

# 3a. Todas las pruebas, una tras otra (unos 45 min)
bash k6/ejecutar-todo.sh

# 3b. O cada una por separado
docker compose exec -T db psql -U ruta -d rutasegura -f - < k6/reset-carga.sql
k6 run -e VUS=10 -e RAMPA=1m -e SOSTENIDO=5m -e BAJADA=1m k6/carga.js   # línea base
k6 run -e VUS=400 k6/carga.js                                            # objetivo (5 + 20 + 3 min)
```

Para ver las gráficas en vivo durante una ejecución se agrega `K6_WEB_DASHBOARD=true` antes de `k6 run` y se abre http://localhost:5665.

### Si pasaron varios días desde que se creó la base

`viajes.csv` contiene viajes "futuros" respecto al día en que se generó. Si ya pasaron, se regenera así:

```bash
docker compose exec -T db psql -U ruta -d rutasegura -c "\copy (SELECT id AS viaje_id FROM viajes WHERE fecha_salida > now() + interval '1 day' ORDER BY id) TO STDOUT WITH CSV HEADER" > k6/datos/viajes.csv
```

## Configuración usada

| Parámetro | Valor |
|---|---|
| Equipo | Intel Core Ultra 5 125U (14 hilos), 16 GB RAM, Windows 11, Docker Desktop (WSL2) |
| API | 1 CPU, 512 MB (límite del `docker-compose.yml`) |
| `DB_POOL_MAX` | 10 (valor por defecto, sin cambios) |
| `LATENCIA_MS` de la pasarela | 150 (valor por defecto, sin cambios) |
| k6 | v2.3.0, en el mismo equipo que la API |
| Think time | Aleatorio entre 2 y 4 s (promedio 3 s) |
