# Знімки для довідки «?»

Довідка (`js/help.js`) показує знімки з `img/help/<назва>.jpg`. Після помітних змін інтерфейсу їх варто перезняти.

Режим знімків: `index.html?shot=<назва>`. Він не підключається до бази, нічого не зберігає й відкриває вигадану демо-кампанію (`js/shots.js`) очима гравця «Ярема»:

| назва | що на знімку |
|---|---|
| `map` | мапа, маршрут, віконце місця «Гнилий Брід» |
| `sheet` | аркуш персонажа зі швидкими нотатками |
| `note` | нова нотатка з вибором «хто бачить» |
| `journal` | журнал, хроніка за сесіями |
| `tasks` | вкладка «Завдання»: активні, виконані, провалені |
| `status` | статус загону з розгорнутою фракцією |
| `board` | дошка розслідувань із картками й нитками |
| `help` | сама довідка (для перевірки, не знімається) |

Запустіть сервер (`py -m http.server 8766` у теці проєкту) і в Git Bash:

```bash
CH="/c/Program Files/Google/Chrome/Application/chrome.exe"
for shot in map sheet journal board tasks status note; do
  rm -rf "$TEMP/tracker-shot-$shot"
  "$CH" --headless=new --disable-gpu --hide-scrollbars --no-first-run \
    --user-data-dir="$TEMP/tracker-shot-$shot" --window-size=1280,760 --virtual-time-budget=15000 \
    --screenshot="$(cygpath -w "$PWD/img/help/$shot.jpg")" "http://localhost:8766/index.html?shot=$shot"
done
```

Частину знімка сторінка довідки може показати через `crop: [x, y, w, h]` (пікселі знімка 1280×760). Щоб усі побачили оновлену довідку ще раз, змініть ключ `HELP_SEEN` у `js/help.js`.
