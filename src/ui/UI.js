// Весь DOM-интерфейс: главное меню, HUD, пауза, настройки, инвентарь, лавка, записки
import { ITEMS, NOTES, ENDING_TEXTS } from '../items/Items.js';
import { UPGRADES } from '../elevator/ElevatorAI.js';
import { FLOOR_NAMES } from '../config.js';

const h = (tag, cls, html) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (html !== undefined) el.innerHTML = html;
  return el;
};

export class UI {
  constructor(game, root) {
    this.game = game;
    this.root = root;
    this.screens = {};
    this.toasts = [];
    this._build();
  }

  _btn(label, onClick, cls = '') {
    const b = h('button', `menu-btn ${cls}`, label);
    b.addEventListener('click', () => { this.game.audio.uiClick(); onClick(); });
    b.addEventListener('mouseenter', () => this.game.audio.uiHover());
    return b;
  }

  _small(label, onClick, cls = '') {
    const b = h('button', `small-btn ${cls}`, label);
    b.addEventListener('click', () => { this.game.audio.uiClick(); onClick(); });
    b.addEventListener('mouseenter', () => this.game.audio.uiHover());
    return b;
  }

  _screen(id, extraClass = '') {
    const s = h('div', `screen ${extraClass}`);
    s.id = id;
    s.style.display = 'none';
    this.root.appendChild(s);
    this.screens[id] = s;
    return s;
  }

  _build() {
    this._buildMainMenu();
    this._buildLoading();
    this._buildPause();
    this._buildSettings();
    this._buildCredits();
    this._buildLobby();
    this._buildHUD();
    this._buildInventory();
    this._buildShop();
    this._buildStorage();
    this._buildNote();
    this._buildDeath();
    this._buildEnding();
    this._buildHint();
  }

  // ================= ГЛАВНОЕ МЕНЮ =================
  _buildMainMenu() {
    const s = this._screen('main-menu');
    const title = h('div', 'menu-title');
    title.innerHTML = `<h1>ПОСЛЕДНИЙ ЛИФТ</h1><div class="slogan">«Главное — не то, на каком этаже ты выйдешь.<br/>Главное — кто зайдёт вместе с тобой»</div>`;
    s.appendChild(title);

    const wrap = h('div', 'menu-buttons');
    const hasSave = !!this.game.saveExists();
    const newBtn = this._btn('Новая игра', () => this.game.newGame());
    const contBtn = this._btn('Продолжить', () => this.game.continueGame());
    if (!hasSave) { contBtn.classList.add('disabled'); contBtn.disabled = true; }
    this.continueBtn = contBtn;

    wrap.append(
      newBtn,
      contBtn,
      this._btn('Создать лобби', () => this.showLobby('create')),
      this._btn('Присоединиться', () => this.showLobby('join')),
      this._btn('Настройки', () => this.showSettings('menu')),
      this._btn('Авторы', () => this.showCredits()),
      this._btn('Выход', () => this.quit(), 'danger'),
    );
    s.appendChild(wrap);
    s.appendChild(h('div', 'menu-footer', 'v1.0 · ПОЛНАЯ 3D-ИГРА · WASD · МЫШЬ · E · F · TAB · ESC'));
    s.appendChild(h('div', 'crt-overlay'));
  }

  quit() {
    // честный выход: закрываем окно, если разрешено, иначе уходим в «чёрный экран»
    window.close();
    const s = this.screens['main-menu'];
    if (!this._quitShown) {
      this._quitShown = true;
      this.toast('Браузер не разрешил закрыть вкладку. Закройте её вручную — лифт подождёт.', 'warn');
      setTimeout(() => { this._quitShown = false; }, 4000);
    }
  }

  refreshContinue() {
    const hasSave = !!this.game.saveExists();
    this.continueBtn.disabled = !hasSave;
    this.continueBtn.classList.toggle('disabled', !hasSave);
  }

  // ================= ЗАГРУЗКА =================
  _buildLoading() {
    const s = this._screen('loading-screen');
    s.appendChild(h('div', 'lt', 'ДВЕРИ ЗАКРЫВАЮТСЯ...'));
    s.appendChild(h('div', 'ls', 'ПРОГРЕСС СОХРАНЯЕТСЯ В ПАМЯТИ ЛИФТА'));
  }

