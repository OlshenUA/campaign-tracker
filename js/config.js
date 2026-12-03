"use strict";
// Налаштування трекера.
// firebase: null — локальний режим: усе зберігається лише в цьому браузері (зручно спробувати чи готуватися).
// Щоб гравці бачили кампанію зі своїх пристроїв і писали нотатки, створи безкоштовний проєкт Firebase
// і встав сюди його конфіг (покроково — у SETUP.md). Цей конфіг не секретний: його бачить кожен відвідувач сайту,
// а захищають дані правила з database.rules.json.
const TRACKER_CONFIG = {
  firebase: {
    apiKey: "AIzaSyA1kEosiYyQMCLp3ihaIns60LN0qUVC-as",
    authDomain: "campaign-tracker-447bc.firebaseapp.com",
    databaseURL: "https://campaign-tracker-447bc-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "campaign-tracker-447bc",
    storageBucket: "campaign-tracker-447bc.firebasestorage.app",
    messagingSenderId: "1036018763550",
    appId: "1:1036018763550:web:861408eaba89b2fb21eb0f"
  },
  firebaseSdk: '10.14.1',
  editorUrl: 'https://olshenua.github.io/suzerain-map-editor/',
  repo: 'OlshenUA/campaign-tracker',   // для підказок файлів з assets/ (GitHub API)
};
