/* ============================================================
 * GeoPWA — app.js
 * Geolocalización PWA: getCurrentPosition + watchPosition,
 * gestión de permisos/errores, seguimiento continuo y
 * vibración al llegar al destino.
 * ============================================================ */
'use strict';

/* ---------- Configuración ---------- */
const CONFIG = {
  enableHighAccuracy: true, // activa el chip GPS de alta precisión
  timeout: 10000,           // ms máximos para responder
  maximumAge: 0,            // ms de caché de posición (0 = sin caché)
  arrivalRadius: 50,        // metros para considerar "llegada" al destino
  vibrationPattern: [200, 100, 200, 100, 400], // patrón de vibración
};

/* ---------- Estado ---------- */
const state = {
  map: null,
  marker: null,          // marcador de mi posición
  accuracyCircle: null,  // círculo de precisión
  destMarker: null,      // marcador de destino
  destCircle: null,      // círculo del radio de llegada
  destination: null,     // { lat, lng }
  watchId: null,         // id de watchPosition
  tracking: false,
  lastPosition: null,    // última posición { lat, lng }
  arrived: false,        // ya se disparó la vibración de llegada
};

/* ---------- Referencias DOM ---------- */
const el = {
  map: document.getElementById('map'),
  statusBadge: document.getElementById('statusBadge'),
  statusText: document.getElementById('statusText'),
  lat: document.getElementById('latValue'),
  lng: document.getElementById('lngValue'),
  acc: document.getElementById('accValue'),
  spd: document.getElementById('spdValue'),
  dest: document.getElementById('destValue'),
  dist: document.getElementById('distValue'),
  hint: document.getElementById('hint'),
  toast: document.getElementById('toast'),
  btnLocate: document.getElementById('btnLocate'),
  btnTrack: document.getElementById('btnTrack'),
  btnVibrate: document.getElementById('btnVibrate'),
};

/* ============================================================
 * 1) Comprobar soporte de geolocalización en el navegador
 * ============================================================ */
function checkGeolocationSupport() {
  if (!('geolocation' in navigator)) {
    showToast('Tu navegador no soporta la API de geolocalización.', 'error');
    setStatus('error', 'Sin soporte');
    return false;
  }
  if (!window.isSecureContext) {
    showToast('La geolocalización requiere HTTPS o localhost.', 'warn');
  }
  return true;
}

/* ============================================================
 * 2) Inicializar el mapa Leaflet
 * ============================================================ */
function initMap() {
  state.map = L.map('map', {
    zoomControl: true,
    attributionControl: true,
  }).setView([19.4326, -99.1332], 13); // CDMX por defecto

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap',
  }).addTo(state.map);

  // Toca el mapa para fijar / mover el destino
  state.map.on('click', (e) => setDestination(e.latlng.lat, e.latlng.lng));

  // Ajustar el tamaño tras el layout móvil
  setTimeout(() => state.map.invalidateSize(), 200);
}

/* ============================================================
 * 3) getCurrentPosition con callbacks
 * ============================================================ */
function locateMe() {
  if (!checkGeolocationSupport()) return;

  setStatus('locating', 'Localizando…');
  el.hint.textContent = 'Obteniendo tu posición…';

  navigator.geolocation.getCurrentPosition(
    onPositionSuccess,  // callback de éxito
    onPositionError,    // callback de error
    geoOptions()
  );
}

/* Opciones de precisión reutilizables */
function geoOptions() {
  return {
    enableHighAccuracy: CONFIG.enableHighAccuracy,
    timeout: CONFIG.timeout,
    maximumAge: CONFIG.maximumAge,
  };
}

/* Callback de éxito */
function onPositionSuccess(position) {
  const { latitude, longitude, accuracy, speed } = position.coords;
  handlePosition(latitude, longitude, accuracy, speed);
  setStatus(state.tracking ? 'tracking' : 'idle', state.tracking ? 'Siguiendo' : 'Listo');
  el.hint.innerHTML = state.map
    ? 'Posición obtenida. Pulsa <b>Seguir</b> para rastrear el movimiento. Toca el mapa para fijar un destino.'
    : 'Posición obtenida. El mapa requiere conexión para cargar Leaflet.';
}