  showLoading(text) {
    const s = this.screens['loading-screen'];
    if (text) s.querySelector('.lt').textContent = text;
    s.style.display = 'flex';
  }
  hideLoading() { this.screens['loading-screen'].style.display = 'none'; }

  // ================= ПАУЗА =================
  _buildPause() {
    const s = this._screen('pause-screen');
    const panel = h('div', 'panel');
    panel.appendChild(h('h2', '', 'ПАУЗА'));
    const row = h('div', 'btn-row');
    row.style.flexDirection = 'column';
    row.append(
      this._small('Продолжить', () => this.game.resume(), 'primary'),
      this._small('Настройки', () => this.showSettings('pause')),
      this._small('Сохранить и выйти в меню', () => this.game.saveAndExit()),
      this._small('Сохранить', () => { this.game.saveGame(); this.toast('Сохранено.', 'good'); }),
    );
    panel.appendChild(row);
    s.appendChild(panel);
  }

  // ================= НАСТРОЙКИ =================
  _buildSettings() {
    const s = this._screen('settings-screen');
    const panel = h('div', 'panel');
    panel.appendChild(h('h2', '', 'НАСТРОЙКИ'));
    this.settingsRows = {};
    const st = this.game.settings;

    const slider = (key, label, min, max, step, fmt = (v) => v) => {
      const row = h('div', 'row');
      row.appendChild(h('label', '', label));
      const input = document.createElement('input');
      input.type = 'range'; input.min = min; input.max = max; input.step = step;
      input.value = st.get(key);
      const val = h('span', 'val', fmt(st.get(key)));
      input.addEventListener('input', () => {
        const v = parseFloat(input.value);
        st.set(key, v);
        val.textContent = fmt(v);
      });
      row.append(input, val);
      panel.appendChild(row);
      this.settingsRows[key] = { input, val, fmt };
    };

    const select = (key, label, options) => {
      const row = h('div', 'row');
      row.appendChild(h('label', '', label));
      const sel = document.createElement('select');
      for (const [v, t] of options) {
        const o = document.createElement('option');
        o.value = v; o.textContent = t;
        sel.appendChild(o);
      }
      sel.value = st.get(key);
      sel.addEventListener('change', () => st.set(key, sel.value));
      row.appendChild(sel);
      panel.appendChild(row);
      this.settingsRows[key] = { input: sel };
    };

    const toggle = (key, label) => {
      const row = h('div', 'row');
      row.appendChild(h('label', '', label));
      const sel = document.createElement('select');
      sel.innerHTML = '<option value="true">ВКЛ</option><option value="false">ВЫКЛ</option>';
      sel.value = String(st.get(key));
      sel.addEventListener('change', () => st.set(key, sel.value === 'true'));
      row.appendChild(sel);
      panel.appendChild(row);
    };

    slider('sensitivity', 'Чувствительность мыши', 0.2, 3, 0.05, (v) => v.toFixed(2));
    slider('fov', 'Поле зрения', 60, 100, 1, (v) => v + '°');
    toggle('invertY', 'Инверсия оси Y');
    slider('masterVolume', 'Общая громкость', 0, 1, 0.05, (v) => Math.round(v * 100) + '%');
    slider('musicVolume', 'Громкость музыки', 0, 1, 0.05, (v) => Math.round(v * 100) + '%');
    slider('sfxVolume', 'Громкость эффектов', 0, 1, 0.05, (v) => Math.round(v * 100) + '%');
    select('quality', 'Качество графики', [['low', 'Низкое (слабые ПК)'], ['medium', 'Среднее'], ['high', 'Высокое']]);
    toggle('shadows', 'Тени');
    toggle('grain', 'Зернистость плёнки');
    toggle('vhs', 'VHS-эффект');
    slider('fogDensity', 'Плотность тумана', 0.3, 2, 0.1, (v) => '×' + v.toFixed(1));
    toggle('showHints', 'Подсказки управления');
    select('touchControls', 'Сенсорное управление', [['auto', 'Авто'], ['on', 'Включить'], ['off', 'Выключить']]);

    const row = h('div', 'btn-row');
    row.append(
      this._small('Сбросить', () => { this.game.settings.reset(); this.syncSettingsUI(); this.toast('Настройки сброшены.', ''); }),
      this._small('Назад', () => this.backFromSettings(), 'primary'),
    );
    panel.appendChild(row);
    s.appendChild(panel);
  }

