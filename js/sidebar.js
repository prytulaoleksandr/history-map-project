/* ==========================================================
   sidebar.js — вкладки, фільтри, список подій, пошук,
   категорії над картою, мобільне меню.
   ========================================================== */
(function () {
  "use strict";
  var App = window.App, $ = App.$, esc = App.esc;

  /* ---------- Вкладки ---------- */
  var TABS = ["events", "plan", "quiz", "teacher"];
  App.selectTab = function (name) {
    TABS.forEach(function (n) {
      $("tab-" + n).setAttribute("aria-selected", String(n === name));
      $("panel-" + n).classList.toggle("active", n === name);
    });
    App.currentTab = name;
    App.emit("tab", name);
  };
  App.currentTab = "events";
  TABS.forEach(function (n) { $("tab-" + n).addEventListener("click", function () { App.selectTab(n); }); });

  /* ---------- Списки тем у всіх селектах ---------- */
  App.fillTopicSelect = function (sel, withAll) {
    var html = withAll ? '<option value="-1">Усі теми</option>' : "";
    TOPICS.forEach(function (t) { html += '<option value="' + t.id + '">' + esc(t.title) + "</option>"; });
    sel.innerHTML = html;
  };
  App.fillTopicSelect($("topicSelect"), true);
  $("topicSelect").addEventListener("change", function () { App.selectTopic(Number(this.value)); });

  /* ---------- Фільтри ---------- */
  $("mode").addEventListener("change", function () { App.set({ mode: this.value }); });
  $("keyOnly").addEventListener("change", function () { App.set({ keyOnly: this.checked }); });

  var searchTimer;
  $("search").addEventListener("input", function () {
    var v = this.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      App.set({ query: v });
      if (v.trim()) App.selectTab("events");
    }, 160);
  });

  /* ---------- Категорії над картою ---------- */
  function renderChips() {
    var all = App.filtered({ ignoreTime: true }), counts = { b: 0, p: 0, e: 0, t: 0, c: 0 };
    // рахуємо так, ніби категорія ввімкнена, щоб було видно, скільки подій сховано
    var saved = App.state.cats;
    App.state.cats = { b: true, p: true, e: true, t: true, c: true };
    App.filtered().forEach(function (ev) { counts[ev.cat]++; });
    App.state.cats = saved;
    var html = "";
    Object.keys(CATEGORIES).forEach(function (k) {
      var on = App.state.cats[k];
      html += '<button type="button" class="cat-chip' + (on ? " on" : "") + '" data-cat="' + k + '" aria-pressed="' + on + '">' +
        '<span class="mk-mini mk-' + k + '">' + App.glyph(k) + "</span>" + esc(CATEGORIES[k].name) +
        "<b>" + counts[k] + "</b></button>";
    });
    $("catChips").innerHTML = html;
    return all;
  }
  $("catChips").addEventListener("click", function (e) {
    var b = e.target.closest("[data-cat]");
    if (!b) return;
    var cats = Object.assign({}, App.state.cats), k = b.getAttribute("data-cat");
    cats[k] = !cats[k];
    App.set({ cats: cats });
  });

  /* ---------- Список подій ---------- */
  function renderList(list) {
    var ul = $("eventList"), s = App.state;
    renderCount(list);
    if (!list.length) {
      ul.innerHTML = '<li class="empty">' + (s.query.trim()
        ? "Нічого не знайдено. Спробуйте інше слово або рік."
        : "Немає подій для обраних фільтрів. Увімкніть категорії над картою або зніміть позначку «Лише дати…».") + "</li>";
      return;
    }
    var html = "", lastTopic = null;
    list.forEach(function (ev) {
      if (s.topic === -1 && ev.topic !== lastTopic) {
        lastTopic = ev.topic;
        html += '<li class="group">' + esc(App.topicById(ev.topic).title) + "</li>";
      }
      html += '<li><button type="button" class="event-item' + (ev.id === App.activeId ? " active" : "") + (s.query.trim() || App.inTime(ev) ? "" : " future") + '" data-id="' + ev.id + '">' +
        '<span class="ev-date">' + esc(ev.d) + "</span>" +
        '<span class="ev-title"><i class="dot dot-' + ev.cat + '"></i>' + esc(ev.title) +
        (ev.key ? '<em class="must" title="Знати напам’ять">!</em>' : "") + "</span></button></li>";
    });
    ul.innerHTML = html;
  }
  $("eventList").addEventListener("click", function (e) {
    var b = e.target.closest("[data-id]");
    if (!b) return;
    App.focusEvent(b.getAttribute("data-id"));
    if (window.innerWidth <= 900) $("sidebar").classList.remove("open");
  });

  App.on("active", function (id) {
    var ul = $("eventList");
    ul.querySelectorAll(".event-item.active").forEach(function (el) { el.classList.remove("active"); });
    var el = ul.querySelector('[data-id="' + id + '"]');
    if (el) { el.classList.add("active"); el.scrollIntoView({ block: "nearest" }); }
  });

  function renderCount(list) {
    var s = App.state;
    if (s.query.trim()) { $("eventCount").textContent = "Знайдено: " + list.length; return; }
    var onMap = list.filter(App.inTime).length;
    $("eventCount").textContent = "На карті " + onMap + " з " + list.length + ". Бліді події ще попереду — клікніть, і повзунок перейде до їхнього року.";
  }

  /* Під час руху повзунка лише «запалюємо» події, а не перебудовуємо список */
  function updateDims(list) {
    var q = App.state.query.trim();
    $("eventList").querySelectorAll(".event-item").forEach(function (el) {
      var ev = App.byId[el.getAttribute("data-id")];
      el.classList.toggle("future", !q && !App.inTime(ev));
    });
    renderCount(list);
  }

  /* ---------- Синхронізація з фільтрами ---------- */
  App.renderSidebar = function (patch) {
    $("topicSelect").value = String(App.state.topic);
    $("mode").value = App.state.mode;
    $("keyOnly").checked = App.state.keyOnly;
    var list = renderChips();
    if (patch && Object.keys(patch).length === 1 && "year" in patch) return updateDims(list);
    renderList(list);
  };

  /* ---------- Мобільне меню ---------- */
  $("toggleSidebar").addEventListener("click", function () {
    var sb = $("sidebar"), open = !sb.classList.contains("open");
    sb.classList.toggle("open", open);
    this.setAttribute("aria-label", open ? "Сховати список подій" : "Відкрити список подій");
  });
})();
