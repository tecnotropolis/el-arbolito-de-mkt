/**
 * Google Apps Script — Servidor en Google Drive para "Mi Árbol de Navidad" (Web + Android + iPhone)
 * Guarda automáticamente usuarios, árboles, regalos, Corazones ❤️ y solicitudes de intercambio
 * en el archivo arbolito-db.json dentro de tu carpeta de Google Drive.
 *
 * Cómo activarlo (1 minuto):
 * 1. Abre https://script.google.com -> Nuevo proyecto -> pega este código.
 * 2. Cambia DATA_FOLDER_ID por el ID de tu carpeta "01_Servidor_Datos" en Google Drive.
 * 3. Haz clic en Implementar -> Nueva implementación -> Aplicación web:
 *    - Ejecutar como: Yo
 *    - Quién tiene acceso: Cualquier persona
 * 4. Copia la URL /exec generada y pégala en el botón "Compartir / Servidor Drive" de la app.
 */

const DATA_FOLDER_ID = '1yB64-9BigE13a-8-1b-x1r_GVizfYF1a';
const DB_FILENAME = 'arbolito-db.json';
const USERS_CSV_FILENAME = 'usuarios-registrados.csv';

function getOrCreateFile(folder, name, initialContent, mimeType) {
  const it = folder.getFilesByName(name);
  if (it.hasNext()) return it.next();
  return folder.createFile(name, initialContent, mimeType);
}

function readDb() {
  const folder = DriveApp.getFolderById(DATA_FOLDER_ID);
  const file = getOrCreateFile(
    folder,
    DB_FILENAME,
    JSON.stringify({ updatedAt: new Date().toISOString(), accounts: [], trees: {}, community: null }, null, 2),
    MimeType.PLAIN_TEXT
  );
  try {
    return JSON.parse(file.getBlob().getDataAsString('UTF-8') || '{}');
  } catch (e) {
    return { updatedAt: new Date().toISOString(), accounts: [], trees: {}, community: null };
  }
}

function writeDb(db) {
  const folder = DriveApp.getFolderById(DATA_FOLDER_ID);
  const file = getOrCreateFile(folder, DB_FILENAME, '{}', MimeType.PLAIN_TEXT);
  file.setContent(JSON.stringify(db, null, 2));

  // Also keep a readable CSV of registered participants for Google Sheets!
  const rows = [['Nombre', 'Correo', 'Arbol', 'Regalos', 'Corazones', 'Actualizado']];
  (db.accounts || []).forEach((u) => {
    rows.push([
      u.name || '',
      u.email || '',
      'El Arbolito de Navidad de ' + (u.name || ''),
      String(u.giftsCount || 0),
      String(u.hearts || 0),
      db.updatedAt || '',
    ]);
  });
  const csv = rows.map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n');
  const csvFile = getOrCreateFile(folder, USERS_CSV_FILENAME, csv, MimeType.CSV);
  csvFile.setContent(csv);
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  const db = readDb();
  return jsonResponse({ ok: true, ...db });
}

function doPost(e) {
  const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  const db = readDb();
  db.updatedAt = new Date().toISOString();
  if (body.community) db.community = body.community;
  if (body.ownerTree) db.trees = { ...(db.trees || {}), [body.ownerKey || 'main']: body.ownerTree };
  if (Array.isArray(body.accounts)) db.accounts = body.accounts;
  writeDb(db);
  return jsonResponse({ ok: true, updatedAt: db.updatedAt });
}
