/* ==========================================================
   timeline.js — нижня стрічка часу: періоди, повзунок року,
   точки подій і підписи головних дат.
   Коли обрано тему, стрічка «наближається» до її років.
   ========================================================== */
(function () {
  "use strict";
  var App = window.App, $ = App.$, esc = App.esc;

  var range = $("yearRange"), lanes = $("trackLanes"), axis = $("trackAxis");
  var FULL = [App.YEAR_MIN, App.YEAR_MAX];
  App.domain = FULL.slice();

  /* Межі стрічки для теми */
  function domainFor(topicId) {
    if (topicId === -1) return FULL.slice();
    var t = App.topicById(topicId);
    if (t.id === 0) return [-4000, 800];
    return [t.from, Math.min(t.to + 1, App.YEAR_MAX)];
  }
  App.clampYear = function (y) { return Math.max(App.domain[0], Math.min(App.domain[1], Math.floor(y))); };
  App.yearForTopic = function (topicId) {
    if (topicId === -1) return App.state.year;
    var t = App.topicById(topicId);
    return t.id === 0 ? 800 : Math.min(t.to, App.YEAR_MAX);
  };

  function pct(y) {
    var d = App.domain;
    return Math.max(0, Math.min(100, ((y - d[0]) / (d[1] - d[0])) * 100));
  }

  /* ---------- Чипи періодів ---------- */
  function renderChips() {
    var box = $("topicChips"), s = App.state;
    var html = '<button type="button" class="chip' + (s.topic === -1 ? " on" : "") + '" data-topic="-1">Усе</button>';
    TOPICS.forEach(function (t) {
      html += '<button type="button" class="chip' + (s.topic === t.id ? " on" : "") + '" data-topic="' + t.id + '" title="' + esc(t.title) + '">' + esc(t.short) + "</button>";
    });
    box.innerHTML = html;
  }
  $("topicChips").addEventListener("click", function (e) {
    var b = e.target.closest("[data-topic]");
    if (b) App.selectTopic(Number(b.getAttribute("data-topic")));
  });

  /* Вибір теми з будь-якого місця застосунку */
  App.selectTopic = function (id) {
    App.domain = domainFor(id);
    App.set({ topic: id, year: id === -1 ? App.clampYear(App.state.year) : App.yearForTopic(id) });
  };

  /* ---------- Шкала ---------- */
  function niceStep(span, maxTicks) {
    var steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000];
    for (var i = 0; i < steps.length; i++) if (span / steps[i] <= maxTicks) return steps[i];
    return 1000;
  }
  function renderAxis() {
    var maxTicks = Math.max(4, Math.min(12, Math.floor((axis.clientWidth || 800) / 64)));
    var d = App.domain, step = niceStep(d[1] - d[0], maxTicks), html = "";
    for (var y = Math.ceil(d[0] / step) * step; y <= d[1]; y += step) {
      html += '<span style="left:' + pct(y) + '%">' + esc(App.yearLabel(y)) + "</span>";
    }
    axis.innerHTML = html;
  }

  /* ---------- Точки й підписи ---------- */
  function renderTrack() {
    var list = App.filtered({ ignoreTime: true }).filter(function (ev) {
      return ev.y >= App.domain[0] - 1 && ev.y <= App.domain[1] + 1 || App.state.topic === 0;
    });
    var width = lanes.clientWidth || 800;
    var labelAll = list.length <= 60;
    var laneEnd = [-1e9, -1e9, -1e9];
    var dots = "", labels = "";

    list.forEach(function (ev) {
      var x = pct(ev.y);
      dots += '<span class="tl-dot dot-' + ev.cat + (ev.key ? " key" : "") + '" data-id="' + ev.id + '" data-y="' + ev.y + '" style="left:' + x + '%"></span>';
      if (!(ev.key || labelAll)) return;
      var px = (x / 100) * width, w = Math.min(220, ev.title.length * 6.4 + 22);
      for (var l = 0; l < laneEnd.length; l++) {
        if (px > laneEnd[l] + 8 && px + w < width + 40) {
          laneEnd[l] = px + w;
          labels += '<button type="button" class="tl-label" data-id="' + ev.id + '" data-y="' + ev.y + '" style="left:' + x + "%;top:" + (l * 19) + 'px">' +
            '<i class="dot-' + ev.cat + '"></i>' + esc(ev.title) + "</button>";
          break;
        }
      }
    });
    lanes.innerHTML = '<div class="tl-dots">' + dots + "</div>" + labels;
    $("tlMeta").textContent = list.length + " " + plural(list.length) + (App.state.topic === -1 ? " від 860 р. до сьогодні" : " у темі");
    updateDims();
  }
  function plural(n) {
    var a = n % 10, b = n % 100;
    if (a === 1 && b !== 11) return "подія";
    if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return "події";
    return "подій";
  }

  /* Затемнюємо події «з майбутнього» в режимі «до обраного року» */
  function updateDims() {
    var y = App.state.year, mode = App.state.mode;
    lanes.querySelectorAll("[data-y]").forEach(function (el) {
      var ey = Number(el.getAttribute("data-y"));
      var dim = mode === "upto" ? ey >= y + 1 : mode === "near" ? Math.abs(ey - y) > 50 : false;
      el.classList.toggle("future", dim);
    });
  }

  lanes.addEventListener("click", function (e) {
    var b = e.target.closest(".tl-label");
    if (b) App.focusEvent(b.getAttribute("data-id"));
  });

  /* ---------- Повзунок ---------- */
  var pending = false;
  range.addEventListener("input", function () {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () {
      pending = false;
      App.set({ year: Number(range.value) });
    });
  });
  // клавіші ← → на сфокусованому повзунку працюють «з коробки»; PageUp/PageDown — на 10 років
  range.addEventListener("keydown", function (e) {
    if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      App.set({ year: App.clampYear(App.state.year + (e.key === "PageUp" ? 10 : -10)) });
    }
  });

  function syncSlider() {
    range.min = App.domain[0];
    range.max = App.domain[1];
    if (Number(range.value) !== App.state.year) range.value = App.state.year;
    $("yearOut").textContent = App.yearLabel(App.state.year);
  }

  App.on("borders", function (b) {
    var note = App.state.year < 800 ? "кордони держав для давнини не показані" : "кордони ~" + b.snap + " р.";
    $("bordersNote").textContent = note;
  });

  /* ---------- Реакція на зміни стану ---------- */
  App.on("change", function (patch) {
    syncSlider();
    var onlyYear = Object.keys(patch).length === 1 && "year" in patch;
    if (onlyYear) { updateDims(); return; }
    renderChips(); renderAxis(); renderTrack();
  });
  window.addEventListener("resize", function () { renderAxis(); renderTrack(); });

  App.initTimeline = function () { syncSlider(); renderChips(); renderAxis(); renderTrack(); };
})();
