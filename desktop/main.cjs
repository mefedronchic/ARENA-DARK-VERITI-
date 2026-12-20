// Оболочка «Последний лифт» для Electron (Windows/Linux).
// Игра — один HTML-файл, весь функционал общей кодовой базы.
const { app, BrowserWindow } = require('electron');
const path = require('path');

const SMOKE = process.argv.includes('--smoke');

if (SMOKE) {
  // CI-проверка запуска: программный рендеринг (ANGLE/SwiftShader) без GPU,
  // disable-gpu НЕ ставим — он отключает WebGL в новых Chromium
  app.commandLine.appendSwitch('no-sandbox');
  app.commandLine.appendSwitch('use-gl', 'angle');
  app.commandLine.appendSwitch('use-angle', 'swiftshader');
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 600,
    autoHideMenuBar: true,
    backgroundColor: '#0a0c08',
    title: 'Последний лифт',
    icon: path.join(__dirname, 'icon.png'),
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  win.once('ready-to-show', () => {
    win.show();
    if (!SMOKE) win.focus();
  });

  // запрет навигации наружу и всплывающих окон
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setVisualZoomLevelLimits(1, 1);

  // F11 — полный экран; блокируем масштаб страницы Ctrl+/-/0
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    }
    if (input.control && ['+', '-', '=', '0'].includes(input.key)) {
      event.preventDefault();
    }
  });

  win.loadFile(path.join(__dirname, 'Последний-лифт.html'));

  if (SMOKE) {
    let done = false;
    const finish = (ok, msg) => {
      if (done) return;
      done = true;
      console.log(ok ? 'SMOKE OK' : 'SMOKE FAIL: ' + msg);
      app.exit(ok ? 0 : 1);
    };
    win.webContents.on('did-fail-load', (_e, code, desc) => finish(false, `load ${code} ${desc}`));
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const state = await win.webContents.executeJavaScript(
            'window.__game ? window.__game.state : null',
          );
          finish(state === 'menu', 'game state=' + state);
        } catch (err) {
          finish(false, String(err));
        }
      }, 4000);
    });
    setTimeout(() => finish(false, 'timeout'), 45000);
  }

  return win;
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
