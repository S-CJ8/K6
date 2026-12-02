// =====================================================================================
// Grupo 5 · Prueba de CARGA de RutaSegura (temporada de diciembre)
// =====================================================================================
// Qué hace: simula usuarios que buscan rutas (60 %), miran el mapa de asientos (25 %)
// y compran un tiquete (15 %), con un tiempo de pensamiento promedio de 3 s.
//
// Uso (ver README-GRUPO5.md):
//   Línea base : k6 run -e VUS=10  k6/carga.js
//   Objetivo   : k6 run -e VUS=400 k6/carga.js
//   Variables opcionales: BASE_URL (http://localhost:3100), RAMPA (5m), SOSTENIDO (20m), BAJADA (3m)
// =====================================================================================
import http from 'k6/http';
import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';
import { Counter } from 'k6/metrics';

const BASE = __ENV.BASE_URL || 'http://localhost:3100';
const VUS = Number(__ENV.VUS || 400);
const CLAVE = 'Clave123*';
const TARJETA_APROBADA = '4111111111111111';

// ---------- 1. Datos parametrizados desde CSV (SharedArray = se cargan una sola vez en memoria) ----------
function leerCsv(ruta) {
  const lineas = open(ruta).split(/\r?\n/).filter((l) => l.trim() !== '');
  const columnas = lineas[0].split(',');
  return lineas.slice(1).map((linea) => {
    const valores = linea.split(',');
    const fila = {};
    columnas.forEach((c, i) => { fila[c] = valores[i]; });
    return fila;
  });
}
const rutas = new SharedArray('rutas', () => leerCsv('./datos/rutas.csv'));         // origen,destino
const viajes = new SharedArray('viajes', () => leerCsv('./datos/viajes.csv'));      // viaje_id (futuros)
const usuarios = new SharedArray('usuarios', () => leerCsv('./datos/usuarios.csv')); // usuario1..usuario1000

// Contador propio: solo cuenta las 3 transacciones del negocio (no cuenta el login).
const transacciones = new Counter('transacciones');

// ---------- 2. Escenario y umbrales (SLA) ----------
export const options = {
  scenarios: {
    carga_diciembre: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: __ENV.RAMPA || '5m', target: VUS },      // subida
        { duration: __ENV.SOSTENIDO || '20m', target: VUS }, // sostenido
        { duration: __ENV.BAJADA || '3m', target: 0 },        // bajada
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    // SLA por transacción (p95), usando la etiqueta "transaccion"
    'http_req_duration{transaccion:busqueda}': ['p(95)<500'],
    'http_req_duration{transaccion:asientos}': ['p(95)<700'],
    'http_req_duration{transaccion:compra}': ['p(95)<1500'],
    // Tasa de error global < 1 % (solo transacciones de negocio)
    'http_req_failed{tipo:negocio}': ['rate<0.01'],
    // Throughput mínimo de 120 transacciones por segundo (promedio de toda la prueba)
    transacciones: ['rate>=120'],
    // Checks: al menos 99 % deben pasar
    checks: ['rate>0.99'],
  },
  // Para que el resumen muestre también p(90) y p(99)
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

// ---------- Utilidades ----------
const aleatorio = (lista) => lista[Math.floor(Math.random() * lista.length)];

/** Fecha AAAA-MM-DD entre 2 y 30 días en el futuro (las búsquedas deben ser a futuro). */
function fechaFutura() {
  const dias = 2 + Math.floor(Math.random() * 29);
  return new Date(Date.now() + dias * 86400000).toISOString().slice(0, 10);
}

// Cada usuario virtual (VU) inicia sesión una sola vez y guarda su token aquí.
let token = null;
let comprasDelVU = 0;

function iniciarSesion() {
  const email = usuarios[(__VU - 1) % usuarios.length].email; // VU 1 → usuario1, VU 2 → usuario2, ...
  const r = http.post(`${BASE}/auth/login`, JSON.stringify({ email, clave: CLAVE }), {
    headers: { 'Content-Type': 'application/json' },
    tags: { transaccion: 'login', tipo: 'soporte' },
  });
  check(r, { 'login responde 200': (x) => x.status === 200 });
  return r.status === 200 ? r.json('token') : null;
}

// ---------- 3. Las tres transacciones ----------
function buscarRutas() {
  const ruta = aleatorio(rutas);
  const url = `${BASE}/viajes?origen=${encodeURIComponent(ruta.origen)}`
    + `&destino=${encodeURIComponent(ruta.destino)}&fecha=${fechaFutura()}`;
  const r = http.get(url, { tags: { transaccion: 'busqueda', tipo: 'negocio', name: 'GET /viajes' } });
  check(r, {
    'búsqueda: status 200': (x) => x.status === 200,
    'búsqueda: devuelve viajes': (x) => x.status === 200 && x.json().length > 0,
  });
}

function verAsientos() {
  const viajeId = aleatorio(viajes).viaje_id;
  const r = http.get(`${BASE}/viajes/${viajeId}/asientos`, {
    tags: { transaccion: 'asientos', tipo: 'negocio', name: 'GET /viajes/{id}/asientos' },
  });
  check(r, {
    'asientos: status 200': (x) => x.status === 200,
    'asientos: trae 40 asientos': (x) => x.status === 200 && x.json().length === 40,
  });
}

function comprar() {
  if (!token) token = iniciarSesion();
  if (!token) return;

  // Cada VU compra viaje/asiento distintos para no chocar con otros VU (evita 409).
  // "casilla" es un número único por (VU, compra); de ahí sale el viaje y el asiento.
  const casilla = (__VU - 1) + comprasDelVU * 1000;
  comprasDelVU++;
  const viajeId = Number(viajes[casilla % viajes.length].viaje_id);
  const asiento = (Math.floor(casilla / viajes.length) % 40) + 1;

  const r = http.post(`${BASE}/reservas`,
    JSON.stringify({ viajeId, asiento, tarjeta: TARJETA_APROBADA }),
    {
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      tags: { transaccion: 'compra', tipo: 'negocio', name: 'POST /reservas' },
    });
  check(r, {
    'compra: status 201': (x) => x.status === 201,
    'compra: reserva CONFIRMADA': (x) => x.status === 201 && x.json('estado') === 'CONFIRMADA',
  });
}

// ---------- 4. Iteración de cada usuario virtual ----------
export default function () {
  // Mezcla del perfil de uso: 60 % búsqueda, 25 % asientos, 15 % compra
  const dado = Math.random();
  if (dado < 0.60) buscarRutas();
  else if (dado < 0.85) verAsientos();
  else comprar();
  transacciones.add(1);

  // Tiempo de pensamiento (think time): aleatorio entre 2 y 4 s → promedio 3 s
  sleep(2 + Math.random() * 2);
}
