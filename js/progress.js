/* ==========================================================
   progress.js — облік результатів учнів і статистика.
   Дані зберігаються в браузері. Учень може «надіслати» їх
   викладачу файлом, а викладач — об’єднати файли в кабінеті.
   ========================================================== */
(function () {
  "use strict";
  var App = window.App;

  var store = App.load(App.STORE.progress, { students: {} });
  if (!store.students) store.students = {};
  App.progress = store;

  // у режимі з сервером єдине джерело правди — база, тому локально нічого не пишемо
  var remote = false;
  function persist() { if (!remote) App.save(App.STORE.progress, store); }
  App.progressRemote = function (students) { remote = true; store.students = students || {}; };
  function norm(s) { return String(s || "").trim().replace(/\s+/g, " "); }
  App.studentKey = function (name, group) { return (norm(name) + "|" + norm(group)).toLowerCase(); };

  function ensure(user) {
    var k = App.studentKey(user.name, user.group), st = store.students[k];
    if (!st) st = store.students[k] = { key: k, name: norm(user.name), group: norm(user.group), quizzes: [], lessons: [], viewed: {}, firstSeen: Date.now(), lastSeen: Date.now() };
    return st;
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  /* ---------- Запис подій ---------- */
  function me() { return App.user && App.user.role === "student" && App.user.name ? App.user : null; }

  App.trackQuiz = function (rec) {      // rec: {topic, ok, total, answers:[{id,title,d,topic,type,ok}]}
    var u = me(); if (!u) return;
    var st = ensure(u);
    st.quizzes.push({ id: "q" + uid(), t: Date.now(), topic: rec.topic, ok: rec.ok, total: rec.total, answers: rec.answers });
    st.lastSeen = Date.now(); persist();
    App.emit("tracked", { kind: "quiz", rec: rec });
  };
  App.trackLesson = function (rec) {    // rec: {topic, viewed, total}
    var u = me(); if (!u) return;
    var st = ensure(u);
    st.lessons.push({ id: "l" + uid(), t: Date.now(), topic: rec.topic, viewed: rec.viewed, total: rec.total, done: rec.viewed >= rec.total });
    st.lastSeen = Date.now(); persist();
    App.emit("tracked", { kind: "lesson", rec: { topic: rec.topic, viewed: rec.viewed, total: rec.total, done: rec.viewed >= rec.total } });
  };
  var lastViewed = null;
  App.on("active", function (id) {
    var u = me(); if (!u || !id || id === lastViewed) return;
    lastViewed = id;
    var st = ensure(u);
    st.viewed[id] = (st.viewed[id] || 0) + 1;
    st.lastSeen = Date.now();
    persist();
    App.emit("tracked", { kind: "viewed", viewed: st.viewed });
  });

  /* ---------- Підрахунки ---------- */
  App.studentList = function (group) {
    return Object.keys(store.students).map(function (k) { return store.students[k]; })
      .filter(function (s) { return !group || s.group === group; });
  };
  App.groups = function () {
    var g = {};
    Object.keys(store.students).forEach(function (k) { if (store.students[k].group) g[store.students[k].group] = true; });
    return Object.keys(g).sort();
  };
  function pct(ok, total) { return total ? Math.round(ok / total * 100) : null; }
  App.pct = pct;

  App.statsFor = function (st) {
    var ok = 0, total = 0, byTopic = {}, wrong = {}, last = 0;
    st.quizzes.forEach(function (q) {
      last = Math.max(last, q.t);
      (q.answers || []).forEach(function (a) {
        total++; if (a.ok) ok++;
        var bt = byTopic[a.topic] = byTopic[a.topic] || { ok: 0, total: 0 };
        bt.total++; if (a.ok) bt.ok++;
        if (!a.ok) { var w = wrong[a.id] = wrong[a.id] || { id: a.id, title: a.title, d: a.d, n: 0 }; w.n++; }
      });
    });
    st.lessons.forEach(function (l) { last = Math.max(last, l.t); });
    last = Math.max(last, st.lastSeen || 0);
    // динаміка: останні 3 серії проти попередніх
    var qs = st.quizzes.slice().sort(function (a, b) { return a.t - b.t; }), trend = null;
    if (qs.length >= 4) {
      var recent = qs.slice(-3), older = qs.slice(0, -3);
      var avg = function (arr) { var o = 0, t = 0; arr.forEach(function (q) { o += q.ok; t += q.total; }); return t ? o / t * 100 : 0; };
      trend = Math.round(avg(recent) - avg(older));
    }
    var weakTopics = Object.keys(byTopic).map(function (t) { return { topic: Number(t), ok: byTopic[t].ok, total: byTopic[t].total, pct: pct(byTopic[t].ok, byTopic[t].total) }; })
      .filter(function (x) { return x.total >= 3; }).sort(function (a, b) { return a.pct - b.pct; });
    return {
      series: st.quizzes.length, answers: total, ok: ok, pct: pct(ok, total), last: last, trend: trend,
      byTopic: byTopic, weakTopics: weakTopics,
      weakEvents: Object.keys(wrong).map(function (k) { return wrong[k]; }).sort(function (a, b) { return b.n - a.n; }),
      lessons: st.lessons.length, lessonsDone: st.lessons.filter(function (l) { return l.done; }).length,
      viewed: Object.keys(st.viewed || {}).length
    };
  };

  /* Найскладніші події для всіх обраних учнів */
  App.hardEvents = function (students) {
    var m = {};
    students.forEach(function (st) {
      st.quizzes.forEach(function (q) {
        (q.answers || []).forEach(function (a) {
          var e = m[a.id] = m[a.id] || { id: a.id, title: a.title, d: a.d, topic: a.topic, ok: 0, total: 0 };
          e.total++; if (a.ok) e.ok++;
        });
      });
    });
    return Object.keys(m).map(function (k) { return m[k]; }).filter(function (e) { return e.total >= 2; })
      .sort(function (a, b) { return (a.ok / a.total) - (b.ok / b.total) || b.total - a.total; });
  };

  /* Активність за останні N днів (кількість відповідей) */
  App.activity = function (students, days) {
    var out = [], day = 86400000, start = new Date(); start.setHours(0, 0, 0, 0);
    for (var i = days - 1; i >= 0; i--) out.push({ t: start.getTime() - i * day, n: 0 });
    students.forEach(function (st) {
      st.quizzes.forEach(function (q) {
        var idx = Math.floor((q.t - out[0].t) / day);
        if (idx >= 0 && idx < days) out[idx].n += (q.answers || []).length || q.total;
      });
    });
    return out;
  };

  /* ---------- Обмін результатами ---------- */
  function download(name, text, type) {
    var blob = new Blob([text], { type: type || "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  App.download = download;

  App.exportResults = function (keys) {
    var out = { type: "ua-history-results", v: 1, exported: Date.now(), students: [] };
    (keys || Object.keys(store.students)).forEach(function (k) { if (store.students[k]) out.students.push(store.students[k]); });
    return out;
  };
  App.mergeResults = function (data) {
    if (!data || data.type !== "ua-history-results" || !Array.isArray(data.students)) throw new Error("bad");
    var addedSeries = 0, newStudents = 0;
    data.students.forEach(function (s) {
      if (!s || typeof s.name !== "string") return;
      var k = App.studentKey(s.name, s.group), st = store.students[k];
      if (!st) { st = store.students[k] = { key: k, name: norm(s.name).slice(0, 80), group: norm(s.group).slice(0, 40), quizzes: [], lessons: [], viewed: {}, firstSeen: s.firstSeen || Date.now(), lastSeen: 0 }; newStudents++; }
      var have = {}; st.quizzes.concat(st.lessons).forEach(function (r) { have[r.id] = true; });
      (Array.isArray(s.quizzes) ? s.quizzes : []).forEach(function (q) {
        if (!q || have[q.id] || !isFinite(q.ok) || !isFinite(q.total)) return;
        st.quizzes.push({ id: String(q.id), t: Number(q.t) || 0, topic: Number(q.topic), ok: Number(q.ok), total: Number(q.total),
          answers: (Array.isArray(q.answers) ? q.answers : []).slice(0, 50).map(function (a) { return { id: String(a.id), title: String(a.title || "").slice(0, 200), d: String(a.d || "").slice(0, 60), topic: Number(a.topic), type: a.type === "title" ? "title" : "date", ok: !!a.ok }; }) });
        addedSeries++;
      });
      (Array.isArray(s.lessons) ? s.lessons : []).forEach(function (l) {
        if (!l || have[l.id]) return;
        st.lessons.push({ id: String(l.id), t: Number(l.t) || 0, topic: Number(l.topic), viewed: Number(l.viewed) || 0, total: Number(l.total) || 0, done: !!l.done });
      });
      var v = s.viewed && typeof s.viewed === "object" ? s.viewed : {};
      Object.keys(v).forEach(function (id) { st.viewed[id] = Math.max(st.viewed[id] || 0, Number(v[id]) || 0); });
      st.lastSeen = Math.max(st.lastSeen || 0, Number(s.lastSeen) || 0);
    });
    persist();
    return { series: addedSeries, students: newStudents };
  };
  App.deleteStudent = function (key) { delete store.students[key]; persist(); };
  App.clearResults = function () { store.students = {}; persist(); };

  App.csvResults = function (students) {
    var q = function (v) { return '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"'; };
    var head = ["Учень", "Група", "Серій тренажера", "Відповідей", "Правильних", "Результат, %", "Уроків пройдено", "Подій переглянуто", "Остання активність", "Найслабша тема"];
    var rows = students.map(function (st) {
      var s = App.statsFor(st), weak = s.weakTopics[0];
      return [st.name, st.group, s.series, s.answers, s.ok, s.pct == null ? "" : s.pct, s.lessonsDone, s.viewed,
        s.last ? new Date(s.last).toLocaleString("uk-UA") : "", weak ? App.topicById(weak.topic).short + " (" + weak.pct + "%)" : ""].map(q).join(";");
    });
    return "\ufeff" + [head.map(q).join(";")].concat(rows).join("\r\n");
  };
})();