  syncSettingsUI() {
    const st = this.game.settings;
    for (const [key, r] of Object.entries(this.settingsRows)) {
      if (r.input.tagName === 'SELECT') r.input.value = String(st.get(key));
      else r.input.value = st.get(key);
      if (r.val) r.val.textContent = r.fmt(st.get(key));
    }
  }

  showSettings(from) {
    this._settingsFrom = from;
    this.hideAll();
    this.syncSettingsUI();
    this.screens['settings-screen'].style.display = 'flex';
  }

  backFromSettings() {
    this.game.audio.uiBack();
    if (this._settingsFrom === 'pause') this.showPause();
    else this.showMainMenu();
  }

  // ================= АВТОРЫ =================
  _buildCredits() {
    const s = this._screen('credits-screen');
    const panel = h('div', 'panel');
    panel.innerHTML = `
      <h2>АВТОРЫ</h2>
      <p style="text-align:center">«ПОСЛЕДНИЙ ЛИФТ» — психологический хоррор о бесконечной советской многоэтажке.</p>
      <p style="text-align:center; color:#b8a15a">Дизайн, код, генерация уровней, звук и ИИ — команда разработки игры.</p>
      <p style="text-align:center">Движок: Three.js · Vite · WebAudio<br/>
      Все ресурсы генерируются процедурно (текстуры, звук, модели).<br/>
      Ассеты — оригинальные или лицензируемые свободно.</p>
      <p style="text-align:center; font-style:italic; color:#8b967c">«Количество пассажиров не соответствует норме.»</p>`;
    const row = h('div', 'btn-row');
    row.appendChild(this._small('Назад', () => { this.game.audio.uiBack(); this.showMainMenu(); }, 'primary'));
    panel.appendChild(row);
    s.appendChild(panel);
  }

  showCredits() { this.hideAll(); this.screens['credits-screen'].style.display = 'flex'; }

  // ================= ЛОББИ =================
  _buildLobby() {
    const s = this._screen('lobby-screen');
    const panel = h('div', 'panel');
    panel.innerHTML = '<h2>ЛОББИ</h2>';
    this.lobbyBody = h('div', '');
    panel.appendChild(this.lobbyBody);
    const row = h('div', 'btn-row');
    row.appendChild(this._small('Назад', () => { this.game.audio.uiBack(); this.showMainMenu(); }, 'primary'));
    panel.appendChild(row);
    s.appendChild(panel);
  }

  showLobby(mode) {
    this.hideAll();
    const body = this.lobbyBody;
    body.innerHTML = '';
    if (mode === 'create') {
      const code = this._genCode();
      body.appendChild(h('p', '', 'Код вашей комнаты. Поделитесь им с товарищем — он сможет присоединиться.'));
      body.appendChild(h('div', 'lobby-code', code));
      const row = h('div', 'btn-row');
      row.appendChild(this._small('Начать одиночную игру', () => { this.game.lobbyCode = code; this.game.newGame(); }, 'primary'));
      body.appendChild(row);
    } else {
      body.appendChild(h('p', '', 'Введите код комнаты, который вам передал хозяин лобби.'));
      const input = document.createElement('input');
      input.type = 'text'; input.maxLength = 8; input.placeholder = 'КОД';
      input.style.width = '100%'; input.style.fontSize = '22px'; input.style.textAlign = 'center';
      input.style.letterSpacing = '0.3em';
      body.appendChild(input);
      const err = h('p', '', ''); err.style.color = '#c98d82'; body.appendChild(err);
      const row = h('div', 'btn-row');
      row.appendChild(this._small('Присоединиться', () => {
        const v = input.value.trim().toUpperCase();
        if (!/^[A-Z0-9]{4,8}$/.test(v)) { err.textContent = 'Неверный формат кода (4–8 букв/цифр).'; this.game.audio.glitch(); return; }
        this.game.lobbyCode = v;
        this.toast(`Код принят: ${v}. Кооперативная синхронизация — этап 6; пока игра идёт одиночно с этим кодом.`, '');
        this.game.newGame();
      }, 'primary'));
      row.appendChild(this._small('Назад', () => { this.game.audio.uiBack(); this.showMainMenu(); }));
      body.appendChild(row);
    }
    const info = h('p', '', 'Примечание: сетевая синхронизация игроков и голосовой чат включаются на этапе 6 разработки. Сейчас лобби формирует комнату и запускает игру.');
    info.style.cssText = 'color:#6b7460; font-size:12px; margin-top:14px; text-align:center';
    body.appendChild(info);
    this.screens['lobby-screen'].style.display = 'flex';
  }

