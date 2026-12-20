# Процесс релиза (RELEASE)

Как выпустить новый версию «Последнего лифта» на все платформы.

## 1. Подготовка версии

```bash
# поднять версию во всех местах сразу (package.json, desktop, android)
node scripts/set-version.mjs v1.1.0
```

Обновите `CHANGELOG.md`: перенесите изменения из `Unreleased` в новый раздел
`[1.1.0] — ГГГГ-ММ-ДД`.

Коммит и пуш в основную ветку:

```bash
git add -A
git commit -m "релиз: v1.1.0"
git push origin main
```

## 2. Запуск сборки

**Автоматически**: создайте и запушьте тег —

```bash
git tag v1.1.0
git push origin v1.1.0
```

Workflow **Release** (`.github/workflows/release.yml`) параллельно соберёт:

| Job | Что делает | Тесты |
|---|---|---|
| `linux` | AppImage + deb (x64/arm64), tar.gz, однофайловая версия | Electron smoke под xvfb |
| `windows` | Setup.exe + Portable.zip (x64/arm64) | Electron smoke |
| `android` | APK по ABI + Universal, AAB (Capacitor + Gradle) | сборка + подпись |
| `publish` | SHA256SUMS.txt + release notes + `gh release create` | проверка полноты всех артефактов |

**Вручную** (без публикации): Actions → **Release** → **Run workflow** —
соберёт и покажет артефакты, релиз не создастся.

## 3. Секреты (GitHub Secrets)

| Secret | Обязателен? | Назначение |
|---|---|---|
| `ANDROID_KEYSTORE_BASE64` | для Google Play | base64-содержимое вашего .jks (см. ниже) |
| `ANDROID_KEYSTORE_PASSWORD` | с ним | пароль keystore |
| `ANDROID_KEY_ALIAS` | с ним | alias ключа |
| `ANDROID_KEY_PASSWORD` | опц. (= пароль keystore) | пароль ключа |

Если секретов нет — CI сам создаёт **временный ключ** и подписывает APK им:
игру можно устанавливать и тестировать, но публиковать в Google Play таким
APK нельзя. Предупреждение будет видно в логах workflow.

Создание keystore (один раз, локально — **никогда не коммитьте его**):

```bash
keytool -genkeypair -v -keystore release.jks -alias lastelevator \
  -keyalg RSA -keysize 2048 -validity 10950
base64 -w0 release.jks   # значение → ANDROID_KEYSTORE_BASE64
```

Файл `*.jks`/`*.keystore` уже исключён из индекса Git.

> Никакие пароли, токены и ключи не хранятся в коде репозитория —
> только в GitHub Secrets.

## 4. Что происходит при публикации

1. Каждый job собирает артефакты и приводит их к именам вида
   `Последний-лифт-v1.1.0-Платформа-Архитектура.расширение`.
2. Job `publish` скачивает все артефакты, проверяет **полноту и непустоту**
   каждого обязательного файла (сбой, если чего-то нет), считает SHA-256.
3. Формируется `SHA256SUMS.txt` и release notes из
   `docs/release-notes-template.md` (подставляется `{{VERSION}}`).
4. `gh release create v1.1.0 …` публикует релиз с таблицей скачивания,
   инструкциями по установке, требованиями и ограничениями.

## 5. Проверка после публикации

- Страница релиза: https://github.com/mefedronchic/ARENA-DARK-VERITI-/releases
- Все ли артефакты на месте и непустые.
- Скачать 1–2 файла и сверить с `SHA256SUMS.txt`.
- Установить по одной сборке на каждую доступную ОС (см. INSTALL.md).

## Частые проблемы

| Симптом | Причина / решение |
|---|---|
| Релиз не создан, job `publish` красный | в логе указан отсутствующий артефакт — смотрите, какой job его не собрал |
| Windows-сборка упала на smoke | посмотрите лог `npx electron . --smoke`; типичное — битая копия HTML (шаг «Подготовка файлов оболочки») |
| APK не подписывается ключом Play | не заданы Secrets `ANDROID_KEYSTORE_*` |
| Нужно пересобрать тот же тег | удалите релиз (`gh release delete vX.Y.Z`) и тег, запушьте заново, либо `gh release upload … --clobber` |
