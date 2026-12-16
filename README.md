# Mi Árbol de Navidad — El Arbolito de MKT 🎄✨

Aplicación interactiva 3D en tiempo real unificada para **Web, Android e iPhone (PWA)** con árbol nevado 360° interactivo, cajas de regalo estilo Holiday Couture, duendes 3D articulados con evasión real de obstáculos, registro de participantes en simultáneo, intercambio de regalos, moneda virtual **Corazones ❤️** y **Boutique de Corazones**, con servidor de alta disponibilidad y respaldo en **Google Drive**.

## 🌐 Aplicación en Vivo (Web + Android + iPhone)
- **URL de producción:** https://mi-arbol-de-navidad.up.railway.app
- **Alta disponibilidad 24/7:** Servidor siempre activo (`sleepApplication: false`), reinicio automático (`ALWAYS`), verificación de salud `/api/health`, volumen persistente `/data`, despliegue sin cortes (*zero-downtime*) y caché Edge CDN.
- **Sincronización en tiempo real:** Stream **Server-Sent Events (`/api/events`)** + API `/api/sync` para que todos los usuarios conectados desde Web, Android e iPhone vean los cambios al instante.
- **Actualización automática:** Cada actualización se despliega automáticamente y el Service Worker (`public/sw.js`) actualiza Web, Android e iPhone sin reinstalar nada.

## 📱 Instalación en Móvil
- **Android (Chrome / Edge):** Abrir el enlace en vivo y tocar **`App Móvil`** (o menú → *Instalar aplicación*).
- **iPhone / iPad (Safari):** Abrir el enlace en Safari → botón **Compartir** ↑ → **Agregar a pantalla de inicio**.

## ☁️ Respaldo y Servidor en Google Drive
Carpeta principal en Drive: `arbol` (`1iqdn6HpAjEG6m06qwcBbDOL2H4oxvRbR`)
- `01_Servidor_Datos`: `arbolito-db.json` y `usuarios-registrados.csv`.
- `02_Codigo_y_Despliegue`: `Code.gs`, `drive-manifest.json` y `README.md`.

## 🛠️ Desarrollo local
```bash
npm install
npm run build
npm start
```
