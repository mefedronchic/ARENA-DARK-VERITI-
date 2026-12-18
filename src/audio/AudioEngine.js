// Процедурный звук на WebAudio: гул лифта, шаги, шёпот, объявления, музыка
export class AudioEngine {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.master = null;
    this.sfxBus = null;
    this.musicBus = null;
    this.ready = false;
    this.loops = {};          // активные зацикленные источники
    this.heartbeatTimer = 0;
    this.heartbeatRate = 0;   // 0 — выкл
    this._noiseBuf = null;
    this._annQueue = [];
    this._announcing = false;
    this.danger = 0;
    this._chaseNodes = null;
    this._droneNodes = null;
  }

  init() {
    if (this.ready) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.settings.get('masterVolume');
      this.master.connect(this.ctx.destination);

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.settings.get('sfxVolume');
      this.sfxBus.connect(this.master);

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.settings.get('musicVolume');
      this.musicBus.connect(this.master);

      // общий буфер белого шума
      const len = this.ctx.sampleRate * 2;
      this._noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this._noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      this.ready = true;
      this.startDrone();
    } catch (e) {
      console.warn('AudioEngine init failed', e);
    }
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }

  applyVolumes() {
    if (!this.ready) return;
    this.master.gain.value = this.settings.get('masterVolume');
    this.sfxBus.gain.value = this.settings.get('sfxVolume');
    this.musicBus.gain.value = this.settings.get('musicVolume');
  }

  now() { return this.ctx ? this.ctx.currentTime : 0; }

  // ---------- Утилиты ----------
  _noise(dur = 0.2, { hp = 0, lp = 20000, gain = 0.3, pan = 0, bus = null } = {}) {
    const t = this.now();
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    src.loop = true;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;

    let node = src;
    if (hp > 0) { const f = this.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; node.connect(f); node = f; }
    if (lp < 20000) { const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; node.connect(f); node = f; }

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.03, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    node.connect(g);

    let out = g;
    if (pan !== 0 && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p;
    }
    out.connect(bus || this.sfxBus);

    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
    return g;
  }

  _tone(freq, dur, { type = 'sine', gain = 0.2, slideTo = null, delay = 0, pan = 0, bus = null, attack = 0.01 } = {}) {
    const t = this.now() + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    let out = g;
    if (pan !== 0 && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p;
    }
    out.connect(bus || this.sfxBus);
    o.start(t); o.stop(t + dur + 0.05);
    return g;
  }

  // ---------- Конкретные звуки ----------
  step(run = false, crouch = false) {
    if (!this.ready) return;
    const vol = crouch ? 0.05 : run ? 0.26 : 0.14;
    this._noise(0.09 + Math.random() * 0.04, { lp: crouch ? 500 : 1400, gain: vol, hp: 90 });
    if (Math.random() > 0.6) this._tone(70 + Math.random() * 40, 0.06, { type: 'triangle', gain: vol * 0.4 });
  }

  land() { if (this.ready) this._noise(0.18, { lp: 700, gain: 0.3 }); }

  jump() { if (this.ready) this._noise(0.1, { lp: 900, gain: 0.1 }); }

  doorSqueak(open = true) {
    if (!this.ready) return;
    const dur = open ? 1.15 : 1.0;
    // скрип металла: шум + резонанс
    this._noise(dur, { hp: 900, lp: 3600, gain: 0.16 });
    this._tone(open ? 320 : 260, dur, { type: 'sawtooth', gain: 0.03, slideTo: open ? 180 : 340, attack: 0.2 });
    // грохот в конце
    this._noise(0.3, { lp: 500, gain: 0.3, delay: dur - 0.15 });
  }

  doorSlam() {
    if (!this.ready) return;
    this._noise(0.4, { lp: 400, gain: 0.6 });
    this._tone(56, 0.5, { type: 'square', gain: 0.25, slideTo: 30 });
  }

  elevatorHumStart() {
    if (!this.ready || this.loops.hum) return;
    const t = this.now();
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.14, t + 1.2);
    g.connect(this.sfxBus);

    const o1 = this.ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 47;
    const o2 = this.ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 94.5;
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 240;
    const g2 = this.ctx.createGain(); g2.gain.value = 0.5;
    o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g);
    o1.start(t); o2.start(t);

    // рокот троса (шум)
    const src = this.ctx.createBufferSource(); src.buffer = this._noiseBuf; src.loop = true;
    const nf = this.ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 130; nf.Q.value = 2;
    const ng = this.ctx.createGain(); ng.gain.value = 0.05;
    src.connect(nf); nf.connect(ng); ng.connect(g); src.start(t);

    this.loops.hum = { nodes: [o1, o2, src], gain: g };
  }

  elevatorHumStop(fade = 1.0) {
    const l = this.loops.hum;
    if (!l || !this.ctx) return;
    const t = this.now();
    l.gain.gain.cancelScheduledValues(t);
    l.gain.gain.setValueAtTime(l.gain.gain.value, t);
    l.gain.gain.linearRampToValueAtTime(0.0001, t + fade);
    l.nodes.forEach((n) => { try { n.stop(t + fade + 0.1); } catch { /* */ } });
    delete this.loops.hum;
  }

  cableTension() {
    if (!this.ready) return;
    this._tone(120, 1.4, { type: 'sawtooth', gain: 0.045, slideTo: 60, attack: 0.4 });
    this._noise(1.2, { hp: 400, lp: 1600, gain: 0.07 });
    if (Math.random() > 0.5) this._tone(430, 0.5, { type: 'triangle', gain: 0.03, slideTo: 300, delay: 0.4 });
  }

  uiHover() { if (this.ready) this._tone(880, 0.05, { type: 'square', gain: 0.045 }); }
  uiClick() {
    if (!this.ready) return;
    this._tone(520, 0.07, { type: 'square', gain: 0.07 });
    this._tone(260, 0.1, { type: 'square', gain: 0.05, delay: 0.05 });
  }
  uiBack() { if (this.ready) this._tone(300, 0.1, { type: 'square', gain: 0.06, slideTo: 180 }); }

  pickup() {
    if (!this.ready) return;
    this._tone(660, 0.08, { type: 'triangle', gain: 0.12 });
    this._tone(990, 0.1, { type: 'triangle', gain: 0.1, delay: 0.07 });
  }

  coin() {
    if (!this.ready) return;
    this._tone(1240, 0.08, { type: 'square', gain: 0.07 });
    this._tone(1660, 0.16, { type: 'square', gain: 0.06, delay: 0.07 });
  }

  hurt() {
    if (!this.ready) return;
    this._tone(160, 0.3, { type: 'sawtooth', gain: 0.2, slideTo: 60 });
    this._noise(0.25, { lp: 900, gain: 0.3 });
  }

  swing() { if (this.ready) this._noise(0.16, { hp: 600, lp: 4000, gain: 0.14 }); }

  hitMetal() {
    if (!this.ready) return;
    this._tone(880, 0.2, { type: 'square', gain: 0.1, slideTo: 300 });
    this._noise(0.2, { hp: 1200, gain: 0.2 });
  }

  flashlightClick() { if (this.ready) this._tone(1400, 0.03, { type: 'square', gain: 0.09 }); }

  switchClack() {
    if (!this.ready) return;
    this._tone(2200, 0.03, { type: 'square', gain: 0.12 });
    this._noise(0.08, { hp: 1500, gain: 0.2 });
  }

  fuseInsert() {
    if (!this.ready) return;
    this._noise(0.12, { hp: 800, gain: 0.25 });
    this._tone(300, 0.1, { type: 'square', gain: 0.1, delay: 0.1 });
    this._tone(600, 0.14, { type: 'square', gain: 0.08, delay: 0.2 });
  }

  powerOn() {
    if (!this.ready) return;
    this._tone(60, 2.2, { type: 'sawtooth', gain: 0.14, slideTo: 120, attack: 0.3 });
    this._noise(1.6, { lp: 3000, gain: 0.1, delay: 0.2 });
    [523, 659, 784].forEach((f, i) => this._tone(f, 0.4, { type: 'triangle', gain: 0.07, delay: 1.2 + i * 0.15 }));
  }

  powerFail() {
    if (!this.ready) return;
    this._tone(220, 1.4, { type: 'sawtooth', gain: 0.14, slideTo: 40, attack: 0.1 });
    this._noise(0.5, { lp: 800, gain: 0.2 });
  }

  whisper(pan = 0, vol = 0.16) {
    if (!this.ready) return;
    // «шёпот» — узкий шум с вибрирующей огибающей
    const dur = 0.7 + Math.random() * 1.4;
    const g = this._noise(dur, { hp: 1400, lp: 5200, gain: vol, pan });
    // модуляция громкости для «слов»
    try {
      const t = this.now();
      for (let i = 0; i < 6; i++) {
        const tt = t + (i * dur) / 6;
        g.gain.setValueAtTime(Math.max(0.001, vol * (0.3 + Math.random() * 0.9)), tt);
      }
    } catch { /* ignore */ }
    if (Math.random() > 0.6) this._tone(180 + Math.random() * 120, dur * 0.6, { type: 'sawtooth', gain: 0.02, pan, attack: 0.3 });
  }

  knock(count = 3) {
    if (!this.ready) return;
    for (let i = 0; i < count; i++) {
      this._noise(0.12, { lp: 500, gain: 0.5, delay: i * 0.28 });
      this._tone(90, 0.1, { type: 'triangle', gain: 0.3, delay: i * 0.28 });
    }
  }

  phoneRing() {
    if (!this.ready) return;
    for (let r = 0; r < 3; r++) {
      const d = r * 1.6;
      for (let i = 0; i < 8; i++) {
        this._tone(i % 2 ? 1050 : 780, 0.06, { type: 'sine', gain: 0.09, delay: d + i * 0.08 });
      }
    }
  }

  alarm() {
    if (!this.ready) return;
    for (let i = 0; i < 4; i++) {
      this._tone(680, 0.3, { type: 'square', gain: 0.1, delay: i * 0.5, slideTo: 480 });
    }
  }

  glitch() {
    if (!this.ready) return;
    this._noise(0.15, { hp: 800, gain: 0.25 });
    this._tone(1200, 0.12, { type: 'square', gain: 0.08, slideTo: 200 });
    this._tone(60, 0.3, { type: 'sawtooth', gain: 0.12 });
  }

  growl(pan = 0) {
    if (!this.ready) return;
    this._tone(70, 1.1, { type: 'sawtooth', gain: 0.2, slideTo: 42, pan, attack: 0.2 });
    this._noise(0.9, { lp: 500, gain: 0.16, pan });
    this._tone(140, 0.8, { type: 'square', gain: 0.05, slideTo: 90, pan, attack: 0.3 });
  }

  scream() {
    if (!this.ready) return;
    this._tone(900, 0.9, { type: 'sawtooth', gain: 0.16, slideTo: 1600, attack: 0.05 });
    this._tone(1130, 0.9, { type: 'square', gain: 0.1, slideTo: 1900, attack: 0.05 });
    this._noise(0.7, { hp: 1000, gain: 0.3 });
  }

  tokenSpend() {
    if (!this.ready) return;
    this._tone(440, 0.1, { type: 'triangle', gain: 0.1 });
    this._tone(330, 0.16, { type: 'triangle', gain: 0.09, delay: 0.09 });
  }

  // ---------- Сердцебиение ----------
  setHeartbeat(rate) { this.heartbeatRate = rate; } // уд/мин, 0 — выкл

  updateHeartbeat(dt) {
    if (!this.ready || this.heartbeatRate <= 0) return;
    this.heartbeatTimer -= dt;
    if (this.heartbeatTimer <= 0) {
      this.heartbeatTimer = 60 / this.heartbeatRate;
      this._tone(55, 0.16, { type: 'sine', gain: 0.5, attack: 0.01 });
      this._tone(48, 0.14, { type: 'sine', gain: 0.35, delay: 0.17, attack: 0.01 });
    }
  }

  // ---------- Музыка: подземный дрон ----------
  startDrone() {
    if (!this.ready || this._droneNodes) return;
    const t = this.now();
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.06, t + 4);
    g.connect(this.musicBus);

    const mk = (freq, det, type) => {
      const o = this.ctx.createOscillator();
      o.type = type; o.frequency.value = freq; o.detune.value = det;
      o.connect(g); o.start(t);
      return o;
    };
    const o1 = mk(55, -6, 'sine');
    const o2 = mk(82.5, 5, 'sine');
    const o3 = mk(110, 2, 'triangle');

    // медленная фильтрация — «дыхание» здания
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320;
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.06;
    const lfoG = this.ctx.createGain(); lfoG.gain.value = 140;
    lfo.connect(lfoG); lfoG.connect(lp.frequency); lfo.start(t);
    // переподключить через фильтр
    g.disconnect(); g.connect(lp); lp.connect(this.musicBus);

    this._droneNodes = { g, nodes: [o1, o2, o3, lfo], lp };
  }

  stopDrone(fade = 2) {
    if (!this._droneNodes) return;
    const t = this.now();
    const d = this._droneNodes;
    d.g.gain.cancelScheduledValues(t);
    d.g.gain.setValueAtTime(d.g.gain.value, t);
    d.g.gain.linearRampToValueAtTime(0.0001, t + fade);
    d.nodes.forEach((n) => { try { n.stop(t + fade + 0.1); } catch { /* */ } });
    this._droneNodes = null;
  }

  // ---------- Погоня ----------
  startChase() {
    if (!this.ready || this._chaseNodes) return;
    const t = this.now();
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 1.5);
    g.connect(this.musicBus);

    // пульсирующий бас
    const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 41;
    const pulse = this.ctx.createGain(); pulse.gain.value = 0.4;
    const lfo = this.ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 4.2;
    const lfoG = this.ctx.createGain(); lfoG.gain.value = 0.34;
    lfo.connect(lfoG); lfoG.connect(pulse.gain);
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    o.connect(pulse); pulse.connect(lp); lp.connect(g);
    o.start(t); lfo.start(t);

    // диссонирующие обертоны
    const o2 = this.ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = 233;
    const g2 = this.ctx.createGain(); g2.gain.value = 0.03;
    o2.connect(g2); g2.connect(g); o2.start(t);

    this._chaseNodes = { g, nodes: [o, lfo, o2] };
  }

  stopChase(fade = 1.5) {
    if (!this._chaseNodes) return;
    const t = this.now();
    const c = this._chaseNodes;
    c.g.gain.cancelScheduledValues(t);
    c.g.gain.setValueAtTime(c.g.gain.value, t);
    c.g.gain.linearRampToValueAtTime(0.0001, t + fade);
    c.nodes.forEach((n) => { try { n.stop(t + fade + 0.1); } catch { /* */ } });
    this._chaseNodes = null;
  }

  // ---------- Объявления диктора ----------
  announce(text) {
    if (!('speechSynthesis' in window)) {
      // запасной вариант — «гудки» диктора
      if (this.ready) {
        this._tone(400, 0.2, { type: 'sine', gain: 0.1 });
        this._noise(0.8, { hp: 500, lp: 2500, gain: 0.08, delay: 0.3 });
      }
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ru-RU';
      u.rate = 0.82;
      u.pitch = 0.35;
      u.volume = Math.min(1, this.settings.get('masterVolume') * this.settings.get('sfxVolume') + 0.15);
      const voices = window.speechSynthesis.getVoices();
      const ru = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('ru'));
      if (ru) u.voice = ru;
      // лёгкая «статика» под речь
      if (this.ready) this._noise(Math.max(1.2, text.length * 0.075), { hp: 700, lp: 3200, gain: 0.045 });
      window.speechSynthesis.speak(u);
    } catch (e) {
      console.warn('announce failed', e);
    }
  }

  // ---------- Обновление ----------
  update(dt) {
    this.updateHeartbeat(dt);
  }

  stopAllLoops() {
    this.elevatorHumStop(0.3);
    this.stopChase(0.3);
  }
}
