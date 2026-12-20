import { CONFIG } from '../config.js';

const DEFAULTS = {
  sensitivity: 1.0,          // 0.2 .. 3.0
  fov: CONFIG.PLAYER.FOV,   // 60 .. 100
  masterVolume: 0.85,
  musicVolume: 0.6,
  sfxVolume: 0.9,
  quality: 'medium',        // low | medium | high
  shadows: true,
  grain: true,
  vhs: true,
  fogDensity: 1.0,          // множитель плотности тумана
  showHints: true,
  invertY: false,
  touchControls: 'auto',       // auto | on | off — сенсорное управление
};

export class Settings {
  constructor() {
    this.data = { ...DEFAULTS };
    this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(CONFIG.SETTINGS_KEY);
      if (raw) this.data = { ...DEFAULTS, ...JSON.parse(raw) };
    } catch (e) { console.warn('settings load failed', e); }
  }

  save() {
    try { localStorage.setItem(CONFIG.SETTINGS_KEY, JSON.stringify(this.data)); }
    catch (e) { console.warn('settings save failed', e); }
  }

  get(key) { return this.data[key]; }

  set(key, value) {
    this.data[key] = value;
    this.save();
    this.apply();
  }

  reset() {
    this.data = { ...DEFAULTS };
    this.save();
    this.apply();
  }

  // Применить к движку (вызывается из Game)
  apply() {
    this.onApply?.(this.data);
  }
}
