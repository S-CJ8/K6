-- Grupo 5 · Deja la base como recién creada ANTES de cada ejecución de carga
-- (libera los asientos y borra las reservas que dejó la ejecución anterior).
-- Uso:  docker compose exec -T db psql -U ruta -d rutasegura -f - < k6/reset-carga.sql
DELETE FROM bonos;
DELETE FROM reembolsos;
DELETE FROM reservas;
UPDATE asientos SET estado = 'LIBRE', bloqueado_hasta = NULL WHERE estado <> 'LIBRE';
SELECT 'reservas' AS tabla, count(*) FROM reservas
UNION ALL SELECT 'asientos no libres', count(*) FROM asientos WHERE estado <> 'LIBRE';
