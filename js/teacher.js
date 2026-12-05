/* ==========================================================
   teacher.js — вкладка «Додати»: власні події викладача.
   Зберігаються в браузері (localStorage); можна передати
   колезі через файл .json («Зберегти у файл» / «Завантажити»).
   ========================================================== */
(function () {
  "use strict";
  var App = window.App, $ = App.$, esc = App.esc;
  var msg = $("formMsg");
  function setMsg(text, type) { msg.textContent = text; msg.className = "msg " + (type || ""); }

  // категорії у формі
  $("fCat").innerHTML = Object.keys(CATEGORIES).map(function (k) {
    return '<option value="' + k + '"' + (k === "e" ? " selected" : "") + ">" + esc(CATEGORIES[k].name) + "</option>";
  }).join("");

  // клік по карті підставляє координати
  var pin = null;
  App.on("mapclick", function (ll) {
    if (App.currentTab !== "teacher" || App._pick || !App.teacher) return;
    $("fLat").value = ll.lat.toFixed(4);
    $("fLng").value = ll.lng.toFixed(4);
    if (pin) App.map.removeLayer(pin);
    pin = L.circleMarker(ll, { radius: 7, color: "#fff", weight: 2, fillColor: CATEGORIES[$("fCat").value].color, fillOpacity: 1 }).addTo(App.map);
    setMsg("Координати взято з карти.", "ok");
  });
  App.on("tab", function (name) { if (name !== "teacher" && pin) { App.map.removeLayer(pin); pin = null; } });

  function persist() { App.saveContent(); }
  App.on("content", renderCustom);

  $("eventForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var title = $("fTitle").value.trim(), desc = $("fDesc").value.trim(), test = $("fTest").value.trim();
    var year = parseInt($("fYear").value, 10), lat = parseFloat($("fLat").value), lng = parseFloat($("fLng").value);

    if (!title || !desc) return setMsg("Заповніть назву та опис події.", "err");
    if (isNaN(year) || year < -5000 || year > App.YEAR_MAX) return setMsg("Рік має бути від −5000 до " + App.YEAR_MAX + ".", "err");
    if (isNaN(lat) || lat < -90 || lat > 90) return setMsg("Широта має бути від −90 до 90.", "err");
    if (isNaN(lng) || lng < -180 || lng > 180) return setMsg("Довгота має бути від −180 до 180.", "err");
    if (test && !App.safeUrl(test)) return setMsg("Посилання на тест має починатися з http:// або https://", "err");

    var item = { id: "c" + Date.now(), year: year, lat: lat, lng: lng, title: title, desc: desc, test: test, cat: $("fCat").value };
    App.customRaw.push(item);
    persist();
    $("eventForm").reset();
    $("fCat").value = "e";
    if (pin) { App.map.removeLayer(pin); pin = null; }
    setMsg("Подію «" + title + "» додано на карту.", "ok");
    App.selectTopic(-1);
    App.focusEvent(item.id);
  });

  function renderCustom() {
    var ul = $("customList");
    if (!App.customRaw.length) { ul.innerHTML = '<li class="empty">Тут з’являться події, які ви додасте.</li>'; return; }
    ul.innerHTML = App.customRaw.slice().sort(function (a, b) { return a.year - b.year; }).map(function (c) {
      return '<li><button type="button" class="link" data-show="' + c.id + '">' + esc(App.yearLabel(c.year)) + " — " + esc(c.title) + "</button>" +
        '<button type="button" class="link" data-edit="' + c.id + '">Змінити</button><button type="button" class="del" data-del="' + c.id + '" aria-label="Видалити «' + esc(c.title) + '»">Видалити</button></li>';
    }).join("");
  }
  $("customList").addEventListener("click", function (e) {
    var show = e.target.getAttribute("data-show"), del = e.target.getAttribute("data-del"), edit = e.target.getAttribute("data-edit");
    if (edit) App.openEditor(edit);
    if (show) { App.selectTopic(-1); App.focusEvent(show); }
    if (del) {
      App.customRaw = App.customRaw.filter(function (c) { return c.id !== del; });
      persist();
      setMsg("Подію видалено.", "ok");
    }
  });

  /* ---------- Обмін: тепер через «Пакет для учнів» (auth.js) ---------- */
  $("exportBtn").addEventListener("click", function () { App.exportPack(); });
  $("importFile").addEventListener("change", function () {
    var file = this.files[0], input = this;
    if (!file) return;
    var r = new FileReader();
    r.onload = function () {
      try { setMsg(App.applyPack(JSON.parse(r.result), "merge"), "ok"); }
      catch (err) { setMsg("Не вдалося прочитати файл. Потрібен файл .json, збережений цією картою.", "err"); }
      input.value = "";
    };
    r.readAsText(file);
  });

  App.on("tab", function (name) { if (name === "teacher") renderCustom(); });
  renderCustom();
})();