  _genCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = '';
    for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  }

  // ================= HUD =================
  _buildHUD() {
    const hud = h('div', '');
    hud.id = 'hud';
    hud.className = 'hidden';
    this.hud = hud;

    hud.appendChild(h('div', 'crosshair'));

    const floorBox = h('div', 'hud-floor');
    this.elFloor = h('div', 'num', '1');
    floorBox.appendChild(this.elFloor);
    floorBox.appendChild(h('div', 'label', 'ЭТАЖ'));
    hud.appendChild(floorBox);

    this.elTimer = h('div', 'hud-timer', '');
    this.elTimer.style.display = 'none';
    hud.appendChild(this.elTimer);

    this.elTask = h('div', 'hud-task');
    this.elTask.style.display = 'none';
    hud.appendChild(this.elTask);

    const stats = h('div', 'hud-stats');
    const mkStat = (id, icon) => {
      const st = h('div', 'stat');
      st.appendChild(h('div', 'icon', icon));
      const bar = h('div', 'bar');
      bar.id = id;
      const fill = document.createElement('i');
      const val = h('span', 'val', '100');
      bar.append(fill, val);
      st.appendChild(bar);
      stats.appendChild(st);
      return { fill, val };
    };
    this.bars = {
      hp: mkStat('bar-hp', '♥'),
      st: mkStat('bar-st', '⚡'),
      sa: mkStat('bar-sa', '◉'),
      bat: mkStat('bar-bat', '▮'),
    };
    hud.appendChild(stats);

    const coins = h('div', 'hud-coins');
    coins.innerHTML = '<small>ЖЕТОНЫ</small><span>0</span>';
    this.elCoins = coins.querySelector('span');
    hud.appendChild(coins);

    this.elSlots = h('div', 'hud-slots');
    hud.appendChild(this.elSlots);

    this.elPrompt = h('div', 'hud-prompt');
    hud.appendChild(this.elPrompt);

    this.elToasts = h('div', 'hud-toast');
    hud.appendChild(this.elToasts);

    const noise = h('div', 'hud-noise');
    noise.innerHTML = '<div class="lbl">ШУМ</div><div class="meter"><i></i></div>';
    this.elNoise = noise.querySelector('i');
    hud.appendChild(noise);

    this.elDetector = h('div', 'hud-detector');
    this.elDetector.innerHTML = '<div class="lbl">ДЕТЕКТОР ДВИЖЕНИЯ</div><div class="radar"></div>';
    this.elRadar = this.elDetector.querySelector('.radar');
    hud.appendChild(this.elDetector);

    this.root.appendChild(hud);
  }

  showHUD(v) { this.hud.classList.toggle('hidden', !v); }

  updateHUD(g) {
    const p = g.player;
    if (!p) return;
    const setBar = (b, v) => {
      b.fill.style.transform = `scaleX(${Math.max(0, v) / 100})`;
      b.val.textContent = Math.round(v);
    };
    setBar(this.bars.hp, p.health);
    setBar(this.bars.st, p.stamina);
    setBar(this.bars.sa, p.sanity);
    setBar(this.bars.bat, p.battery);

    this.elFloor.textContent = g.elevatorDisplayFloor ?? g.currentFloorNumber;
    this.elCoins.textContent = g.tokens;

    // таймер
    const ts = g.taskSystem;
    if (ts && (ts.state === 'active' || ts.state === 'hunt')) {
      this.elTimer.style.display = 'block';
      const t = Math.max(0, Math.ceil(ts.timeLeft));
      const mm = Math.floor(t / 60), ss = String(t % 60).padStart(2, '0');
      this.elTimer.textContent = ts.state === 'hunt' ? `ОХОТА · ${mm}:${ss}` : `${mm}:${ss}`;
      this.elTimer.classList.toggle('urgent', t < 30 || ts.state === 'hunt');
    } else {
      this.elTimer.style.display = 'none';
    }

    // задание
    if (ts && ts.spec && ts.state !== 'none' && ts.state !== 'done') {
      this.elTask.style.display = 'block';
      this.elTask.innerHTML = `<div class="task-title">${ts.title}</div>${ts.desc}`;
    } else {
      this.elTask.style.display = 'none';
    }

    // слоты
    this._renderSlots(g);

    // шум
    const noiseR = p.getNoise ? p.getNoise() : 0;
    this.elNoise.style.transform = `scaleX(${Math.min(1, noiseR / 20)})`;

    // детектор
    const showDet = p.selectedItem()?.id === 'detector' || g.elevatorAI.flags.cameras;
    this.elDetector.classList.toggle('show', !!showDet);
    if (showDet) this._renderRadar(g);
  }

  _renderSlots(g) {
    const p = g.player;
    const slots = this.elSlots;
    const n = p.slots;
    if (slots.childElementCount !== n) {
      slots.innerHTML = '';
      for (let i = 0; i < n; i++) {
        const s = h('div', 'slot empty');
        s.innerHTML = `<span class="key">${i + 1}</span>`;
        // тап по слоту на тач-устройствах выбирает предмет
        s.addEventListener('touchstart', (e) => {
          if (!this.game.touch?.active) return;
          e.preventDefault();
          e.stopPropagation();
          this.game.player.selectSlot(i);
        }, { passive: false });
        slots.appendChild(s);
      }
    }
    for (let i = 0; i < n; i++) {
      const el = slots.children[i];
      const item = p.inventory[i];
      el.classList.toggle('active', i === p.selected);
      if (item) {
        const def = ITEMS[item.id];
        el.classList.toggle('empty', false);
        let img = el.querySelector('img');
        if (!img) { img = document.createElement('img'); el.appendChild(img); }
        if (img.dataset.id !== item.id) { img.src = def.icon; img.dataset.id = item.id; }
        img.style.display = '';
        let cnt = el.querySelector('.cnt');
        if (!cnt) { cnt = h('span', 'cnt'); el.appendChild(cnt); }
        cnt.textContent = item.count > 1 ? item.count : '';
      } else {
        el.classList.add('empty');
        const img = el.querySelector('img'); if (img) img.style.display = 'none';
        const cnt = el.querySelector('.cnt'); if (cnt) cnt.textContent = '';
      }
    }
  }

  _renderRadar(g) {
    const radar = this.elRadar;
    const p = g.player;
    const monsters = g.monsters.filter((m) => !m.dead);
    if (radar.childElementCount !== monsters.length) {
      radar.innerHTML = '';
      monsters.forEach(() => radar.appendChild(h('div', 'blip')));
    }
    monsters.forEach((m, i) => {
      const blip = radar.children[i];
      const dx = m.position.x - p.position.x;
      const dz = m.position.z - p.position.z;
      // относительно взгляда игрока
      const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
      const rx = dx * c - dz * s;
      const rz = dx * s + dz * c;
      const scale = 5; // px/м
      const x = 75 + rx * scale;
      const y = 55 - rz * scale;
      const inRange = Math.hypot(dx, dz) < 20;
      blip.style.display = inRange ? 'block' : 'none';
      blip.style.left = `${Math.max(3, Math.min(147, x))}px`;
      blip.style.top = `${Math.max(3, Math.min(107, y))}px`;
    });
  }

  // ================= ПОДСКАЗКИ / ТОСТЫ / ПРОМПТ =================
  prompt(text) {
    if (!text) { this.elPrompt.classList.remove('show'); return; }
    if (this.elPrompt._last !== text) {
      this.elPrompt.innerHTML = text.replace('[E]', '<b>[E]</b>');
      this.elPrompt._last = text;
    }
    this.elPrompt.classList.add('show');
  }

  toast(msg, cls = '') {
    const t = h('div', `toast ${cls}`, msg);
    this.elToasts.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .5s'; }, 3200);
    setTimeout(() => t.remove(), 3800);
    while (this.elToasts.childElementCount > 4) this.elToasts.firstChild.remove();
  }

  _buildHint() {
    this.elHint = h('div', 'hint-box hide');
    this.elHint.innerHTML = `
      <b>УПРАВЛЕНИЕ</b><br/>
      WASD — движение · SHIFT — бег<br/>
      C — присед · SPACE — прыжок<br/>
      E — взаимодействие · F — фонарик<br/>
      TAB — инвентарь · Q — выбросить<br/>
      1–5 — слоты · ЛКМ — применить<br/>
      ESC — пауза`;
    this.root.appendChild(this.elHint);
  }

  showHints(v) {
    this.elHint.classList.toggle('hide', !v);
  }

  // ================= ИНВЕНТАРЬ =================
  _buildInventory() {
    const s = this._screen('inventory-screen');
    const panel = h('div', 'panel');
    panel.appendChild(h('h2', '', 'ИНВЕНТАРЬ'));
    this.invGrid = h('div', 'inv-grid');
    this.invDesc = h('div', 'inv-desc', '<b>Пусто</b>Возьмите предмет в руки (клик по слоту).');
    const actions = h('div', 'inv-actions');
    this.btnUse = this._small('Использовать (ЛКМ)', () => this.game.useInventoryItem());
    this.btnDrop = this._small('Выбросить (Q)', () => this.game.dropSelectedItem());
    this.btnCloseInv = this._small('Закрыть (TAB)', () => this.game.closeInventory(), 'primary');
    actions.append(this.btnUse, this.btnDrop, this.btnCloseInv);
    panel.append(this.invGrid, this.invDesc, actions);
    s.appendChild(panel);
  }

  openInventory() {
    this.renderInventory();
    this.screens['inventory-screen'].style.display = 'flex';
  }

  renderInventory() {
    const p = this.game.player;
    const grid = this.invGrid;
    grid.innerHTML = '';
    for (let i = 0; i < p.slots; i++) {
      const item = p.inventory[i];
      const slot = h('div', 'inv-slot');
      slot.innerHTML = `<span class="key">${i + 1}</span>`;
      if (item) {
        const def = ITEMS[item.id];
        const img = document.createElement('img');
        img.src = def.icon; img.alt = def.name;
        slot.appendChild(img);
        if (item.count > 1) slot.appendChild(h('span', 'cnt', item.count));
        if (i === p.selected) slot.style.borderColor = '#b8a15a';
        slot.addEventListener('mouseenter', () => {
          this.invDesc.innerHTML = `<b>${def.name}</b>${def.desc}`;
          this.game.audio.uiHover();
        });
        slot.addEventListener('click', () => {
          p.selected = i;
          this.renderInventory();
          this.invDesc.innerHTML = `<b>${def.name}</b>${def.desc}`;
        });
        slot.addEventListener('dblclick', () => this.game.useInventoryItem());
      } else {
        slot.classList.add('empty');
      }
      grid.appendChild(slot);
    }
  }

  // ================= ЛАВКА ЛИФТА =================
  _buildShop() {
    const s = this._screen('shop-screen');
    const panel = h('div', 'panel');
    panel.appendChild(h('h2', '', 'ЛАВКА ЛИФТА'));
    this.shopCoins = h('p', '', '');
    this.shopCoins.style.cssText = 'color:#b8a15a; text-align:center; letter-spacing:.2em';
    this.shopList = h('div', 'shop-list');
    const row = h('div', 'btn-row');
    row.appendChild(this._small('Закрыть', () => this.game.closeShop(), 'primary'));
    panel.append(this.shopCoins, this.shopList, row);
    s.appendChild(panel);
  }

  openShop() {
    this.renderShop();
    this.screens['shop-screen'].style.display = 'flex';
  }

  renderShop() {
    const g = this.game;
    this.shopCoins.textContent = `ЖЕТОНЫ: ${g.tokens}`;
    const list = this.shopList;
    list.innerHTML = '';
    for (const u of UPGRADES) {
      const owned = g.elevatorAI.purchased[u.id] || 0;
      const maxed = owned >= u.max;
      const afford = g.tokens >= u.cost;
      const item = h('div', `shop-item${maxed || !afford ? ' disabled' : ''}${owned ? ' owned' : ''}`);
      item.innerHTML = `
        <div class="info"><b>${u.name}${owned ? ` · куплено ${owned}/${u.max}` : ''}</b><span>${u.desc}</span></div>
        <div class="price">${maxed ? 'МАКС' : u.cost + ' жет.'}</div>`;
      item.addEventListener('click', () => {
        if (maxed) { this.toast('Уже куплено.', ''); return; }
        if (!afford) { this.toast('Не хватает жетонов.', 'warn'); this.game.audio.hitMetal(); return; }
        const r = g.elevatorAI.buy(u.id, g.tokens);
        if (r.ok) {
          g.tokens -= r.cost;
          g.audio.tokenSpend();
          g.applyUpgrades();
          this.toast(`Куплено: ${u.name}`, 'good');
          this.renderShop();
          g.saveGame();
        }
      });
      item.addEventListener('mouseenter', () => g.audio.uiHover());
      list.appendChild(item);
    }
  }

  closeShop() { this.screens['shop-screen'].style.display = 'none'; }

  // ================= ЯЩИК ЛИФТА =================
  _buildStorage() {
    const s = this._screen('storage-screen');
    const panel = h('div', 'panel');
    panel.appendChild(h('h2', '', 'ЯЩИК С ВЕЩАМИ'));
    this.storageInfo = h('p', '', 'Перенесите предметы между инвентарём и ящиком лифта.');
    this.storageGrid = h('div', 'inv-grid');
    this.storageInv = h('div', 'inv-grid');
    const row = h('div', 'btn-row');
    row.appendChild(this._small('Закрыть', () => this.game.closeStorage(), 'primary'));
    panel.append(this.storageInfo, h('p', '', '<b style="color:#b8a15a">ЯЩИК:</b>'), this.storageGrid, h('p', '', '<b style="color:#b8a15a">ИНВЕНТАРЬ (клик — положить):</b>'), this.storageInv, row);
    s.appendChild(panel);
  }

  openStorage() {
    this.renderStorage();
    this.screens['storage-screen'].style.display = 'flex';
  }

  renderStorage() {
    const g = this.game;
    const grid = this.storageGrid;
    grid.innerHTML = '';
    const cap = g.storageCapacity();
    g.storage.forEach((item, i) => {
      const def = ITEMS[item.id];
      const slot = h('div', 'inv-slot');
      if (item) {
        const img = document.createElement('img'); img.src = def.icon;
        slot.appendChild(img);
        if (item.count > 1) slot.appendChild(h('span', 'cnt', item.count));
        slot.addEventListener('mouseenter', () => {
          this.storageInfo.innerHTML = `<b style="color:#b8a15a">${def.name}</b> — ${def.desc}<br/><i style="color:#8b967c">Клик — взять в инвентарь.</i>`;
        });
        slot.addEventListener('click', () => {
          if (g.player.addItem(item.id, item.count)) {
            g.storage.splice(i, 1);
            g.audio.pickup();
            this.renderStorage();
          } else g.toast('Инвентарь полон.', 'warn');
        });
      } else slot.classList.add('empty');
      grid.appendChild(slot);
    });
    for (let i = g.storage.length; i < cap; i++) {
      const slot = h('div', 'inv-slot empty');
      grid.appendChild(slot);
    }

    const inv = this.storageInv;
    inv.innerHTML = '';
    const p = g.player;
    for (let i = 0; i < p.slots; i++) {
      const item = p.inventory[i];
      const slot = h('div', 'inv-slot');
      slot.innerHTML = `<span class="key">${i + 1}</span>`;
      if (item) {
        const def = ITEMS[item.id];
        const img = document.createElement('img'); img.src = def.icon;
        slot.appendChild(img);
        if (item.count > 1) slot.appendChild(h('span', 'cnt', item.count));
        slot.addEventListener('mouseenter', () => {
          this.storageInfo.innerHTML = `<b style="color:#b8a15a">${def.name}</b> — ${def.desc}<br/><i style="color:#8b967c">Клик — положить в ящик.</i>`;
        });
        slot.addEventListener('click', () => {
          if (g.storage.length >= cap) { g.toast('Ящик полон.', 'warn'); return; }
          const taken = p.removeSlot(i);
          if (taken) {
            g.storage.push(taken);
            g.audio.pickup();
            g.elevatorAI.record('stolen', 0); // перемещение в свой ящик — не кража
            this.renderStorage();
          }
        });
      } else slot.classList.add('empty');
      inv.appendChild(slot);
    }
  }

  closeStorage() { this.screens['storage-screen'].style.display = 'none'; }

  // ================= ЗАПИСКА =================
  _buildNote() {
    const s = this._screen('note-screen');
    const panel = h('div', 'panel');
    panel.appendChild(h('h2', '', 'ЗАПИСКА'));
    this.noteBody = h('div', '');
    const row = h('div', 'btn-row');
    row.appendChild(this._small('Убрать', () => { this.screens['note-screen'].style.display = 'none'; this.game.closeNote(); }, 'primary'));
    panel.append(this.noteBody, row);
    s.appendChild(panel);
  }

  showNote(n) {
    const text = NOTES[n] || 'Пустой лист.';
    this.noteBody.innerHTML = `<div class="note-text">${text}</div>`;
    this.screens['note-screen'].style.display = 'flex';
  }

  // ================= СМЕРТЬ =================
  _buildDeath() {
    const s = this._screen('death-screen');
    s.appendChild(h('h1', '', 'ВЫ УМЕРЛИ'));
    this.deathText = h('p', '', '');
    s.appendChild(this.deathText);
    const row = h('div', 'btn-row');
    row.append(
      this._small('Возродиться в лифте', () => this.game.respawn(), 'primary'),
      this._small('Загрузить сохранение', () => this.game.loadFromDeath()),
      this._small('В главное меню', () => this.game.deathToMenu()),
    );
    s.appendChild(row);
  }

  showDeath(source) {
    const names = {
      listener: 'Слушатель услышал ваш последний шаг.',
      observer: 'Наблюдатель дождался, когда вы отвернётесь.',
      mannequin: 'Манекен стоял слишком близко. Он всегда стоял рядом.',
      copier: 'Ваш двойник повторил ваш последний жест.',
      crawler: 'Ползун был быстрее.',
      mask: 'Существо в маске завершило операцию.',
      toy: 'Игрушка обняла вас слишком крепко.',
      passenger: 'Пассажир наконец стал агрессивным.',
      concierge: 'Консьерж не любит, когда его бьют.',
      fall: 'Вы упали там, где падать нельзя.',
      water: 'Вода поднялась слишком высоко.',
    };
    this.deathText.textContent = names[source] || 'Здание не отпускает своих жильцов.';
    this.hideAll();
    this.screens['death-screen'].style.display = 'flex';
  }

  // ================= КОНЦОВКА =================
  _buildEnding() {
    const s = this._screen('ending-screen');
    this.endingTitle = h('h1', '', '');
    this.endingType = h('div', 'ending-type', '');
    this.endingText = h('div', 'ending-text', '');
    s.append(this.endingTitle, this.endingType, this.endingText);
    const row = h('div', 'btn-row');
    row.appendChild(this._small('В главное меню', () => this.game.endingToMenu(), 'primary'));
    s.appendChild(row);
  }

  showEnding(key) {
    const e = ENDING_TEXTS[key] || ENDING_TEXTS.cyclic;
    this.endingTitle.textContent = e.title;
    this.endingType.textContent = e.type;
    this.endingText.textContent = e.text;
    this.hideAll();
    this.screens['ending-screen'].style.display = 'flex';
  }

  // ================= ОБЩЕЕ =================
  hideAll() {
    for (const s of Object.values(this.screens)) s.style.display = 'none';
  }

  showMainMenu() {
    this.hideAll();
    this.refreshContinue();
    this.screens['main-menu'].style.display = 'flex';
    this.showHUD(false);
    this.showHints(false);
  }

  showPause() {
    this.hideAll();
    this.screens['pause-screen'].style.display = 'flex';
  }

  // имя этажа для HUD/тостов
  floorName(n) { return FLOOR_NAMES[n] || null; }
}
