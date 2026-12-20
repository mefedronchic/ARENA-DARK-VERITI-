# Установка (INSTALL)

Куда смотреть после скачивания файла из [GitHub Releases](https://github.com/mefedronchic/ARENA-DARK-VERITI-/releases).

## Windows 10/11 (x64)

**Установщик** `The-Last-Elevator-…-Windows-x64-Setup.exe`:
1. Запустите файл — мастер установки (NSIS) откроется без запроса прав
   администратора (установка в профиль пользователя).
2. Следуйте подсказкам; игра появится в меню «Пуск» и на рабочем столе.
3. SmartScreen может предупредить «Неизвестный издатель» — это ожидаемо:
   приложение не подписано коммерческим сертификатом. Нажмите
   «Сведения» → «Всё равно запустить».

**Портативная версия** `The-Last-Elevator-…-Windows-x64-Portable.zip`:
распакуйте архив в любую папку и запустите `Последний лифт.exe` —
установка не нужна.

**Windows на ARM (arm64)**: `…-Windows-arm64-Setup.exe`.

**Удаление**: «Приложения и возможности» → «Последний лифт» → Удалить
(портативная версия удаляется удалением папки).

## Linux

### AppImage (Ubuntu, Debian, Fedora, Mint, openSUSE, Arch…)
```bash
chmod +x The-Last-Elevator-*-x86_64.AppImage
./The-Last-Elevator-*-x86_64.AppImage
```
Если вылезает ошибка про FUSE:
```bash
sudo apt install libfuse2        # Debian/Ubuntu/Mint
sudo dnf install fuse-libs       # Fedora
```
Для ARM-устройств: `…-Linux-arm64.AppImage`.

### deb (Debian/Ubuntu/Mint)
```bash
sudo dpkg -i The-Last-Elevator-*-amd64.deb
# если dpkg ругается на зависимости:
sudo apt -f install
```
Приложение появится в меню приложений; удаление: `sudo apt remove последний-лифт`
(точное имя — в выводе `dpkg -l | grep -i лифт`).

### tar.gz (любой дистрибутив, без root)
```bash
tar -xzf The-Last-Elevator-*-x86_64.tar.gz
cd linux-unpacked
./Последний\ лифт
```

## Android 7.0+

1. Скачайте APK:
   - `…-Android-arm64-v8a.apk` — большинство современных телефонов;
   - `…-Android-armeabi-v7a.apk` — старые 32-битные устройства;
   - `…-Android-x86_64.apk` — эмуляторы;
   - `…-Android-Universal.apk` — если не уверены в архитектуре.
2. Откройте файл → разрешите установку из неизвестных источников.
3. Для Google Play издатель использует `…-Android.aab`.

Игра работает в полноэкранном альбомном режиме, сенсорное управление
включается автоматически (джойстик слева, обзор — свайпом по экрану).

## Браузер (без установки)

Скачайте `The-Last-Elevator-….html` и откройте двойным кликом в
Chrome/Edge/Firefox/Safari с поддержкой WebGL2. Интернет не нужен.

## Проверка подписи/контрольных сумм

```bash
sha256sum -c SHA256SUMS.txt --ignore-missing
```
`SHA256SUMS.txt` лежит в том же релизе. Подробнее — раздел «Проверка
подлинности» в release notes.

## Системные требования

См. таблицу в [README](README.md) и в release notes релиза.
