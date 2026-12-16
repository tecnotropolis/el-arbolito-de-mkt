/**
 * Google Drive Cloud Server Sync Client
 * Connects the unified Web + Android + iPhone PWA to the user's Google Drive server
 * (either a deployed Google Apps Script Web App URL backed by Drive or the Node Drive Sync API).
 */
const DRIVE_SERVER_URL_KEY = 'el_arbolito_drive_server_url_v1';
const DEFAULT_DRIVE_FOLDER_ID = '1iqdn6HpAjEG6m06qwcBbDOL2H4oxvRbR';

export const CloudSync = {
  getServerUrl() {
    try {
      const fromQuery = new URLSearchParams(window.location.search).get('server');
      if (fromQuery && /^https?:\/\//i.test(fromQuery)) {
        localStorage.setItem(DRIVE_SERVER_URL_KEY, fromQuery.trim());
        return fromQuery.trim();
      }
      return localStorage.getItem(DRIVE_SERVER_URL_KEY) || '';
    } catch {
      return '';
    }
  },

  setServerUrl(url) {
    try {
      const clean = String(url || '').trim();
      if (!clean) {
        localStorage.removeItem(DRIVE_SERVER_URL_KEY);
      } else {
        localStorage.setItem(DRIVE_SERVER_URL_KEY, clean);
      }
    } catch {
      // ignore
    }
  },

  getDriveFolderUrl() {
    return `https://drive.google.com/drive/folders/${DEFAULT_DRIVE_FOLDER_ID}`;
  },

  async pullSnapshot() {
    const url = this.getServerUrl();
    if (!url) return null;
    try {
      const res = await fetch(`${url}${url.includes('?') ? '&' : '?'}action=state`, {
        method: 'GET',
        cache: 'no-store',
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async pushSnapshot(payload) {
    const url = this.getServerUrl();
    if (!url) return { synced: false, mode: 'local' };
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'sync',
          updatedAt: new Date().toISOString(),
          ...payload,
        }),
      });
      if (!res.ok) return { synced: false, mode: 'local' };
      return { synced: true, mode: 'drive' };
    } catch {
      return { synced: false, mode: 'local' };
    }
  },
};
