/* Блок 4. Логіка */
(function () {
"use strict";
 
/* ---------- 4.1 База даних подій ----------
   Замініть посилання "test" на ваші реальні Google Forms. */
var FORM_PLACEHOLDER = "https://docs.google.com/forms/";
var baseEvents = [
  { id: "e1", year: 988, lat: 50.4547, lng: 30.5238, title: "Хрещення Русі",
    desc: "Великий князь Володимир Святославич охрестив киян у водах Дніпра та запровадив християнство як державну релігію Київської Русі.", test: FORM_PLACEHOLDER },
  { id: "e2", year: 1240, lat: 50.4501, lng: 30.5234, title: "Облога та падіння Києва",
    desc: "Війська Батия після тривалого штурму здобули Київ. Подія стала символом занепаду Київської Русі в монгольську добу.", test: FORM_PLACEHOLDER },
  { id: "e3", year: 1648, lat: 48.3447, lng: 33.5008, title: "Битва під Жовтими Водами",
    desc: "Перша велика перемога війська Богдана Хмельницького над коронною армією Речі Посполитої на початку Національно-визвольної війни.", test: FORM_PLACEHOLDER },
  { id: "e4", year: 1654, lat: 50.0753, lng: 31.4545, title: "Переяславська рада",
    desc: "Українська козацька старшина ухвалила військово-політичний союз із Московським царством. Тлумачення угоди залишається предметом дискусій істориків.", test: FORM_PLACEHOLDER },
  { id: "e5", year: 1709, lat: 49.6150, lng: 34.5600, title: "Полтавська битва",
    desc: "Вирішальна битва Північної війни між армією Петра I та шведським військом Карла XII за участі козаків гетьмана Івана Мазепи.", test: FORM_PLACEHOLDER },
  { id: "e6", year: 1918, lat: 51.0000, lng: 31.6500, title: "Бій під Крутами",
    desc: "Бій українських студентів і юнаків з більшовицькими військами Муравйова біля станції Крути. Місце позначено приблизно.", test: FORM_PLACEHOLDER },
  { id: "e7", year: 1986, lat: 51.3890, lng: 30.0994, title: "Чорнобильська катастрофа",
    desc: "Аварія на четвертому енергоблоці Чорнобильської АЕС — найбільша техногенна катастрофа XX століття.", test: FORM_PLACEHOLDER },
  { id: "e8", year: 1991, lat: 50.4478, lng: 30.5329, title: "Проголошення незалежності України",
    desc: "24 серпня 1991 року Верховна Рада ухвалила Акт проголошення незалежності, підтверджений на референдумі 1 грудня 1991 року.", test: FORM_PLACEHOLDER }
];
 
var STORE_KEY = "uaHistoryMap.customEvents";
var customEvents = loadCustom();
var events = baseEvents.concat(customEvents);
var markers = {}; // id -> Leaflet marker
 
/* ---------- 4.2 Допоміжні функції ---------- */
function esc(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}
function safeUrl(u) {
  return /^https?:\/\//i.test(u || "") ? u : "";
}
function loadCustom() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || []; } catch (e) { return []; }
}
function saveCustom() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(customEvents)); } catch (e) { /* ігноруємо */ }
}
var $ = function (id) { return document.getElementById(id); };
 
/* ---------- 4.3 Карта ---------- */
var map = L.map("map", { zoomControl: false }).setView([50.4501, 30.5234], 6);
L.control.zoom({ position: "topright" }).addTo(map);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 18,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
}).addTo(map);
 
function popupHtml(ev) {
  var url = safeUrl(ev.test);
  return '<div class="pop-year">' + esc(ev.year) + ' рік</div>' +
    '<h3 class="pop-title">' + esc(ev.title) + '</h3>' +
    '<p class="pop-text">' + esc(ev.desc) + '</p>' +
    (url ? '<a class="pop-btn" href="' + esc(url) + '" target="_blank" rel="noopener">Пройти тест</a>'
         : '<span class="hint">Тест для цієї події ще не додано.</span>');
}
 
function createMarker(ev) {
  var icon = L.divIcon({
    className: "",
    html: '<span class="pin' + (ev.custom ? " custom" : "") + '">' + esc(ev.year) + "</span>",
    iconSize: [0, 0]
  });
  var m = L.marker([ev.lat, ev.lng], { icon: icon, title: ev.title });
  m.bindPopup(popupHtml(ev), { maxWidth: 300 });
  markers[ev.id] = m;
}
 
/* ---------- 4.4 Оновлення маркерів і списку за роком ---------- */
var range = $("yearRange"), yearOut = $("yearOut"), mode = $("mode"), list = $("eventList");
 
