export class StorageService {
  get(key, fallback = null) { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; } }
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage can be blocked in private/mobile modes. */ } }
  remove(key) { try { localStorage.removeItem(key); } catch { /* Storage can be blocked in private/mobile modes. */ } }
}
