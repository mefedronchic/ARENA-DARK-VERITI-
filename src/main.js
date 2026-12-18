// Точка входа: «Последний лифт»
import { Game } from './game/Game.js';

const canvas = document.getElementById('game-canvas');
const uiRoot = document.getElementById('ui-root');

try {
  window.__game = new Game(canvas, uiRoot);
} catch (e) {
  console.error('Инициализация игры не удалась:', e);
  uiRoot.innerHTML = `
    <div class="screen" style="display:flex">
      <div class="panel" style="max-width:560px">
        <h2>ОШИБКА ЗАПУСКА</h2>
        <p>Не удалось запустить 3D-движок. Убедитесь, что браузер поддерживает WebGL.</p>
        <p style="color:#c98d82">${String(e.message || e)}</p>
      </div>
    </div>`;
}
