/* ==========================================================
   core.js — спільний стан застосунку, підготовка даних, фільтри.
   Усі модулі звертаються до глобального об’єкта App.
   ========================================================== */
(function () {
  "use strict";

  var App = (window.App = {});
  App.YEAR_MIN = 860;
  App.YEAR_MAX = 2026;
  App.STORE = { custom: "uaHistoryMap.customEvents", plans: "uaHistoryMap.lessonPlans" };

  /* ---------- Допоміжні функції ---------- */
  App.$ = function (id) { return document.getElementById(id); };
  App.esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  App.safeUrl = function (u) { return /^https?:\/\//i.test(u || "") ? u : ""; };
  App.clampYear = function (y) { return Math.max(App.YEAR_MIN, Math.min(App.YEAR_MAX, Math.round(y))); };
  App.load = function (key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; }
  };
  App.save = function (key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* приватний режим — ігноруємо */ }
  };

  /* ---------- Події-повідомлення між модулями ---------- */
  var handlers = {};
  App.on = function (name, fn) { (handlers[name] = handlers[name] || []).push(fn); };
  App.emit = function (name, data) { (handlers[name] || []).forEach(function (fn) { fn(data); }); };

  /* ---------- Стан ---------- */
  App.state = {
    year: 1649,
    topic: -1,          // -1 = усі теми
    mode: "upto",       // upto | near | all
    cats: { b: true, p: true, e: true, t: true, c: true },
    keyOnly: false,
    query: "",
    lesson: null        // {ids:[], i:0} коли триває урок
  };

  /* ---------- Теми ---------- */
  App.topicById = function (id) {
    for (var i = 0; i < TOPICS.length; i++) if (TOPICS[i].id === id) return TOPICS[i];
    return null;
  };
  App.topicForYear = function (y) {
    for (var i = 0; i < TOPICS.length; i++) if (y >= TOPICS[i].from && y < TOPICS[i].to + 1) return TOPICS[i].id;
    return TOPICS[TOPICS.length - 1].id;
  };

  /* ---------- Підготовка подій ---------- */
  // стабільний id з року й назви — щоб плани уроків не «з’їжджали», коли додаються нові рядки
  function slug(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) >>> 0; return h.toString(36); }
  function fromRaw(r, i) {
    var p = PLACES[r[3]];
    return {
      id: "e" + Math.floor(r[0]) + "_" + slug(r[6]),
      y: r[0], y2: r[1] || 0, d: r[2],
      place: r[3], lat: p[0], lng: p[1], placeName: p[2],
      cat: r[4], key: !!r[5], title: r[6], desc: r[7],
      topic: r[8] != null ? r[8] : App.topicForYear(r[0]),
      custom: false, test: ""
    };
  }
  App.fromCustom = function (c) {
    return {
      id: c.id, y: c.year, y2: 0, d: String(c.year), place: "custom:" + c.lat.toFixed(2) + "," + c.lng.toFixed(2),
      lat: c.lat, lng: c.lng, placeName: "Позначено викладачем",
      cat: c.cat || "e", key: false, title: c.title, desc: c.desc,
      topic: App.topicForYear(c.year), custom: true, test: c.test || ""
    };
  };

  App.customRaw = App.load(App.STORE.custom, []);
  // сумісність зі старою версією, де не було категорії
  App.customRaw.forEach(function (c) { if (!c.cat) c.cat = "e"; });

  App.rebuildEvents = function () {
    var base = (App._base = App._base || EVENTS_RAW.map(fromRaw));
    App.events = base.concat(App.customRaw.map(App.fromCustom))
      .sort(function (a, b) { return a.y - b.y; });
    App.byId = {};
    App.events.forEach(function (ev) { App.byId[ev.id] = ev; });
  };
  App.rebuildEvents();

  /* ---------- Фільтрація ---------- */
  function matchesQuery(ev, q) {
    if (!q) return true;
    return (ev.title + " " + ev.desc + " " + ev.d + " " + ev.placeName).toLowerCase().indexOf(q) !== -1;
  }
  App.inTime = function (ev) { return inTime(ev, App.state); };
  function inTime(ev, s) {
    if (s.mode === "all") return true;
    var end = ev.y2 || ev.y;
    if (s.mode === "near") return end >= s.year - 50 && ev.y <= s.year + 50;
    return ev.y < s.year + 1; // «до обраного року» включно
  }

  /* Події, що відповідають фільтрам. opts.ignoreTime — без урахування повзунка */
  App.filtered = function (opts) {
    var s = App.state, q = s.query.trim().toLowerCase();
    opts = opts || {};
    return App.events.filter(function (ev) {
      if (s.topic !== -1 && ev.topic !== s.topic) return false;
      if (!s.cats[ev.cat]) return false;
      if (s.keyOnly && !ev.key) return false;
      if (!matchesQuery(ev, q)) return false;
      if (q) return true; // під час пошуку показуємо всі збіги, незалежно від року
      return opts.ignoreTime ? true : inTime(ev, s);
    });
  };

  /* Події, які зараз видно на карті (у режимі уроку — лише події уроку) */
  App.visible = function () {
    var L = App.state.lesson;
    // під час уроку події «відкриваються» поступово — до поточного кроку включно
    if (L) return L.ids.slice(0, L.i + 1).map(function (id) { return App.byId[id]; }).filter(Boolean);
    return App.filtered();
  };

  /* Змінити стан і повідомити всі модулі */
  App.set = function (patch) {
    for (var k in patch) App.state[k] = patch[k];
    App.emit("change", patch);
  };

  /* Зручне форматування */
  App.yearLabel = function (y) { return y < 0 ? Math.abs(y) + " до н. е." : String(y); };
})();
