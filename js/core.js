/* ==========================================================
   core.js — спільний стан застосунку, підготовка даних, фільтри.
   Усі модулі звертаються до глобального об’єкта App.
   ========================================================== */
(function () {
  "use strict";

  var App = (window.App = {});
  App.YEAR_MIN = 860;
  App.YEAR_MAX = 2026;
  App.STORE = {
    custom: "uaHistoryMap.customEvents", plans: "uaHistoryMap.lessonPlans",
    overrides: "uaHistoryMap.overrides", hidden: "uaHistoryMap.hidden",
    progress: "uaHistoryMap.progress", user: "uaHistoryMap.user", pin: "uaHistoryMap.teacherPin",
    packMeta: "uaHistoryMap.packMeta"
  };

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

  /* Режим із сервером: уроки створюють лише викладачі, учні тільки проходять їх */
  App.cloudOn = function () { return !!(App.cloud && App.cloud.enabled); };
  App.canPlan = function () { return App.teacher || !App.cloudOn(); };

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
    var lat = c.lat, lng = c.lng;
    return {
      id: c.id, y: c.year, y2: c.year2 || 0, d: c.d || String(c.year), place: "custom:" + lat.toFixed(2) + "," + lng.toFixed(2),
      lat: lat, lng: lng, placeName: c.placeName || "Позначено викладачем",
      cat: c.cat || "e", key: !!c.key, title: c.title, desc: c.desc,
      topic: c.topic != null ? c.topic : App.topicForYear(c.year), custom: true, test: c.test || "", note: c.note || ""
    };
  };

  App.customRaw = App.load(App.STORE.custom, []);
  // сумісність зі старою версією, де не було категорії
  App.customRaw.forEach(function (c) { if (!c.cat) c.cat = "e"; });

  /* Зміни викладача до вбудованих подій: { id: { поле: нове значення } } — зберігаємо лише відмінності */
  App.overrides = App.load(App.STORE.overrides, {});
  App.hidden = App.load(App.STORE.hidden, {});
  App.OVERRIDE_FIELDS = ["title", "desc", "d", "y", "y2", "lat", "lng", "placeName", "cat", "key", "topic", "test", "note"];

  function applyOverride(ev, o) {
    var copy = Object.assign({}, ev);
    App.OVERRIDE_FIELDS.forEach(function (f) { if (o[f] !== undefined) copy[f] = o[f]; });
    if (o.lat !== undefined || o.lng !== undefined) copy.place = "custom:" + copy.lat.toFixed(2) + "," + copy.lng.toFixed(2);
    if (o.y !== undefined && o.topic === undefined) copy.topic = App.topicForYear(copy.y);
    copy.edited = true;
    return copy;
  }

  App.rebuildEvents = function () {
    var base = (App._base = App._base || EVENTS_RAW.map(fromRaw));
    var all = base.map(function (ev) { return App.overrides[ev.id] ? applyOverride(ev, App.overrides[ev.id]) : ev; })
      .concat(App.customRaw.map(App.fromCustom));
    all.forEach(function (ev) { ev.hidden = !!App.hidden[ev.id]; });
    App.allEvents = all.sort(function (a, b) { return a.y - b.y; });
    App.byIdAll = {};
    App.allEvents.forEach(function (ev) { App.byIdAll[ev.id] = ev; });
    // приховані події зникають з карти, списків і тренажера, але лишаються в кабінеті
    App.events = App.allEvents.filter(function (ev) { return !ev.hidden; });
    App.byId = {};
    App.events.forEach(function (ev) { App.byId[ev.id] = ev; });
  };
  App.baseEvent = function (id) {
    return (App._base || []).filter(function (e) { return e.id === id; })[0] || null;
  };
  App.saveContent = function () {
    App.save(App.STORE.custom, App.customRaw);
    App.save(App.STORE.overrides, App.overrides);
    App.save(App.STORE.hidden, App.hidden);
    App.rebuildEvents();
    App.emit("change", { custom: true });
    App.emit("content");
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