function isVisible(ev, year) {
  if (mode.value === "all") return true;
  if (mode.value === "near") return Math.abs(ev.year - year) <= 50;
  return ev.year <= year;
}
 
function render() {
  var year = Number(range.value);
  yearOut.textContent = year;
  list.innerHTML = "";
  var sorted = events.slice().sort(function (a, b) { return a.year - b.year; });
  var shown = 0;
 
  sorted.forEach(function (ev) {
    var m = markers[ev.id];
    var visible = isVisible(ev, year);
    if (visible) { if (!map.hasLayer(m)) m.addTo(map); shown++; }
    else if (map.hasLayer(m)) { map.removeLayer(m); }
 
    if (visible) {
      var li = document.createElement("li");
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "event-item";
      btn.innerHTML = '<span class="event-year">' + esc(ev.year) + '</span><span class="event-title">' + esc(ev.title) + "</span>";
      btn.addEventListener("click", function () { focusEvent(ev.id); });
      li.appendChild(btn);
      list.appendChild(li);
    }
  });
 
  if (!shown) {
    var empty = document.createElement("li");
    empty.className = "empty";
    empty.textContent = "У цей період подій немає. Пересуньте повзунок або змініть фільтр.";
    list.appendChild(empty);
  }
}
 
function focusEvent(id) {
  var m = markers[id];
  if (!m) return;
  if (!map.hasLayer(m)) m.addTo(map);
  map.flyTo(m.getLatLng(), Math.max(map.getZoom(), 8), { duration: .8 });
  m.openPopup();
}
 
/* ---------- 4.5 Вкладки та мобільне меню ---------- */
function selectTab(name) {
  ["events", "teacher"].forEach(function (n) {
    $("tab-" + n).setAttribute("aria-selected", String(n === name));
    $("panel-" + n).classList.toggle("active", n === name);
  });
}
$("tab-events").addEventListener("click", function () { selectTab("events"); });
$("tab-teacher").addEventListener("click", function () { selectTab("teacher"); });
$("toggleSidebar").addEventListener("click", function () {
  $("sidebar").classList.toggle("hidden");
});
 
/* ---------- 4.6 Панель викладача: додавання подій ---------- */
var msg = $("formMsg");
function setMsg(text, type) { msg.textContent = text; msg.className = "msg " + (type || ""); }
 
// Клік по карті підставляє координати у форму (коли відкрита вкладка викладача)
map.on("click", function (e) {
  if (!$("panel-teacher").classList.contains("active")) return;
  $("fLat").value = e.latlng.lat.toFixed(4);
  $("fLng").value = e.latlng.lng.toFixed(4);
  setMsg("Координати взято з карти.", "ok");
});
 
$("eventForm").addEventListener("submit", function (e) {
  e.preventDefault();
  var title = $("fTitle").value.trim();
  var year = parseInt($("fYear").value, 10);
  var lat = parseFloat($("fLat").value);
  var lng = parseFloat($("fLng").value);
  var desc = $("fDesc").value.trim();
  var test = $("fTest").value.trim();
 
  if (!title || !desc) return setMsg("Заповніть назву та опис події.", "err");
  if (isNaN(year) || year < 900 || year > 2020) return setMsg("Рік має бути від 900 до 2020.", "err");
  if (isNaN(lat) || lat < -90 || lat > 90) return setMsg("Широта має бути від -90 до 90.", "err");
  if (isNaN(lng) || lng < -180 || lng > 180) return setMsg("Довгота має бути від -180 до 180.", "err");
  if (test && !safeUrl(test)) return setMsg("Посилання на тест має починатися з http:// або https://", "err");
 
  var ev = { id: "c" + Date.now(), year: year, lat: lat, lng: lng, title: title, desc: desc, test: test, custom: true };
  customEvents.push(ev);
  events.push(ev);
  saveCustom();
  createMarker(ev);
 
  range.value = year;       // переносимо повзунок на рік нової події
  render();
  focusEvent(ev.id);
  $("eventForm").reset();
  setMsg("Подію «" + title + "» додано на карту.", "ok");
});
 
$("resetBtn").addEventListener("click", function () {
  if (!customEvents.length) return setMsg("Доданих подій немає.", "");
  customEvents.forEach(function (ev) {
    if (markers[ev.id]) { map.removeLayer(markers[ev.id]); delete markers[ev.id]; }
  });
  customEvents = [];
  events = baseEvents.slice();
  saveCustom();
  render();
  setMsg("Додані події видалено.", "ok");
});
 
/* ---------- 4.7 Запуск ---------- */
range.addEventListener("input", render);
mode.addEventListener("change", render);
events.forEach(createMarker);
render();
})();
