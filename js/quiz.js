/* ==========================================================
   quiz.js — «Тренажер дат»: серія з 10 питань у форматі НМТ
   («Коли відбулася подія?» / «Що сталося в цей рік?»).
   Події в одній серії не повторюються; наприкінці — результат.
   ========================================================== */
(function () {
  "use strict";
  var App = window.App, $ = App.$, esc = App.esc;
  var LEN = 10;                       // питань у серії
  var score = { ok: 0, total: 0 }, current = null, used = {}, answers = [];

  App.fillTopicSelect($("quizTopic"), true);

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function pool(topicId) {
    return App.events.filter(function (ev) { return topicId === -1 || ev.topic === topicId; });
  }
  /* три «сусідні» неправильні варіанти — так, як на тесті: близькі за часом */
  function distractors(ev, key, candidates) {
    var seen = {}; seen[ev[key]] = true;
    return candidates
      .filter(function (o) { return o.id !== ev.id; })
      .sort(function (a, b) { return Math.abs(a.y - ev.y) - Math.abs(b.y - ev.y) || Math.random() - 0.5; })
      .filter(function (o) { if (seen[o[key]]) return false; seen[o[key]] = true; return true; })
      .slice(0, 3);
  }

  function setScore() {
    $("quizScore").textContent = "Питання " + Math.min(score.total + (current && !current.answered ? 1 : 0), LEN) +
      " з " + LEN + " · правильних: " + score.ok;
  }

  function restart() { score = { ok: 0, total: 0 }; used = {}; answers = []; current = null; next(); }

  function finish() {
    current = null;
    if (answers.length && App.trackQuiz) {
      App.trackQuiz({ topic: Number($("quizTopic").value), ok: score.ok, total: score.total, answers: answers });
      answers = [];
    }
    var pct = score.total ? Math.round(score.ok / score.total * 100) : 0;
    $("quizScore").textContent = "Серію завершено";
    $("quizBox").innerHTML =
      '<p class="quiz-q">Результат: <b>' + score.ok + " з " + score.total + "</b> (" + pct + "%)</p>" +
      '<div class="quiz-actions"><button type="button" class="btn" data-act="restart">Нова серія</button></div>';
  }

  function next() {
    if (score.total >= LEN) return finish();
    var tid = Number($("quizTopic").value), list = pool(tid);
    if (list.length < 2) { $("quizBox").innerHTML = '<p class="empty">У цій темі замало подій для тренування.</p>'; return; }
    var fresh = function (a) { return a.filter(function (e) { return !used[e.id]; }); };
    var listF = fresh(list), keysF = fresh(list.filter(function (e) { return e.key; }));
    if (!listF.length) return finish();               // у темі менше подій, ніж питань у серії
    var src = keysF.length && Math.random() < 0.7 ? keysF : listF;
    var ev = src[Math.floor(Math.random() * src.length)];
    used[ev.id] = true;
    var type = Math.random() < 0.5 ? "date" : "title";
    var key = type === "date" ? "d" : "title";
    var others = distractors(ev, key, list);
    if (others.length < 3) others = others.concat(distractors(ev, key, App.events)).slice(0, 3);
    var opts = shuffle([ev].concat(others));
    current = { ev: ev, type: type, answered: false };
    setScore();

    var q = type === "date"
      ? "Коли відбулася подія: <b>" + esc(ev.title) + "</b>?"
      : "Яка подія відповідає даті <b>" + esc(ev.d) + "</b>?";
    var letters = ["А", "Б", "В", "Г"];
    $("quizBox").innerHTML =
      '<p class="quiz-q">' + q + "</p>" +
      '<div class="quiz-opts">' + opts.map(function (o, i) {
        return '<button type="button" class="quiz-opt" data-id="' + o.id + '"><span>' + letters[i] + "</span>" + esc(type === "date" ? o.d : o.title) + "</button>";
      }).join("") + "</div>" +
      '<div class="quiz-after" id="quizAfter" hidden></div>';
  }

  $("quizBox").addEventListener("click", function (e) {
    var b = e.target.closest(".quiz-opt");
    if (b && current && !current.answered) {
      current.answered = true;
      var ok = b.getAttribute("data-id") === current.ev.id;
      score.total++; if (ok) score.ok++;
      answers.push({ id: current.ev.id, title: current.ev.title, d: current.ev.d, topic: current.ev.topic, type: current.type, ok: ok });
      setScore();
      this.querySelectorAll(".quiz-opt").forEach(function (o) {
        var right = o.getAttribute("data-id") === current.ev.id;
        o.classList.add(right ? "right" : o === b ? "wrong" : "muted");
        o.disabled = true;
      });
      var ev = current.ev, after = $("quizAfter");
      var last = score.total >= LEN;
      after.hidden = false;
      after.innerHTML = '<p><b>' + (ok ? "Правильно." : "Неправильно.") + "</b> " + esc(ev.d) + " — " + esc(ev.title) + ". " + esc(ev.desc) + "</p>" +
        '<div class="quiz-actions"><button type="button" class="btn ghost" data-act="show">Показати на карті</button>' +
        '<button type="button" class="btn" data-act="next">' + (last ? "Показати результат" : "Наступне питання") + "</button></div>";
      after.querySelector('[data-act="next"]').focus();
      return;
    }
    var act = e.target.closest("[data-act]");
    if (!act) return;
    var name = act.getAttribute("data-act");
    if (name === "next") next();
    if (name === "restart") restart();
    if (name === "show" && current) App.focusEvent(current.ev.id);
  });

  $("quizTopic").addEventListener("change", restart);

  App.on("quiz:topic", function (tid) {
    $("quizTopic").value = String(tid);
    App.selectTab("quiz");
    App.$("sidebar").classList.add("open");
    restart();
  });
  App.on("tab", function (name) {
    if (name !== "quiz" || current || score.total) return;
    if (App.state.topic !== -1) $("quizTopic").value = String(App.state.topic);
    next();
  });
})();
