# Mi Árbol de Navidad — El Arbolito de MKT 🎄✨

Aplicación interactiva 3D unificada para **Web, Android e iPhone (PWA)** con árbol nevado 360° interactivo, cajas de regalo estilo Holiday Couture, duendes 3D articulados con evasión real de obstáculos, registro de participantes en simultáneo, intercambio de regalos, moneda virtual **Corazones ❤️** y **Boutique de Corazones**, con respaldo y servidor en **Google Drive**.

## 🌐 Enlace en vivo (Web + Android + iPhone)
- **App en producción:** https://tecnotropolis.github.io/el-arbolito-de-mkt/
- **Actualización automática:** Cada cambio publicado en `main` recompila y actualiza automáticamente la versión Web y las apps instaladas en Android e iPhone mediante GitHub Actions (`.github/workflows/deploy-pages.yml`) y Service Worker (`public/sw.js`) en modo *network-first*.

## 📱 Instalación en Móvil
- **Android (Chrome / Edge):** Abrir el enlace en vivo y tocar el botón **`📲 App Móvil`** (o menú → *Instalar aplicación*).
- **iPhone / iPad (Safari):** Abrir el enlace en Safari → botón **Compartir** ↑ → **Agregar a pantalla de inicio**.

## ☁️ Servidor en Google Drive
Carpeta principal del servidor en Drive: `arbol` (`1iqdn6HpAjEG6m06qwcBbDOL2H4oxvRbR`)
- `01_Servidor_Datos`: almacena `arbolito-db.json` (regalos, árboles, solicitudes y decoraciones) y `usuarios-registrados.csv`.
- `02_Codigo_y_Despliegue`: almacena el manifiesto del servidor y `google-apps-script/Code.gs` listo para publicar como Web App de Google Apps Script (conexión directa desde cualquier dispositivo mediante `?server=<URL_EXEC>`).

## 🛠️ Desarrollo local
```bash
npm install
npm run dev
npm run build
```