/* Callback de error */
function onPositionError(error) {
  const map = {
    [error.PERMISSION_DENIED]:   ['Permiso denegado. Activa el acceso a la ubicación en tu navegador.', 'error'],
    [error.POSITION_UNAVAILABLE]: ['Señal satelital o de red no disponible.', 'warn'],
    [error.TIMEOUT]:              ['Se agotó el tiempo de espera para obtener la posición.', 'warn'],
  };
  const [msg, kind] = map[error.code] || ['Error de geolocalización desconocido.', 'error'];
  showToast(msg, kind);
  setStatus('error', 'Error');
  el.hint.textContent = msg;
}

/* ============================================================
 * 4) Procesar una posición (lat/lng) y actualizar UI + mapa
 * ============================================================ */
function handlePosition(lat, lng, accuracy, speed) {
  state.lastPosition = { lat, lng };

  // Coordenadas
  el.lat.textContent = lat.toFixed(6);
  el.lng.textContent = lng.toFixed(6);
  el.acc.textContent = accuracy != null ? `${Math.round(accuracy)} m` : '—';
  el.spd.textContent = speed != null && speed >= 0 ? `${(speed * 3.6).toFixed(1)} km/h` : '—';

  // Marcador de posición
  const latlng = [lat, lng];
  if (!state.map) return;

  if (!state.marker) {
    state.marker = L.marker(latlng, { icon: dotIcon('geo-dot') }).addTo(state.map);
    state.accuracyCircle = L.circle(latlng, {
      radius: accuracy || 0, color: '#7aa2f7', weight: 1, fillOpacity: 0.08,
    }).addTo(state.map);
    state.map.setView(latlng, 16);
  } else {
    state.marker.setLatLng(latlng);
    state.accuracyCircle.setLatLng(latlng).setRadius(accuracy || 0);
    if (state.tracking) state.map.setView(latlng, state.map.getZoom());
  }

  // Distancia al destino + detección de llegada
  if (state.destination) {
    const d = haversine(lat, lng, state.destination.lat, state.destination.lng);
    el.dist.textContent = formatDistance(d);
    if (d <= CONFIG.arrivalRadius) {
      onArrive();
    } else {
      // Reiniciar el flag si salimos del radio
      state.arrived = false;
      if (state.tracking) setStatus('tracking', 'Siguiendo');
    }
  }
}

/* ============================================================
 * 5) Seguimiento continuo (watchPosition)
 * ============================================================ */
function toggleTracking() {
  if (!checkGeolocationSupport()) return;

  if (state.tracking) {
    stopTracking();
  } else {
    startTracking();
  }
}

function startTracking() {
  if (state.watchId !== null) return;
  setStatus('locating', 'Iniciando…');
  state.watchId = navigator.geolocation.watchPosition(
    (pos) => {
      handlePosition(
        pos.coords.latitude,
        pos.coords.longitude,
        pos.coords.accuracy,
        pos.coords.speed
      );
    },
    onPositionError,
    geoOptions()
  );
  state.tracking = true;
  el.btnTrack.setAttribute('aria-pressed', 'true');
  el.btnTrack.querySelector('.btn-label').textContent = 'Parar';
  setStatus('tracking', 'Siguiendo');
  el.hint.innerHTML = state.map
    ? 'Rastreo activo. Toca el mapa para fijar un destino y activar la alerta de llegada.'
    : 'Rastreo activo. El mapa y la selección de destinos requieren conexión.';
  showToast('Seguimiento iniciado.', 'ok');
}

