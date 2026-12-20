// Сенсорное управление (Android/тачскрины): виртуальный джойстик, обзор
// пальцем и кнопки действий. Активируется автоматически на устройствах с
// «грубым» указателем (pointer: coarse) или по настройке «Сенсорное управление».
// Клавиши подаются в Input так же, как настоящая клавиатура/мышь.
export class TouchControls {
  constructor(game) {
    this.game = game;
    this.input = game.input;
    this.active = false;
    this._mode = null;          // текущее значение настройки
    this._shown = false;
    this._joyTouchId = null;
    this._lookTouchId = null;
    this._joyKeys = new Set();  // клавиши, зажатые джойстиком
    this._runOn = false;
    this._joyOrigin = { x: 0, y: 0 };
    this._lookLast = { x: 0, y: 0 };
    this._build();
    this._syncMode();
  }

  // ---------- построение оверлея ----------
  _build() {
    const root = document.createElement('div');
    root.id = 'touch-ui';
    root.innerHTML = `
      <div class="t-look"></div>
      <div class="t-joy"><div class="t-joy-base"><div class="t-joy-thumb"></div></div></div>
      <div class="t-btns">
        <button class="t-btn" data-code="KeyE">E</button>
        <button class="t-btn" data-mouse="0">УДАР</button>
        <button class="t-btn" data-code="Space">ПРЫЖОК</button>
        <button class="t-btn" data-code="KeyC">ПРИСЕД</button>
        <button class="t-btn" data-code="KeyF">ФОНАРЬ</button>
        <button class="t-btn t-run" data-toggle="ShiftLeft">БЕГ</button>
        <button class="t-btn" data-code="Tab">ИНВ.</button>
        <button class="t-btn" data-code="KeyQ">ВЫБРОС</button>
      </div>
      <button class="t-pause" aria-label="Пауза">II</button>
      <div class="t-rotate">Поверните устройство<br/>горизонтально</div>
    `;
    document.getElementById('ui-root').appendChild(root);
    this.root = root;
    this.elLook = root.querySelector('.t-look');
    this.elJoy = root.querySelector('.t-joy');
    this.elThumb = root.querySelector('.t-joy-thumb');

    // --- обзор: касание вне элементов управления ---
    const look = this.elLook;
    look.addEventListener('touchstart', (e) => {
      if (this._lookTouchId !== null) return;
      const t = e.changedTouches[0];
      this._lookTouchId = t.identifier;
      this._lookLast.x = t.clientX;
      this._lookLast.y = t.clientY;
      e.preventDefault();
      e.stopPropagation();
    }, { passive: false });
    look.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier !== this._lookTouchId) continue;
        const dx = t.clientX - this._lookLast.x;
        const dy = t.clientY - this._lookLast.y;
        this._lookLast.x = t.clientX;
        this._lookLast.y = t.clientY;
        // чуть сильнее мыши: палец ведёт длиннее курсора
        this.input.mouseDX += dx * 0.9;
        this.input.mouseDY += dy * 0.9;
      }
      e.preventDefault();
      e.stopPropagation();
    }, { passive: false });
    const lookEnd = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this._lookTouchId) this._lookTouchId = null;
      }
    };
    look.addEventListener('touchend', lookEnd);
    look.addEventListener('touchcancel', lookEnd);

    // --- джойстик ---
    const joy = this.elJoy;
    joy.addEventListener('touchstart', (e) => {
      if (this._joyTouchId !== null) return;
      const t = e.changedTouches[0];
      this._joyTouchId = t.identifier;
      const r = joy.getBoundingClientRect();
      this._joyOrigin.x = r.left + r.width / 2;
      this._joyOrigin.y = r.top + r.height / 2;
      this._joyMove(t.clientX, t.clientY, r.width / 2);
      e.preventDefault();
      e.stopPropagation();
    }, { passive: false });
    joy.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier !== this._joyTouchId) continue;
        const r = joy.getBoundingClientRect();
        this._joyMove(t.clientX, t.clientY, r.width / 2);
      }
      e.preventDefault();
      e.stopPropagation();
    }, { passive: false });
    const joyEnd = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this._joyTouchId) {
          this._joyTouchId = null;
          this._joyApply(new Set());
          this.elThumb.style.transform = 'translate(-50%, -50%)';
        }
      }
    };
    joy.addEventListener('touchend', joyEnd);
    joy.addEventListener('touchcancel', joyEnd);

    // --- кнопки действий ---
    root.querySelectorAll('.t-btn').forEach((b) => {
      const code = b.dataset.code;
      const mouse = b.dataset.mouse;
      const toggle = b.dataset.toggle;
      const down = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (toggle) {
          this._runOn = !this._runOn;
          b.classList.toggle('on', this._runOn);
          if (this._runOn) this.input.keys.add(toggle);
          else this.input.keys.delete(toggle);
          return;
        }
        if (mouse != null) {
          this.input.mouseButtons.add(0);
          this.input.mousePressed.add(0);
          return;
        }
        this.input.keys.add(code);
        this.input.pressed.add(code);
        b.classList.add('on');
      };
      const up = (e) => {
        if (e) { e.preventDefault(); e.stopPropagation(); }
        if (toggle) return;
        if (mouse != null) { this.input.mouseButtons.delete(0); return; }
        this.input.keys.delete(code);
        b.classList.remove('on');
      };
      b.addEventListener('touchstart', down, { passive: false });
      b.addEventListener('touchend', up);
      b.addEventListener('touchcancel', up);
    });

    // --- пауза ---
    const pauseBtn = root.querySelector('.t-pause');
    pauseBtn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.game.state === 'playing') this.game.pause();
    }, { passive: false });
  }

  // ---------- режим ----------
  _shouldEnable() {
    const mode = this._mode ?? 'auto';
    if (mode === 'on') return true;
    if (mode === 'off') return false;
    try { return window.matchMedia('(pointer: coarse)').matches; } catch { return false; }
  }

  _syncMode() {
    this._mode = this.game.settings.get('touchControls') || 'auto';
    const want = this._shouldEnable();
    if (want === this.active) return;
    this.active = want;
    this.input.touchMode = want;
    document.body.classList.toggle('touch-mode', want);
    if (!want) {
      this.root.classList.remove('enabled');
      this._shown = false;
      this.releaseAll();
    }
  }

  // ---------- джойстик ----------
  _joyMove(x, y, radius) {
    const dx = x - this._joyOrigin.x;
    const dy = y - this._joyOrigin.y;
    const len = Math.hypot(dx, dy) || 1;
    const clamped = Math.min(len, radius);
    const nx = (dx / len) * clamped;
    const ny = (dy / len) * clamped;
    this.elThumb.style.transform = `translate(calc(-50% + ${nx}px), calc(-50% + ${ny}px))`;
    const dead = radius * 0.28;
    const keys = new Set();
    if (len > dead) {
      if (ny < -dead * 0.6) keys.add('KeyW');
      if (ny > dead * 0.6) keys.add('KeyS');
      if (nx < -dead * 0.6) keys.add('KeyA');
      if (nx > dead * 0.6) keys.add('KeyD');
    }
    this._joyApply(keys);
  }

  _joyApply(keys) {
    for (const k of keys) if (!this._joyKeys.has(k)) this.input.keys.add(k);
    for (const k of this._joyKeys) if (!keys.has(k)) this.input.keys.delete(k);
    this._joyKeys = keys;
  }

  // ---------- публичное ----------
  releaseAll() {
    for (const k of this._joyKeys) this.input.keys.delete(k);
    this._joyKeys = new Set();
    for (const k of ['KeyE', 'Space', 'KeyC', 'KeyF', 'Tab', 'KeyQ', 'ShiftLeft']) {
      this.input.keys.delete(k);
    }
    this.input.mouseButtons.delete(0);
    this._runOn = false;
    this.root.querySelectorAll('.t-btn.on').forEach((b) => b.classList.remove('on'));
    this._joyTouchId = null;
    this._lookTouchId = null;
    this.elThumb.style.transform = 'translate(-50%, -50%)';
  }

  // вызывается каждый кадр из Game._loop
  update() {
    // реакция на смену настройки в реальном времени
    const mode = this.game.settings.get('touchControls') || 'auto';
    if (mode !== this._mode) this._syncMode();
    if (!this.active) return;

    const playing = this.game.state === 'playing';
    if (playing && !this._shown) {
      this._shown = true;
      this.root.classList.add('enabled');
    } else if (!playing && this._shown) {
      this._shown = false;
      this.root.classList.remove('enabled');
      this.releaseAll();
    }
  }
}
