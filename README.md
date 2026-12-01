# GeoPWA

PWA de geolocalización construida con **JavaScript, HTML y CSS vanilla**, [Leaflet.js](https://leafletjs.com/) y un **Service Worker**. Interfaz *mobile-first* con la paleta **Tokyo Night**.

## Características

- Mapa interactivo con Leaflet + OpenStreetMap.
- Comprobación de soporte de `navigator.geolocation`.
- `getCurrentPosition()` con callbacks de éxito y error.
- Lectura de `coords.latitude` / `coords.longitude` (más precisión y velocidad).
- Gestión de permisos y errores (`PERMISSION_DENIED`, `POSITION_UNAVAILABLE`, `TIMEOUT`).
- Opciones de precisión: `enableHighAccuracy`, `timeout`, `maximumAge`.
- **Seguimiento continuo** con `watchPosition()`.
- Botón para **fijar destino** (tocar el mapa) y **vibración al llegar** (radio configurable).
- Service Worker con precache del app shell y caché runtime (cache-first / stale-while-revalidate).
- Manifest instalable (PWA).

## Uso

Sirve la carpeta por HTTPS o `localhost` (la geolocalización lo requiere):

```bash
# Opción 1: extensión Live Server de VS Code
# Opción 2: Python
python -m http.server 8080
```

Abre `http://localhost:8080`.

### Simulación en Chrome DevTools

1. `F12` → pestaña **Sensors**.
2. En **Location** elige una ciudad (p. ej. *Tokyo*) o introduce latitud/longitud manual.
3. Pulsa **Ubicarme** / **Seguir** y observa el marcador actualizarse en el mapa.

## Parámetros (`CONFIG` en `app.js`)

| Opción | Por defecto | Descripción |
| --- | --- | --- |
| `enableHighAccuracy` | `true` | Activa el chip GPS de alta precisión. |
| `timeout` | `10000` | Límite en ms para responder. |
| `maximumAge` | `0` | Tiempo máximo de caché de la posición. |
| `arrivalRadius` | `50` | Radio (m) para considerar llegada al destino. |

## Estructura

```
GeoPWA/
├─ index.html
├─ styles.css
├─ app.js
├─ manifest.json
├─ sw.js
└─ icons/
   ├─ icon.svg
   └─ icon-maskable.svg
```

## Metodología

Desarrollo **trunk-based**: rama principal `main`, commits pequeños y frecuentes.