function stopTracking() {
  if (state.watchId !== null) {
    navigator.geolocation.clearWatch(state.watchId);
    state.watchId = null;
  }
  state.tracking = false;
  el.btnTrack.setAttribute('aria-pressed', 'false');
  el.btnTrack.querySelector('.btn-label').textContent = 'Seguir';
  setStatus('idle', 'En pausa');
  showToast('Seguimiento detenido.', 'info');
}

/* ============================================================
 * 6) Destino + detección de llegada + vibración
 * ============================================================ */
function setDestination(lat, lng) {
  state.destination = { lat, lng };
  state.arrived = false;

  if (state.destMarker) {
    state.destMarker.setLatLng([lat, lng]);
    state.destCircle.setLatLng([lat, lng]);
  } else {
    state.destMarker = L.marker([lat, lng], { icon: dotIcon('dest-dot') })
      .addTo(state.map)
      .bindTooltip('Destino');
    state.destCircle = L.circle([lat, lng], {
      radius: CONFIG.arrivalRadius, color: '#f7768e', weight: 1, fillOpacity: 0.08,
    }).addTo(state.map);
  }

  el.dest.textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  if (state.lastPosition) {
    const d = haversine(state.lastPosition.lat, state.lastPosition.lng, lat, lng);
    el.dist.textContent = formatDistance(d);
  }
  showToast('Destino fijado. Te avisaré al llegar.', 'ok');
}

function onArrive() {
  if (state.arrived) return;
  state.arrived = true;
  vibrate();
  setStatus('arrived', '¡Llegaste!');
  el.dist.textContent = '¡Destino alcanzado!';
  el.hint.innerHTML = 'Has llegado a tu destino. La alerta de vibración se ha activado.';
  showToast('¡Has llegado a tu destino! 〰', 'ok');
  if (state.tracking) stopTracking();
}

/* Vibración (con respaldo visual si no hay soporte) */
function vibrate(pattern = CONFIG.vibrationPattern) {
  if ('vibrate' in navigator) {
    navigator.vibrate(pattern);
    return true;
  }
  showToast('Este dispositivo no soporta vibración.', 'warn');
  return false;
}

/* ============================================================
 * Utilidades
 * ============================================================ */
function dotIcon(cls) {
  return L.divIcon({ className: '', html: `<div class="${cls}"></div>`, iconSize: [20, 20], iconAnchor: [10, 10] });
}

/* Fórmula de Haversine -> distancia en metros */
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => d * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistance(m) {
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(2)} km`;
}

function setStatus(kind, text) {
  el.statusBadge.dataset.state = kind;
  el.statusText.textContent = text;
}

let toastTimer = null;
function showToast(message, kind = 'info') {
  el.toast.textContent = message;
  el.toast.dataset.kind = kind;
  el.toast.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.toast.hidden = true; }, 4200);
}

/* ============================================================
 * 7) Registro del Service Worker
 * ============================================================ */
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) {
    console.warn('Service Worker no soportado.');
    return;
  }
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js')
      .then((reg) => console.log('SW registrado:', reg.scope))
      .catch((err) => console.error('Error al registrar SW:', err));
  });
}

/* ============================================================
 * Arranque
 * ============================================================ */
function init() {
  if (typeof L === 'undefined') {
    setStatus('error', 'Mapa no disponible');
    el.hint.textContent = 'No se pudo cargar Leaflet. Comprueba la conexión para usar el mapa.';
    showToast('Leaflet no está disponible. La geolocalización seguirá funcionando sin el mapa.', 'warn');
  } else {
    initMap();
  }
  checkGeolocationSupport();

  el.btnLocate.addEventListener('click', locateMe);
  el.btnTrack.addEventListener('click', toggleTracking);
  el.btnVibrate.addEventListener('click', () => vibrate());

  registerServiceWorker();

  // Acceso directo desde el shortcut del manifest
  const params = new URLSearchParams(location.search);
  if (params.get('action') === 'locate') locateMe();
}

document.addEventListener('DOMContentLoaded', init);