/* ==========================================================
   lesson.js — «План уроку» і «Режим уроку».
   Викладач позначає події теми, а потім гортає їх по черзі:
   карта летить до місця, повзунок і кордони змінюються самі.
   ========================================================== */
(function () {
  "use strict";
  var App = window.App, $ = App.$, esc = App.esc;

  var plans = App.load(App.STORE.plans, {}); // { topicId: [id, id, ...] }

  function planFor(topicId) {
    if (!plans[topicId] && App.cloudOn()) plans[topicId] = [];   // з сервером уроки лише ті, що викладач склав сам
    if (!plans[topicId]) {
      // за замовчуванням — обов’язкові дати теми
      plans[topicId] = App.events.filter(function (ev) { return ev.topic === topicId && ev.key; })
        .map(function (ev) { return ev.id; });
    }
    return plans[topicId];
  }
  function persist() { App.save(App.STORE.plans, plans); App.emit("plans:changed"); }
  // пакет від викладача міг замінити плани
  App.on("plans:reload", function () { plans = App.load(App.STORE.plans, {}); renderPlan(); });

  App.isInPlan = function (ev) { return planFor(ev.topic).indexOf(ev.id) !== -1; };
  App.togglePlan = function (ev) {
    if (!App.canPlan()) return;
    var p = planFor(ev.topic), i = p.indexOf(ev.id);
    if (i === -1) p.push(ev.id); else p.splice(i, 1);
    persist();
    if (Number($("planTopic").value) === ev.topic) renderPlan();
  };

  /* ---------- Вкладка «План уроку» ---------- */
  App.fillTopicSelect($("planTopic"), false);
  $("planTopic").value = "5";

  function renderPlan() {
    var tid = Number($("planTopic").value), p = planFor(tid);
    var items = App.events.filter(function (ev) { return ev.topic === tid; });
    $("planList").innerHTML = items.map(function (ev) {
      return '<li><label class="plan-item"><input type="checkbox" data-id="' + ev.id + '"' + (p.indexOf(ev.id) !== -1 ? " checked" : "") + ">" +
        '<span class="ev-date">' + esc(ev.d) + '</span><span class="ev-title"><i class="dot dot-' + ev.cat + '"></i>' + esc(ev.title) + "</span></label></li>";
    }).join("");
    $("planStart").textContent = "Почати урок (" + p.length + ")";
  }
  $("planTopic").addEventListener("change", renderPlan);
  $("planList").addEventListener("change", function (e) {
    var id = e.target.getAttribute("data-id");
    if (id) App.togglePlan(App.byId[id]);
  });
  function setAll(pred) {
    var tid = Number($("planTopic").value);
    plans[tid] = App.events.filter(function (ev) { return ev.topic === tid && pred(ev); }).map(function (ev) { return ev.id; });
    persist(); renderPlan();
  }
  $("planKey").addEventListener("click", function () { setAll(function (ev) { return ev.key; }); });
  $("planAll").addEventListener("click", function () { setAll(function () { return true; }); });
  $("planNone").addEventListener("click", function () { setAll(function () { return false; }); });
  $("planStart").addEventListener("click", function () { App.startLesson(Number($("planTopic").value)); });

  /* ---------- Режим уроку ---------- */
  App.startLesson = function (topicId) {
    // учень бачить лише плани, які опублікував викладач (без «обов’язкових за замовчуванням»)
    var src = App.canPlan() ? planFor(topicId) : (plans[topicId] || []);
    var ids = src.slice().filter(function (id) { return App.byId[id]; })
      .sort(function (a, b) { return App.byId[a].y - App.byId[b].y; });
    if (!ids.length && !App.canPlan()) { App.toast("Викладач ще не склав урок із цієї теми.", "err"); return; }
    if (!ids.length) {
      App.selectTab("plan");
      $("planTopic").value = String(topicId);
      renderPlan();
      $("planStart").textContent = "Позначте хоча б одну подію";
      return;
    }
    App.selectTopic(topicId);
    App.state.lesson = { ids: ids, i: 0, maxI: 0, topic: topicId };
    document.body.classList.add("in-lesson");
    $("lessonCard").hidden = false;
    $("lessonStart").textContent = "Завершити урок";
    $("sidebar").classList.remove("open");
    App.emit("change", { lesson: true });
    showStep();
  };

  App.endLesson = function () {
    if (!App.state.lesson) return;
    var L0 = App.state.lesson;
    if (App.trackLesson) App.trackLesson({ topic: L0.topic, viewed: Math.min(L0.maxI + 1, L0.ids.length), total: L0.ids.length });
    App.state.lesson = null;
    document.body.classList.remove("in-lesson");
    $("lessonCard").hidden = true;
    $("lessonStart").textContent = "Почати урок";
    App.map.closePopup();
    App.emit("change", { lesson: false });
  };

  function showStep() {
    var L = App.state.lesson, ev = App.byId[L.ids[L.i]];
    $("lessonStep").textContent = "Подія " + (L.i + 1) + " з " + L.ids.length;
    $("lessonDate").textContent = ev.d;
    $("lessonTitle").textContent = ev.title;
    $("lessonText").textContent = ev.desc + " Місце: " + ev.placeName + ".";
    var note = $("lessonNote");
    note.hidden = !ev.note;
    note.textContent = ev.note || "";
    L.maxI = Math.max(L.maxI || 0, L.i);
    $("lessonPrev").disabled = L.i === 0;
    $("lessonNext").textContent = L.i === L.ids.length - 1 ? "Завершити" : "Далі →";
    App.activeId = ev.id;
    App.set({ year: App.clampYear(ev.y) });
    App.focusEvent(ev.id, { keepYear: true, noPopup: true, zoom: 6, liftBy: window.innerWidth > 900 ? 110 : 150 });
  }
  function step(d) {
    var L = App.state.lesson;
    if (!L) return;
    if (L.i + d >= L.ids.length) return App.endLesson();
    L.i = Math.max(0, L.i + d);
    showStep();
  }
  $("lessonPrev").addEventListener("click", function () { step(-1); });
  $("lessonNext").addEventListener("click", function () { step(1); });
  $("lessonClose").addEventListener("click", App.endLesson);

  $("lessonStart").addEventListener("click", function () {
    if (App.state.lesson) return App.endLesson();
    if (!App.canPlan()) {            // учень: вибирає серед уроків свого викладача
      if (App.cloud.user) App.openClassroom(); else App.openAuth(false);
      return;
    }
    var t = App.state.topic !== -1 ? App.state.topic : Number($("planTopic").value);
    App.startLesson(t);
  });

  document.addEventListener("keydown", function (e) {
    if (!App.state.lesson) return;
    var tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
    if (e.key === "Escape") App.endLesson();
  });

  App.on("tab", function (name) {
    if (name !== "plan") return;
    if (App.state.topic !== -1) $("planTopic").value = String(App.state.topic);
    renderPlan();
  });
  App.renderPlan = renderPlan;
})();
