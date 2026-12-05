/* ==========================================================
   editor.js — вікно редагування події (для викладача).
   Працює з будь-якою подією: вбудованою, власною або новою.
   Для вбудованих зберігаються лише відмінності від оригіналу,
   тож зміни можна скасувати кнопкою «Скинути до оригіналу».
   ========================================================== */
(function () {
  "use strict";
  var App = window.App, $ = App.$, esc = App.esc;

  /* ---------- Вибір точки на карті ---------- */
  App._pick = null;
  App.on("mapclick", function (ll) {
    if (!App._pick) return;
    var cb = App._pick; App._pick = null;
    document.body.classList.remove("picking");
    $("pickBar").hidden = true;
    cb(ll);
  });
  function startPick(cb) {
    App._pick = cb;
    document.body.classList.add("picking");
    $("pickBar").hidden = false;
  }
  $("pickCancel").addEventListener("click", function () {
    var cb = App._pick; App._pick = null;
    document.body.classList.remove("picking"); $("pickBar").hidden = true;
    if (cb) cb(null);
  });

  function field(label, inner, cls) { return '<label class="field ' + (cls || "") + '">' + label + inner + "</label>"; }
  function num(v) { return v == null || v === "" ? "" : String(v); }

  /* id — id існуючої події; null — нова подія. prefill — початкові значення для нової. */
  App.openEditor = function (id, prefill) {
    if (!App.teacher) return;
    var ev = id ? App.byIdAll[id] : null;
    var base = ev && !ev.custom ? App.baseEvent(id) : null;
    var isNew = !ev;
    var v = ev || Object.assign({ y: "", y2: 0, d: "", lat: "", lng: "", placeName: "", cat: "e", key: false, topic: null, title: "", desc: "", test: "", note: "" }, prefill || {});
    var autoTopic = !ev ? "auto" : (v.topic === App.topicForYear(v.y) ? "auto" : String(v.topic));
    var cats = Object.keys(CATEGORIES).map(function (k) { return '<option value="' + k + '"' + (v.cat === k ? " selected" : "") + ">" + esc(CATEGORIES[k].name) + "</option>"; }).join("");
    var topics = '<option value="auto"' + (autoTopic === "auto" ? " selected" : "") + ">Автоматично — за роком</option>" +
      TOPICS.map(function (t) { return '<option value="' + t.id + '"' + (autoTopic === String(t.id) ? " selected" : "") + ">" + esc(t.title) + "</option>"; }).join("");

    var html = "<h2>" + (isNew ? "Нова подія" : "Редагування події") + "</h2>" +
      (ev && ev.edited ? '<p class="badge-line"><span class="badge warn">Змінено вами</span> Оригінал можна повернути кнопкою внизу.</p>' : "") +
      (ev && ev.hidden ? '<p class="badge-line"><span class="badge off">Прихована</span> Події не видно на карті й у тренажері.</p>' : "") +
      '<form id="edForm" class="modal-form" novalidate>' +
      field("Назва події", '<input type="text" id="edTitle" maxlength="200" value="' + esc(v.title) + '">') +
      '<div class="row3">' +
        field("Рік (початок)", '<input type="number" id="edYear" min="-1000000" max="2026" value="' + num(v.y) + '">') +
        field("Рік завершення", '<input type="number" id="edYear2" min="-1000000" max="2026" value="' + num(v.y2 || "") + '" placeholder="—">') +
        field("Дата для показу", '<input type="text" id="edD" maxlength="60" value="' + esc(v.d) + '" placeholder="автоматично">') +
      "</div>" +
      '<div class="row3">' +
        field("Широта", '<input type="number" id="edLat" step="any" value="' + num(v.lat) + '">') +
        field("Довгота", '<input type="number" id="edLng" step="any" value="' + num(v.lng) + '">') +
        '<div class="field"><span>&nbsp;</span><button type="button" class="btn ghost" id="edPick">Вибрати на карті</button></div>' +
      "</div>" +
      field("Назва місця", '<input type="text" id="edPlace" maxlength="120" value="' + esc(v.placeName) + '" placeholder="Наприклад, Берестечко">') +
      '<div class="row2">' + field("Категорія", '<select id="edCat">' + cats + "</select>") + field("Тема", '<select id="edTopic">' + topics + "</select>") + "</div>" +
      '<label class="check"><input type="checkbox" id="edKey"' + (v.key ? " checked" : "") + "><span>Дата, яку треба знати напам’ять</span></label>" +
      field("Опис (як у підручнику)", '<textarea id="edDesc" maxlength="4000">' + esc(v.desc) + "</textarea>") +
      field("Ваш додатковий текст для учнів", '<textarea id="edNote" maxlength="4000" placeholder="Пояснення, запитання до теми, на що звернути увагу…">' + esc(v.note) + "</textarea>") +
      field("Посилання на тест (необов’язково)", '<input type="url" id="edTest" value="' + esc(v.test) + '" placeholder="https://forms.gle/...">') +
      '<p class="msg err" id="edMsg" role="alert"></p>' +
      '<div class="modal-actions"><button type="submit" class="btn">Зберегти</button><button type="button" class="btn ghost" data-close>Скасувати</button></div>' +
      '<div class="modal-extra">' +
        (ev && ev.edited ? '<button type="button" class="link" id="edReset">Скинути до оригіналу</button>' : "") +
        (ev && !ev.custom ? '<button type="button" class="link" id="edHide">' + (ev.hidden ? "Показати подію" : "Приховати подію") + "</button>" : "") +
        (ev && ev.custom ? '<button type="button" class="link danger" id="edDelete">Видалити подію</button>' : "") +
      "</div></form>";

    var m = App.modal(html, { wide: true });
    var root = m.el, q = function (s) { return root.querySelector(s); };
    root.querySelector("[data-close]").addEventListener("click", m.close);

    // якщо рік змінили, а дату для показу не чіпали — оновлюємо її самі
    var dTouched = false;
    q("#edD").addEventListener("input", function () { dTouched = true; });
    function syncD() {
      if (dTouched) return;
      var y = parseInt(q("#edYear").value, 10), y2 = parseInt(q("#edYear2").value, 10);
      if (isNaN(y)) return;
      q("#edD").value = !isNaN(y2) && y2 > y ? App.yearLabel(y) + " – " + App.yearLabel(y2) : App.yearLabel(y);
    }
    q("#edYear").addEventListener("input", syncD);
    q("#edYear2").addEventListener("input", syncD);

    q("#edPick").addEventListener("click", function () {
      var back = root.parentNode; back.hidden = true;
      var cab = $("cabinet"), cabWas = cab && !cab.hidden; if (cabWas) cab.hidden = true;
      startPick(function (ll) {
        back.hidden = false; if (cabWas) cab.hidden = false;
        if (ll) { q("#edLat").value = ll.lat.toFixed(4); q("#edLng").value = ll.lng.toFixed(4); }
      });
    });

    function msg(t) { q("#edMsg").textContent = t; }
    function done(text) { m.close(); App.saveContent(); App.toast(text, "ok"); }

    q("#edForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var f = {
        title: q("#edTitle").value.trim(), desc: q("#edDesc").value.trim(), note: q("#edNote").value.trim(),
        test: q("#edTest").value.trim(), placeName: q("#edPlace").value.trim(),
        y: parseInt(q("#edYear").value, 10), y2: parseInt(q("#edYear2").value, 10),
        lat: parseFloat(q("#edLat").value), lng: parseFloat(q("#edLng").value),
        cat: q("#edCat").value, key: q("#edKey").checked, d: q("#edD").value.trim()
      };
      if (!f.title || !f.desc) return msg("Заповніть назву та опис події.");
      if (isNaN(f.y) || f.y < -1000000 || f.y > App.YEAR_MAX) return msg("Вкажіть рік (до " + App.YEAR_MAX + ").");
      if (isNaN(f.y2) || f.y2 <= f.y) f.y2 = 0;
      if (isNaN(f.lat) || f.lat < -90 || f.lat > 90) return msg("Широта має бути від −90 до 90.");
      if (isNaN(f.lng) || f.lng < -180 || f.lng > 180) return msg("Довгота має бути від −180 до 180.");
      if (f.test && !App.safeUrl(f.test)) return msg("Посилання на тест має починатися з http:// або https://");
      if (!f.d) f.d = f.y2 ? App.yearLabel(f.y) + " – " + App.yearLabel(f.y2) : App.yearLabel(f.y);
      if (!f.placeName) f.placeName = "Позначено викладачем";
      var sel = q("#edTopic").value;
      var finalTopic = sel === "auto" ? App.topicForYear(f.y) : Number(sel);

      if (isNew) {
        var item = { id: "c" + Date.now(), year: f.y, year2: f.y2, lat: f.lat, lng: f.lng, title: f.title, desc: f.desc, note: f.note, test: f.test,
          cat: f.cat, key: f.key, d: f.d, placeName: f.placeName };
        if (sel !== "auto") item.topic = finalTopic;
        App.customRaw.push(item);
        m.close(); App.saveContent(); App.toast("Подію додано на карту", "ok");
        App.selectTopic(-1); App.focusEvent(item.id);
        return;
      }
      if (ev.custom) {
        var c = App.customRaw.filter(function (x) { return x.id === ev.id; })[0];
        Object.assign(c, { year: f.y, year2: f.y2, lat: f.lat, lng: f.lng, title: f.title, desc: f.desc, note: f.note, test: f.test, cat: f.cat, key: f.key, d: f.d, placeName: f.placeName });
        if (sel === "auto") delete c.topic; else c.topic = finalTopic;
        return done("Зміни збережено");
      }
      // вбудована подія — зберігаємо лише відмінності
      var diff = {}, b = base;
      [["title"], ["desc"], ["d"], ["y"], ["y2"], ["lat"], ["lng"], ["placeName"], ["cat"], ["key"], ["test"]].forEach(function (p) {
        var k = p[0]; if (f[k] !== b[k]) diff[k] = f[k];
      });
      if ((f.note || "") !== "") diff.note = f.note;
      var topicChanged = f.y !== b.y ? finalTopic !== App.topicForYear(f.y) : finalTopic !== b.topic;
      if (topicChanged) diff.topic = finalTopic;
      if (Object.keys(diff).length) App.overrides[ev.id] = diff; else delete App.overrides[ev.id];
      done(Object.keys(diff).length ? "Зміни збережено" : "Змін немає — подія як в оригіналі");
    });

    var reset = q("#edReset");
    if (reset) reset.addEventListener("click", function () {
      if (!confirm("Повернути подію до оригінального вигляду? Ваші зміни буде втрачено.")) return;
      delete App.overrides[ev.id]; done("Подію повернуто до оригіналу");
    });
    var hide = q("#edHide");
    if (hide) hide.addEventListener("click", function () {
      if (ev.hidden) delete App.hidden[ev.id]; else App.hidden[ev.id] = true;
      done(ev.hidden ? "Подію знову видно" : "Подію приховано");
    });
    var del = q("#edDelete");
    if (del) del.addEventListener("click", function () {
      if (!confirm("Видалити подію «" + ev.title + "»?")) return;
      App.customRaw = App.customRaw.filter(function (x) { return x.id !== ev.id; });
      done("Подію видалено");
    });
  };
})();
