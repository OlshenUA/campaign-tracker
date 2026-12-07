"use strict";
// Те, що рендерер редактора (js/editor/*) бере з default-map.js і ui.js редактора, яких тут немає.
// Файли в js/editor/ — копії з редактора (tools/sync-editor.ps1), їх не правимо тут, а лише оновлюємо.
window.DEFAULT_MAP = {v: 2, W: 3200, H: 1513, seed: 7, settings: {}, shapes: [], stamps: [], texts: []};
const ROUTE_KINDS = ['road', 'rail', 'path'];
function isLineKind(k){ return k === 'river' || ROUTE_KINDS.includes(k); }
const visibleKinds = {}; // hitDecor у render.js читає це, трекер його не викликає
function L(uk){ return uk; } // i18n редактора (layerName у layers.js): трекер лише українською
var aiPreview = true; // switchLayer у layers.js (PageUp/PageDown редактора) з цим одразу виходить; шари трекера — look.js
