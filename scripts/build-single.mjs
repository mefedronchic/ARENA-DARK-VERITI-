// Сборка игры в ОДИН самодостаточный HTML-файл.
// Запуск: npm run single  →  «Последний-лифт.html» (открывается двойным кликом, без сервера)
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);

// 1. Продакшн-сборка Vite
execSync('npx vite build', { stdio: 'inherit' });

// 2. Инлайн CSS и JS в index.html
const dist = path.join(root, 'dist');
const html = readFileSync(path.join(dist, 'index.html'), 'utf8');
const assets = readdirSync(path.join(dist, 'assets'));
const jsName = assets.find((f) => f.endsWith('.js'));
const cssName = assets.find((f) => f.endsWith('.css'));
if (!jsName) throw new Error('Не найден JS-бандл в dist/assets');

const js = readFileSync(path.join(dist, 'assets', jsName), 'utf8');
const css = cssName ? readFileSync(path.join(dist, 'assets', cssName), 'utf8') : '';

// экранирование </script внутри кода, чтобы не разорвать тег
const safeJs = js.replace(/<\/script/gi, '<\\/script');

let out = html
  .replace(
    /<script\b[^>]*src="[^"]*"[^>]*><\/script>/,
    () => `<script type="module">\n${safeJs}\n</script>`,
  )
  .replace(/<link\b[^>]*rel="stylesheet"[^>]*>/, () => (css ? `<style>\n${css}\n</style>` : ''));

if (/<script\b[^>]*src=/.test(out)) throw new Error('Не удалось инлайнить JS');
if (/<link\b[^>]*rel="stylesheet"/.test(out)) throw new Error('Не удалось инлайнить CSS');

const target = path.join(root, 'Последний-лифт.html');
writeFileSync(target, out);
const kb = (Buffer.byteLength(out) / 1024).toFixed(0);
console.log(`\n✓ Готов один файл: Последний-лифт.html (${kb} КБ)`);
console.log('  Откройте его двойным кликом в браузере — сервер не нужен.');
