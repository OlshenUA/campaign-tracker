# Сюзерен · Трекер Кампанії

Спільний сайт для майстра й гравців настільної рольової кампанії: мапа з [редактора «Сюзерен»](https://github.com/OlshenUA/suzerain-map-editor), журнал пригод, роздатки, нотатки й маршрут загону на ігровому календарі.

**Сайт:** <https://olshenua.github.io/suzerain-campaign-tracker/>

## Що вміє

- **Мапа з редактора** — той самий рендерер, тож мапа виглядає точно так само. Завантажується з бібліотеки редактора в тому ж браузері або з файлу `.json`. Оновлення мапи зберігає всі прив'язки.
- **Видимість** — майстер ховає й відкриває штампи, поселення, дороги, плями, написи. Гравці прихованого не отримують зовсім: їм публікується окрема версія кампанії без таємниць.
- **Віконце місця** — клік по місцю на мапі: що там відбувалося, хто з персонажів там був і коли, що знайшли, нотатки гравців.
- **Журнал** — записи з датою в грі, сесією, місцями, персонажами й роздатками. Поле «Таємне» бачить лише майстер.
- **Роздатки** — тексти (стилізовані під лист) і зображення. Поки гравці роздатку не знайшли, вона прихована.
- **Календар і маршрут** — свій календар кампанії; таймлайн унизу перемикає дату й показує, де тоді був загін і яким шляхом ішов. Кілька загонів, якщо партія розділилась.
- **Нотатки гравців** — спільні або «лише для мене», з прив'язкою до місця й дати.
- **Вхід за кодом кімнати** — гравцям не треба реєструватися. Майстер заходить кодом і паролем з будь-якого пристрою.

## Як запустити

Сайт статичний (GitHub Pages, без збірки). Спільні дані — у безкоштовній Firebase Realtime Database: як підключити, описано в [SETUP.md](SETUP.md). Без Firebase трекер працює в локальному режимі (усе в одному браузері) — щоб спробувати.

Локально: будь-який статичний сервер у теці проєкту, наприклад `py -m http.server 8766`.

---

# Suzerain · Campaign Tracker

A shared website for a tabletop RPG campaign's GM and players: a map from the [Suzerain map editor](https://github.com/OlshenUA/suzerain-map-editor), a campaign journal, handouts, player notes and the party's route on an in-game calendar.

- The GM hides and reveals map locations; players never receive hidden content (a separate public copy is published).
- Click a place on the map to see what happened there, who was there and when, what was found, and players' notes.
- A timeline lets everyone scroll through in-game dates and see where the party was and the path it took.
- Players join with a room code — no sign-up. The GM uses the room code plus a GM password.
- Static site on GitHub Pages; shared data in a free Firebase Realtime Database ([SETUP.md](SETUP.md), in Ukrainian). The interface is Ukrainian for now.

MIT License.
