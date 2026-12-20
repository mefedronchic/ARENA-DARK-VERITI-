// Обработка ввода: клавиатура, мышь, pointer lock
export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set();       // нажаты в этом кадре
    this.mouseButtons = new Set();
    this.mousePressed = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    this.locked = false;
    this.enabled = true;
    this.touchMode = false;     // сенсорное управление (TouchControls)
    this.canvas = null;
    this.onLockChange = null;
    this._blockLockRequest = false;
  }

  attach(canvas) {
    this.canvas = canvas;

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      // не перехватываем ввод в текстовых полях
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
      if (['Tab', 'Space', 'F1', 'F5'].includes(e.code)) e.preventDefault();
      // браузерные сочетания с Ctrl/Cmd (Ctrl+R, Ctrl+S, Ctrl+P...).
      // Ctrl+W/T/N зарезервированы браузером — их перехватывает Keyboard Lock
      // в полном экране (см. Game._grabKeyboard), а также подтверждение beforeunload
      if ((e.ctrlKey || e.metaKey) && e.code !== 'F12') e.preventDefault();
    });

    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });

    window.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      this.mouseButtons.add(e.button);
      this.mousePressed.add(e.button);
    });
    window.addEventListener('mouseup', (e) => { this.mouseButtons.delete(e.button); });

    window.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });

    window.addEventListener('wheel', (e) => {
      if (!this.locked) return;
      this.wheel += Math.sign(e.deltaY);
    }, { passive: true });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) {
        this.keys.clear();
        this.mouseButtons.clear();
      }
      this.onLockChange?.(this.locked);
    });

    // Страховка: если указатель потерян — считаем Esc
    document.addEventListener('pointerlockerror', () => {
      this.onLockChange?.(false);
    });
  }

  requestLock() {
    // на тач-устройствах pointer lock не нужен и не поддерживается —
    // управление идёт через TouchControls
    if (this.touchMode) return;
    if (this.locked || !this.canvas) return;
    try {
      const p = this.canvas.requestPointerLock({ unadjustedMovement: true });
      if (p && p.catch) p.catch(() => {
        try { this.canvas.requestPointerLock(); } catch (_) { /* ignore */ }
      });
    } catch (_) {
      try { this.canvas.requestPointerLock(); } catch (e) { console.warn('pointer lock failed', e); }
    }
  }

  exitLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  isDown(code) { return this.enabled && this.keys.has(code); }
  wasPressed(code) { return this.enabled && this.pressed.has(code); }
  mouseDown(btn) { return this.enabled && this.mouseButtons.has(btn); }
  mouseWasPressed(btn) { return this.enabled && this.mousePressed.has(btn); }

  consumeMouse() {
    const dx = this.mouseDX, dy = this.mouseDY;
    this.mouseDX = 0; this.mouseDY = 0;
    return { dx, dy };
  }

  // вызывать в конце кадра
  endFrame() {
    this.pressed.clear();
    this.mousePressed.clear();
    this.wheel = 0;
  }
}
