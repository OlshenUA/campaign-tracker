"use strict";
// Налаштування трекера.
// firebase: null — локальний режим: усе зберігається лише в цьому браузері (зручно спробувати чи готуватися).
// Щоб гравці бачили кампанію зі своїх пристроїв і писали нотатки, створи безкоштовний проєкт Firebase
// і встав сюди його конфіг (покроково — у SETUP.md). Цей конфіг не секретний: його бачить кожен відвідувач сайту,
// а захищають дані правила з database.rules.json.
const TRACKER_CONFIG = {
  firebase: null,
  // firebase: {
  //   apiKey: '...',
  //   authDomain: '<project>.firebaseapp.com',
  //   databaseURL: 'https://<project>-default-rtdb.europe-west1.firebasedatabase.app',
  //   projectId: '<project>',
  //   appId: '...',
  // },
  firebaseSdk: '10.14.1',
  editorUrl: 'https://olshenua.github.io/suzerain-map-editor/',
};
