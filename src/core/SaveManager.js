import { CONFIG } from '../config.js';

// Сохранение и загрузка прогресса (localStorage)
export const SaveManager = {
  exists() {
    try { return !!localStorage.getItem(CONFIG.SAVE_KEY); }
    catch { return false; }
  },

  write(state) {
    try {
      localStorage.setItem(CONFIG.SAVE_KEY, JSON.stringify({ v: 1, ts: Date.now(), ...state }));
      return true;
    } catch (e) {
      console.error('save failed', e);
      return false;
    }
  },

  read() {
    try {
      const raw = localStorage.getItem(CONFIG.SAVE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (data.v !== 1) return null;
      return data;
    } catch (e) {
      console.error('load failed', e);
      return null;
    }
  },

  clear() {
    try { localStorage.removeItem(CONFIG.SAVE_KEY); } catch { /* ignore */ }
  },
};
