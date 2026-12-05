/* ==========================================================
   cabinet.js — «Кабінет викладача»: статистика й прогрес учнів,
   найскладніші події, редагування матеріалів, обмін файлами.
   Той самий розрахунок показує учневі його «Мій прогрес».
   ========================================================== */
(function () {
  "use strict";
  var App = window.App, $ = App.$, esc = App.esc;
  var root = $("cabinet");
  var S = { tab: "overview", group: "", student: null, sort: { by: "name", dir: 1 }, ct: { topic: -1, q: "", changed: false } };

  /* ---------- Допоміжне ---------- */
  function heat(p) { return p == null ? "none" : p >= 80 ? "good" : p >= 60 ? "mid" : "bad"; }
  function fmtDate(t) { return t ? new Date(t).toLocaleDateString("uk-UA", { day: "numeric", month: "short" }) : "—"; }
  function ago(t) {
    if (!t) return "—";
    var d = Math.floor((Date.now() - t) / 86400000);
    if (d <= 0) return "сьогодні"; if (d === 1) return "вчора";
    if (d < 5) return d + " дні тому"; if (d < 31) return d + " днів тому";
    return fmtDate(t);
  }
  function plural(n, a, b, c) { var m = n % 10, h = n % 100; return n + " " + (m === 1 && h !== 11 ? a : (m >= 2 && m <= 4 && (h < 12 || h > 14)) ? b : c); }
  function bar(p, label) {
    return '<div class="bar"><div class="bar-fill ' + heat(p) + '" style="width:' + (p || 0) + '%"></div></div><span class="bar-val">' + (label != null ? label : (p == null ? "—" : p + "%")) + "</span>";
  }
  function kpi(val, label, cls) { return '<div class="kpi ' + (cls || "") + '"><b>' + val + "</b><span>" + esc(label) + "</span></div>"; }
  function trendHtml(t) { return t == null ? "" : '<span class="trend ' + (t > 0 ? "up" : t < 0 ? "down" : "") + '">' + (t > 0 ? "▲ +" + t : t < 0 ? "▼ " + t : "= 0") + " п.п.</span>"; }
  function students() { return App.studentList(S.group); }

  /* ---------- Деталі учня (використовується й для «Мій прогрес») ---------- */
  function studentDetail(st, self) {
    var s = App.statsFor(st);
    var topicsHtml = Object.keys(s.byTopic).map(Number).sort(function (a, b) { return a - b; }).map(function (t) {
      var x = s.byTopic[t], p = App.pct(x.ok, x.total);
      return '<div class="trow"><span class="tname" title="' + esc(App.topicById(t).title) + '">' + esc(App.topicById(t).short) + "</span>" + bar(p, p + "% · " + x.ok + "/" + x.total) + "</div>";
    }).join("") || '<p class="hint">Ще немає відповідей у тренажері.</p>';
    var weak = s.weakEvents.slice(0, 8).map(function (w) {
      return "<li><span class=\"ev-date\">" + esc(w.d) + "</span><span>" + esc(w.title) + '</span><em class="cnt">×' + w.n + "</em></li>";
    }).join("") || '<li class="empty">Помилок поки немає.</li>';
    var recent = st.quizzes.slice().sort(function (a, b) { return b.t - a.t; }).slice(0, 8).map(function (q) {
      var p = App.pct(q.ok, q.total), t = App.topicById(q.topic);
      return "<li><span>" + fmtDate(q.t) + "</span><span>" + esc(t ? t.short : "Усі теми") + '</span><b class="pill ' + heat(p) + '">' + q.ok + "/" + q.total + "</b></li>";
    }).join("") || '<li class="empty">Серій ще не було.</li>';
    var lessons = st.lessons.slice().sort(function (a, b) { return b.t - a.t; }).slice(0, 5).map(function (l) {
      var t = App.topicById(l.topic);
      return "<li><span>" + fmtDate(l.t) + "</span><span>" + esc(t ? t.short : "") + '</span><b class="pill ' + (l.done ? "good" : "mid") + '">' + l.viewed + "/" + l.total + "</b></li>";
    }).join("") || '<li class="empty">Уроків ще не було.</li>';
    var weakTopic = s.weakTopics[0];

    return '<div class="sd-head"><div><h3>' + esc(st.name) + "</h3><p class=\"hint\">" + (st.group ? esc(st.group) + " · " : "") + "остання активність: " + ago(s.last) + "</p></div>" +
      (self ? "" : '<div class="sd-actions"><button class="btn ghost" data-act="exportOne" data-key="' + esc(st.key) + '">Файл</button><button class="btn ghost danger" data-act="delStudent" data-key="' + esc(st.key) + '">Видалити</button></div>') + "</div>" +
      '<div class="kpis">' + kpi(s.pct == null ? "—" : s.pct + "%", "точність " , heat(s.pct)) + kpi(s.series, "серій") + kpi(s.answers, "відповідей") + kpi(s.lessonsDone + "/" + s.lessons, "уроків завершено") + "</div>" +
      (s.trend != null ? '<p class="hint">Динаміка: ' + trendHtml(s.trend) + " (останні 3 серії проти попередніх)</p>" : "") +
      (weakTopic && weakTopic.pct < 70 ? '<p class="alert-line">Найслабша тема: <b>' + esc(App.topicById(weakTopic.topic).title) + "</b> — " + weakTopic.pct + "%.</p>" : "") +
      '<div class="cols"><div><h4>Результат за темами</h4>' + topicsHtml + "</div>" +
      '<div><h4>Найчастіші помилки</h4><ul class="mini weak">' + weak + "</ul></div></div>" +
      '<div class="cols"><div><h4>Останні серії тренажера</h4><ul class="mini">' + recent + "</ul></div>" +
      "<div><h4>Уроки</h4><ul class=\"mini\">" + lessons + '</ul><p class="hint">Переглянуто подій на карті: ' + s.viewed + "</p></div></div>";
  }

  App.openMyProgress = function () {
    var st = App.progress.students[App.studentKey(App.user.name, App.user.group)];
    var body;
    if (!st || !(st.quizzes.length || st.lessons.length)) {
      body = "<h2>Мій прогрес</h2><p class=\"hint\">Тут з’явиться ваша статистика, щойно ви пройдете серію в тренажері або урок.</p><div class=\"modal-actions\"><button class=\"btn\" data-close>Зрозуміло</button></div>";
    } else {
      var weak = App.statsFor(st).weakTopics[0];
      body = '<div class="detail">' + studentDetail(st, true) + "</div>" +
        '<div class="modal-actions"><button class="btn" data-x="send">Надіслати викладачу</button>' +
        (weak ? '<button class="btn ghost" data-x="train" data-t="' + weak.topic + '">Тренувати слабку тему</button>' : "") + '<button class="btn ghost" data-close>Закрити</button></div>';
    }
    var m = App.modal(body, { wide: true });
    m.el.addEventListener("click", function (e) {
      var b = e.target.closest("[data-x],[data-close]"); if (!b) return;
      if (b.hasAttribute("data-close")) return m.close();
      if (b.getAttribute("data-x") === "send") App.sendMyResults();
      if (b.getAttribute("data-x") === "train") { m.close(); App.emit("quiz:topic", Number(b.getAttribute("data-t"))); }
    });
  };

  /* ---------- Вкладки кабінету ---------- */
  function activityChart(list) {
    var days = App.activity(list, 14), max = Math.max.apply(null, days.map(function (d) { return d.n; }).concat([1]));
    var W = 560, H = 110, bw = W / days.length;
    return '<svg viewBox="0 0 ' + W + " " + (H + 22) + '" class="chart" role="img" aria-label="Активність за 14 днів">' + days.map(function (d, i) {
      var h = Math.round(d.n / max * H);
      return '<rect x="' + (i * bw + 4) + '" y="' + (H - h) + '" width="' + (bw - 8) + '" height="' + Math.max(h, 2) + '" rx="3" class="' + (d.n ? "on" : "off") + '"><title>' + fmtDate(d.t) + ": " + d.n + " відповідей</title></rect>" +
        (i % 2 === 0 ? '<text x="' + (i * bw + bw / 2) + '" y="' + (H + 16) + '" text-anchor="middle">' + new Date(d.t).getDate() + "</text>" : "");
    }).join("") + "</svg>";
  }

  function emptyState() {
    if ((App.cloud && App.cloud.enabled)) return cloudEmpty();
    return '<div class="cab-empty"><h3>Результатів ще немає</h3>' +
      "<p>Статистика з’явиться, коли учні пройдуть тренажер чи уроки. Оскільки програма працює без сервера, результати потрапляють до вас так:</p>" +
      "<ol><li>Учень входить під своїм ім’ям і групою та проходить тренажер.</li><li>У меню профілю натискає «Надіслати результати викладачу» — зберігається файл.</li><li>Ви завантажуєте файли учнів на вкладці «Обмін» — їхній прогрес зʼявляється тут.</li></ol>" +
      '<button class="btn" data-act="goExchange">Перейти до обміну</button></div>';
  }

  function tabOverview() {
    var list = students();
    if (!list.length) return emptyState();
    var all = list.map(function (st) { return { st: st, s: App.statsFor(st) }; });
    var ok = 0, tot = 0, series = 0;
    all.forEach(function (x) { ok += x.s.ok; tot += x.s.answers; series += x.s.series; });
    var avg = App.pct(ok, tot);
    var attention = all.filter(function (x) { return (x.s.pct != null && x.s.pct < 60) || (x.s.last && Date.now() - x.s.last > 7 * 86400000); })
      .sort(function (a, b) { return (a.s.pct == null ? 101 : a.s.pct) - (b.s.pct == null ? 101 : b.s.pct); }).slice(0, 6);
    var hard = App.hardEvents(list).slice(0, 6);
    var byTopic = {};
    list.forEach(function (st) { var s = App.statsFor(st); Object.keys(s.byTopic).forEach(function (t) { var b = byTopic[t] = byTopic[t] || { ok: 0, total: 0 }; b.ok += s.byTopic[t].ok; b.total += s.byTopic[t].total; }); });
    var topicRows = Object.keys(byTopic).map(Number).sort(function (a, b) { return a - b; }).map(function (t) {
      var p = App.pct(byTopic[t].ok, byTopic[t].total);
      return '<div class="trow"><span class="tname" title="' + esc(App.topicById(t).title) + '">' + esc(App.topicById(t).short) + "</span>" + bar(p, p + "% · " + byTopic[t].total) + "</div>";
    }).join("");

    return '<div class="kpis big">' + kpi(list.length, "учнів") + kpi(series, "серій тренажера") + kpi(tot, "відповідей") + kpi(avg == null ? "—" : avg + "%", "середня точність", heat(avg)) + "</div>" +
      '<div class="cols"><section class="card"><h4>Активність за 14 днів</h4>' + activityChart(list) + "</section>" +
      '<section class="card"><h4>Потребують уваги</h4>' + (attention.length ? '<ul class="mini attn">' + attention.map(function (x) {
        var why = x.s.pct != null && x.s.pct < 60 ? "точність " + x.s.pct + "%" : "не заходив(ла) " + ago(x.s.last).replace(" тому", "");
        return '<li><button class="link" data-act="openStudent" data-key="' + esc(x.st.key) + '">' + esc(x.st.name) + "</button><span class=\"muted\">" + esc(why) + "</span></li>";
      }).join("") + "</ul>" : '<p class="hint">Усе гаразд: ніхто не просідає і не пропав.</p>') + "</section></div>" +
      '<div class="cols"><section class="card"><h4>Результат класу за темами</h4>' + (topicRows || '<p class="hint">Немає даних.</p>') + "</section>" +
      '<section class="card"><h4>Найскладніші події</h4>' + (hard.length ? '<ul class="mini weak">' + hard.map(function (h) {
        var p = App.pct(h.ok, h.total);
        return "<li><span class=\"ev-date\">" + esc(h.d) + "</span><span>" + esc(h.title) + '</span><b class="pill ' + heat(p) + '">' + p + "%</b></li>";
      }).join("") + '</ul><button class="link" data-act="goTopics">Усі складні події →</button>' : '<p class="hint">Потрібно більше відповідей (хоча б дві на подію).</p>') + "</section></div>";
  }

  function tabStudents() {
    var list = students();
    if (S.student && App.progress.students[S.student]) {
      return '<button class="link back" data-act="backStudents">← До списку учнів</button><div class="detail card">' + studentDetail(App.progress.students[S.student]) + "</div>";
    }
    S.student = null;
    if (!list.length) return emptyState();
    var rows = list.map(function (st) { return { st: st, s: App.statsFor(st) }; });
    var by = S.sort.by, dir = S.sort.dir;
    rows.sort(function (a, b) {
      var va, vb;
      if (by === "name") { return a.st.name.localeCompare(b.st.name, "uk") * dir; }
      if (by === "group") { return (a.st.group || "").localeCompare(b.st.group || "", "uk") * dir || a.st.name.localeCompare(b.st.name, "uk"); }
      va = a.s[by]; vb = b.s[by]; va = va == null ? -1 : va; vb = vb == null ? -1 : vb;
      return (va - vb) * dir;
    });
    function th(key, label) { return '<th><button class="sort' + (by === key ? " on" : "") + '" data-act="sort" data-by="' + key + '">' + label + (by === key ? (dir > 0 ? " ↑" : " ↓") : "") + "</button></th>"; }
    return '<div class="table-wrap"><table class="tbl"><thead><tr>' + th("name", "Учень") + th("group", "Група") + th("series", "Серій") + th("pct", "Точність") + th("lessonsDone", "Уроків") + th("last", "Активність") + "<th>Слабка тема</th></tr></thead><tbody>" +
      rows.map(function (x) {
        var w = x.s.weakTopics[0];
        return '<tr data-act="openStudent" data-key="' + esc(x.st.key) + '" tabindex="0"><td><b>' + esc(x.st.name) + "</b></td><td>" + esc(x.st.group || "—") + "</td><td>" + x.s.series + '</td><td><span class="pill ' + heat(x.s.pct) + '">' + (x.s.pct == null ? "—" : x.s.pct + "%") + "</span> " + trendHtml(x.s.trend) + "</td><td>" + x.s.lessonsDone + "</td><td>" + ago(x.s.last) + "</td><td>" + (w && w.pct < 70 ? esc(App.topicById(w.topic).short) + " · " + w.pct + "%" : '<span class="muted">—</span>') + "</td></tr>";
      }).join("") + "</tbody></table></div>" +
      '<div class="cab-actions"><button class="btn ghost" data-act="csv">Таблиця для журналу (CSV)</button></div>';
  }

  function tabTopics() {
    var list = students();
    if (!list.length) return emptyState();
    var hard = App.hardEvents(list).slice(0, 30);
    return '<section class="card"><h4>Події, у яких учні помиляються найчастіше</h4><p class="hint">Враховано події, на які відповіли щонайменше двічі. Їх варто розібрати на уроці.</p>' +
      (hard.length ? '<table class="tbl compact"><thead><tr><th>Дата</th><th>Подія</th><th>Тема</th><th>Правильно</th><th></th></tr></thead><tbody>' + hard.map(function (h) {
        var p = App.pct(h.ok, h.total), t = App.topicById(h.topic);
        return "<tr><td>" + esc(h.d) + "</td><td>" + esc(h.title) + "</td><td>" + esc(t ? t.short : "") + '</td><td><span class="pill ' + heat(p) + '">' + p + "%</span> <span class=\"muted\">" + h.ok + "/" + h.total + "</span></td><td>" + (App.byId[h.id] ? '<button class="link" data-act="showEv" data-id="' + esc(h.id) + '">на карті</button>' : "") + "</td></tr>";
      }).join("") + "</tbody></table>" : '<p class="hint">Поки замало відповідей.</p>') + "</section>";
  }

  /* --- Редагування матеріалів --- */
  function contentRows() {
    var q = S.ct.q.trim().toLowerCase();
    var list = App.allEvents.filter(function (ev) {
      if (S.ct.topic !== -1 && ev.topic !== S.ct.topic) return false;
      if (S.ct.changed && !(ev.edited || ev.custom || ev.hidden)) return false;
      if (q && (ev.title + " " + ev.d + " " + ev.desc).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    if (!list.length) return '<tr><td colspan="4" class="empty">Нічого не знайдено.</td></tr>';
    return list.map(function (ev) {
      var badges = (ev.custom ? '<span class="badge own">своя</span>' : "") + (ev.edited ? '<span class="badge warn">змінено</span>' : "") + (ev.hidden ? '<span class="badge off">прихована</span>' : "") + (ev.note ? '<span class="badge note">є текст</span>' : "");
      return '<tr class="' + (ev.hidden ? "dim" : "") + '"><td class="nw">' + esc(ev.d) + '</td><td><i class="dot dot-' + ev.cat + '"></i> ' + esc(ev.title) + " " + badges + '<div class="muted sm">' + esc(App.topicById(ev.topic).short) + '</div></td><td class="nw"><button class="btn small" data-act="edit" data-id="' + esc(ev.id) + '">Редагувати</button></td>' +
        '<td class="nw">' + (ev.hidden ? "" : '<button class="link" data-act="showEv" data-id="' + esc(ev.id) + '">на карті</button>') + "</td></tr>";
    }).join("");
  }
  function tabContent() {
    var topicOpts = '<option value="-1">Усі теми</option>' + TOPICS.map(function (t) { return '<option value="' + t.id + '"' + (S.ct.topic === t.id ? " selected" : "") + ">" + esc(t.title) + "</option>"; }).join("");
    return ((App.cloud && App.cloud.enabled) ? '<p class="hint">Змінюйте назву, дату, місце, опис, додавайте власний текст для учнів — навіть у вбудованих подіях. Оригінал завжди можна повернути. Зміни зберігаються для вибраного класу самі — учні бачать їх одразу. В інших класах усе лишається як було.</p>' : '<p class="hint">Змінюйте назву, дату, місце, опис, додавайте власний текст для учнів — навіть у вбудованих подіях. Оригінал завжди можна повернути. Щоб зміни побачили учні, збережіть «Пакет для учнів» на вкладці «Обмін».</p>') +
      '<div class="ct-bar"><input type="search" id="ctQ" placeholder="Пошук події…" value="' + esc(S.ct.q) + '"><select id="ctTopic">' + topicOpts + '</select>' +
      '<label class="check"><input type="checkbox" id="ctChanged"' + (S.ct.changed ? " checked" : "") + "><span>Лише змінені й свої</span></label>" +
      '<button class="btn" data-act="newEv">+ Нова подія</button></div>' +
      '<div class="table-wrap tall"><table class="tbl compact"><tbody id="ctBody">' + contentRows() + "</tbody></table></div>";
  }

  function tabExchange() {
    var meta = App.load(App.STORE.packMeta, {});
    return '<div class="cols"><section class="card"><h4>1. Результати учнів → до вас</h4><p class="hint">Учні зберігають файл результатів через меню профілю. Оберіть усі отримані файли — прогрес об’єднається, повтори не задвоюються.</p>' +
      '<label class="btn file">Завантажити файли результатів<input type="file" id="resFiles" accept="application/json,.json" multiple></label>' +
      '<p class="msg" id="exMsg" role="status"></p></section>' +
      '<section class="card"><h4>2. Матеріали → до учнів</h4><p class="hint">Пакет містить усі ваші зміни подій, власні події, приховані події та плани уроків' + (meta.name ? " (останній: «" + esc(meta.name) + "»)" : "") + ". Учні завантажують його через меню профілю.</p>" +
      '<button class="btn" data-act="pack">Створити пакет для учнів</button> <button class="btn ghost" data-act="loadPack">Завантажити чужий пакет</button></section></div>' +
      '<section class="card"><h4>Дані на цьому комп’ютері</h4><p class="hint">Учнів у базі: ' + Object.keys(App.progress.students).length + '. Якщо кількома учнями користуються з одного комп’ютера, їхні результати вже тут і окремо надсилати не треба.</p>' +
      '<div class="cab-actions"><button class="btn ghost" data-act="exportAll">Зберегти всі результати у файл</button><button class="btn ghost danger" data-act="clearAll">Видалити всі результати</button></div></section>';
  }

  var TABS_LOCAL = [["overview", "Огляд"], ["students", "Учні"], ["topics", "Складні теми"], ["content", "Матеріали"], ["exchange", "Обмін"]];
  var TABS_CLOUD = [["classes", "Класи"], ["overview", "Огляд"], ["students", "Учні"], ["topics", "Складні теми"], ["content", "Матеріали"]];
  function tabs() { return (App.cloud && App.cloud.enabled) ? TABS_CLOUD : TABS_LOCAL; }
  var ROSTER_TABS = { overview: 1, students: 1, topics: 1, classes: 1 };

  /* ---------- Класи (режим із сервером) ---------- */
  function copyText(text, done) {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { window.prompt("Скопіюйте вручну:", text); });
    else window.prompt("Скопіюйте вручну:", text);
  }
  function workspaceHasContent() { return App.customRaw.length || Object.keys(App.overrides).length || Object.keys(App.hidden).length; }
  function cloudEmpty() {
    var cls = App.cloud.active();
    if (!cls) return '<div class="cab-empty"><h3>Спершу створіть клас</h3><p>Клас — це група ваших учнів. Після створення ви отримаєте код, за яким учні приєднуються самі.</p><button class="btn" data-act="goClasses">Створити клас</button></div>';
    return '<div class="cab-empty"><h3>У класі «' + esc(cls.name) + '» ще немає учнів</h3><p>Дайте учням цей код — вони вводять його після реєстрації або відкривають посилання.</p>' +
      '<p><b class="code big">' + esc(cls.code) + '</b></p><div class="cab-actions" style="justify-content:center"><button class="btn" data-act="copyLink" data-code="' + esc(cls.code) + '">Копіювати посилання</button><button class="btn ghost" data-act="copyCode" data-code="' + esc(cls.code) + '">Копіювати код</button></div></div>';
  }
  function tabClasses() {
    var cl = App.cloud, list = cl.classes;
    var copyBox = workspaceHasContent()
      ? '<label class="check"><input type="checkbox" id="ncCopy"' + (list.length ? "" : " checked") + '><span>Взяти за основу мої поточні матеріали (зміни подій, власні події, плани уроків)</span></label>' : "";
    var create = '<section class="card"><h4>Новий клас</h4><form id="newClassForm" class="cl-form" novalidate>' +
      '<label class="field">Назва класу<input type="text" id="ncName" maxlength="80" placeholder="11-А · підготовка до НМТ"></label>' + copyBox +
      '<div><button class="btn" type="submit">Створити клас</button></div><p class="msg" id="ncMsg" role="status"></p></form></section>';
    var cards = list.map(function (c) {
      var active = c.id === cl.activeId, dirty = active && cl.isDirty(c.id), cs = cl.classStats[c.id];
      var statLine = cs && cs.total ? "точність " + Math.round(cs.ok / cs.total * 100) + "% · остання активність " + ago(cs.last) : (c.students ? "результатів ще немає" : "");
      return '<section class="card class-card' + (active ? " active" : "") + '"><div class="cc-head"><h4>' + esc(c.name) + "</h4>" + (active ? '<span class="badge own">відкрито</span>' : "") + (dirty ? '<span class="badge warn">зберігається…</span>' : "") + "</div>" +
        '<div class="cc-code"><div><small>Код для учнів</small><b class="code">' + esc(c.code) + '</b></div>' +
        '<button class="btn ghost" data-act="copyCode" data-code="' + esc(c.code) + '">Копіювати код</button><button class="btn ghost" data-act="copyLink" data-code="' + esc(c.code) + '">Копіювати посилання</button></div>' +
        '<p class="hint">' + plural(c.students, "учень", "учні", "учнів") + " · " + (c.pack_updated ? "матеріали збережено " + fmtDate(Date.parse(c.pack_updated)) : "матеріалів ще немає") + (statLine ? "<br>" + statLine : "") + "</p>" +
        '<div class="cab-actions">' + (active ? '<button class="btn ghost" data-act="goStudents">Учні класу</button>' : '<button class="btn" data-act="pickClass" data-id="' + c.id + '">Відкрити клас</button>') +
        '<button class="link danger" data-act="delClass" data-id="' + c.id + '">Видалити клас</button></div></section>';
    }).join("");
    var how = list.length ? "" : '<section class="card"><h4>Як це працює</h4><ol class="how"><li>Створіть клас — отримаєте короткий код.</li><li>Дайте код або посилання учням: вони реєструються й опиняються у вашому класі.</li><li>Додавайте події, пояснення, плани уроків і тести, — усе зберігається саме, і учні бачать лише базову карту та ваші матеріали.</li><li>На вкладках «Огляд» і «Учні» дивіться, хто в класі й як вони вчаться.</li></ol></section>';
    return how + (cards ? '<div class="cols cc-grid">' + cards + "</div>" : "") + create;
  }
  function confirmLeave() {   // перед зміною класу зберігаємо правки поточного
    return App.cloud.flush().then(function () { return true; });
  }
  function switchClass(id) {
    var cl = App.cloud;
    if (id === cl.activeId) return;
    confirmLeave().then(function (ok) {
      if (!ok) { render(); return; }
      return cl.setActive(id).then(function () { S.student = null; render(); });
    }).catch(function (e) { App.toast(cl.errText(e), "err"); render(); });
  }
  function toastErr(e) { App.toast(App.cloud.errText(e), "err"); }
  function render() {
    var cl = (App.cloud && App.cloud.enabled);
    var groups = cl ? [] : App.groups();
    var showGroup = !cl && S.tab !== "content" && S.tab !== "exchange" && groups.length > 0;
    var classBar = "";
    if (cl && App.cloud.classes.length) {
      var dirty = App.cloud.isDirty();
      classBar = '<div class="cab-classbar"><select id="cabClass" aria-label="Клас">' + App.cloud.classes.map(function (c) {
        return '<option value="' + c.id + '"' + (c.id === App.cloud.activeId ? " selected" : "") + ">" + esc(c.name) + "</option>";
      }).join("") + '</select><button type="button" class="btn' + (dirty ? "" : " ghost") + '" id="pubBtn" data-act="publish">' + (dirty ? "Зберігається…" : "Збережено ✓") + "</button></div>";
    }
    var body = S.tab === "classes" ? tabClasses() : S.tab === "overview" ? tabOverview() : S.tab === "students" ? tabStudents() : S.tab === "topics" ? tabTopics() : S.tab === "content" ? tabContent() : tabExchange();
    root.innerHTML = '<div class="cab-top"><h2>Кабінет викладача</h2><nav class="cab-tabs" role="tablist">' + tabs().map(function (t) {
      return '<button role="tab" class="cab-tab" aria-selected="' + (S.tab === t[0]) + '" data-tab="' + t[0] + '">' + t[1] + "</button>";
    }).join("") + "</nav>" + classBar +
      (showGroup ? '<select id="cabGroup" aria-label="Група"><option value="">Усі групи</option>' + groups.map(function (g) { return '<option value="' + esc(g) + '"' + (S.group === g ? " selected" : "") + ">" + esc(g) + "</option>"; }).join("") + "</select>" : "") +
      '<button class="btn ghost" data-act="close">Повернутися до карти</button></div><div class="cab-body">' + body + "</div>";
  }

  /* ---------- Події інтерфейсу ---------- */
  root.addEventListener("click", function (e) {
    var tab = e.target.closest("[data-tab]");
    if (tab) {
      S.tab = tab.getAttribute("data-tab"); S.student = null; render();
      if ((App.cloud && App.cloud.enabled) && ROSTER_TABS[S.tab]) App.cloud.loadRoster().catch(toastErr);
      return;
    }
    var b = e.target.closest("[data-act]"); if (!b) return;
    var a = b.getAttribute("data-act"), key = b.getAttribute("data-key"), id = b.getAttribute("data-id");
    if (a === "close") App.closeCabinet();
    if (a === "goClasses") { S.tab = "classes"; render(); }
    if (a === "goStudents") { S.tab = "students"; S.student = null; render(); }
    if (a === "publish") { b.disabled = true; App.publishNow().then(function () { render(); }); }
    if (a === "copyCode") copyText(b.getAttribute("data-code"), function () { App.toast("Код скопійовано", "ok"); });
    if (a === "copyLink") copyText(App.cloud.inviteLink(b.getAttribute("data-code")), function () { App.toast("Посилання скопійовано — надішліть його учням", "ok"); });
    if (a === "pickClass") switchClass(id);
    if (a === "delClass") {
      var c = App.cloud.classById(id);
      if (c && window.confirm("Видалити клас «" + c.name + "»? Усі учні, їхні результати й матеріали класу буде видалено без можливості відновлення.")) {
        App.cloud.deleteClass(id).then(function () { return App.cloud.setActive(App.cloud.activeId); }).then(function () { S.student = null; render(); App.toast("Клас видалено"); }).catch(toastErr);
      }
    }
    if (a === "goExchange") { S.tab = "exchange"; render(); }
    if (a === "goTopics") { S.tab = "topics"; render(); }
    if (a === "openStudent") { S.tab = "students"; S.student = key; render(); }
    if (a === "backStudents") { S.student = null; render(); }
    if (a === "sort") { var by = b.getAttribute("data-by"); S.sort = { by: by, dir: S.sort.by === by ? -S.sort.dir : (by === "name" || by === "group" ? 1 : -1) }; render(); }
    if (a === "csv") App.download("uspishnist-uchniv.csv", App.csvResults(students()), "text/csv;charset=utf-8");
    if (a === "exportOne") App.download("rezultaty-uchnia.json", JSON.stringify(App.exportResults([key]), null, 2));
    if (a === "exportAll") App.download("rezultaty-vsi.json", JSON.stringify(App.exportResults(), null, 2));
    if (a === "delStudent" && (App.cloud && App.cloud.enabled)) {
      var st0 = App.progress.students[key];
      if (st0 && window.confirm("Прибрати учня «" + st0.name + "» з класу? Він зможе приєднатися знову за кодом.")) {
        App.cloud.removeStudent(App.cloud.activeId, key).then(function () { S.student = null; return App.cloud.loadRoster(); }).then(function () { App.toast("Учня прибрано з класу"); }).catch(toastErr);
      }
      return;
    }
    if (a === "delStudent") {
      var st = App.progress.students[key];
      if (st && confirm("Видалити результати учня «" + st.name + "» з цього комп’ютера?")) { App.deleteStudent(key); S.student = null; render(); }
    }
    if (a === "clearAll" && confirm("Видалити результати ВСІХ учнів з цього комп’ютера? Дію не можна скасувати.")) { App.clearResults(); S.student = null; render(); }
    if (a === "pack") App.exportPack();
    if (a === "loadPack") App.pickPackFile();
    if (a === "showEv") { var ev = App.byId[id]; if (ev) { App.closeCabinet(); App.selectTopic(-1); App.focusEvent(id); } }
    if (a === "edit") App.openEditor(id);
    if (a === "newEv") App.openEditor(null);
  });
  root.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && e.target.matches("tr[data-act]")) e.target.click();
  });
  root.addEventListener("change", function (e) {
    if (e.target.id === "cabClass") switchClass(e.target.value);
    if (e.target.id === "cabGroup") { S.group = e.target.value; S.student = null; render(); }
    if (e.target.id === "ctTopic") { S.ct.topic = Number(e.target.value); $("ctBody").innerHTML = contentRows(); }
    if (e.target.id === "ctChanged") { S.ct.changed = e.target.checked; $("ctBody").innerHTML = contentRows(); }
    if (e.target.id === "resFiles") importResults(e.target);
  });
  root.addEventListener("submit", function (e) {
    if (e.target.id !== "newClassForm") return;
    e.preventDefault();
    var name = $("ncName").value.trim().replace(/\s+/g, " "), msg = $("ncMsg"), keep = !!($("ncCopy") && $("ncCopy").checked), cl = App.cloud;
    if (!name) { msg.textContent = "Введіть назву класу."; msg.className = "msg err"; return; }
    msg.textContent = "Створюю…"; msg.className = "msg";
    cl.createClass(name).then(function (c) {
      var go = keep ? Promise.resolve(true) : confirmLeave();
      return go.then(function (ok) {
        if (!ok) return;
        return cl.setActive(c.id, { keepWorkspace: keep }).then(function () {
          App.toast("Клас «" + c.name + "» створено. Код: " + c.code, "ok");
        });
      });
    }).then(function () { render(); }).catch(function (er) { msg.textContent = cl.errText(er); msg.className = "msg err"; });
  });
  var qTimer;
  root.addEventListener("input", function (e) {
    if (e.target.id !== "ctQ") return;
    var v = e.target.value; clearTimeout(qTimer);
    qTimer = setTimeout(function () { S.ct.q = v; $("ctBody").innerHTML = contentRows(); }, 150);
  });

  function importResults(input) {
    var files = Array.prototype.slice.call(input.files), msg = $("exMsg"), done = 0, series = 0, news = 0, bad = 0;
    if (!files.length) return;
    files.forEach(function (f) {
      var r = new FileReader();
      r.onload = function () {
        try { var res = App.mergeResults(JSON.parse(r.result)); series += res.series; news += res.students; } catch (err) { bad++; }
        if (++done === files.length) {
          input.value = "";
          if (S.tab === "exchange") {
            render(); var m2 = $("exMsg");
            m2.textContent = "Додано серій: " + series + ", нових учнів: " + news + (bad ? ". Не вдалося прочитати файлів: " + bad : "") + ".";
            m2.className = "msg " + (bad && !series && !news ? "err" : "ok");
          }
        }
      };
      r.readAsText(f);
    });
  }

  /* ---------- Відкриття / закриття ---------- */
  App.openCabinet = function (tab) {
    if (!App.teacher) return;
    var cl = (App.cloud && App.cloud.enabled);
    if (tab) S.tab = tab;
    else if (cl && S.tab === "exchange") S.tab = "overview";
    if (cl && !App.cloud.classes.length) S.tab = "classes";
    root.hidden = false; document.body.classList.add("in-cabinet");
    render();
    if (cl) App.cloud.loadRoster().catch(toastErr);
  };
  App.on("classstats", function () { if (!root.hidden && S.tab === "classes" && !($("ncName") && $("ncName").value)) render(); });
  App.on("roster", function () { if (!root.hidden && ROSTER_TABS[S.tab]) render(); });
  App.on("cloud:dirty", function () {
    var b = $("pubBtn"); if (!b || root.hidden) return;
    var dirty = App.cloud.isDirty();
    b.textContent = dirty ? "Зберігається…" : "Збережено ✓"; b.classList.toggle("ghost", !dirty); b.disabled = false;
  });
  App.closeCabinet = function () { root.hidden = true; document.body.classList.remove("in-cabinet"); };
  // після зміни матеріалів оновлюємо відкритий кабінет
  App.on("content", function () { if (!root.hidden && S.tab === "content") { var st = root.querySelector(".table-wrap"); var top = st ? st.scrollTop : 0; render(); var w = root.querySelector(".table-wrap"); if (w) w.scrollTop = top; } });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !root.hidden && !$("modalRoot").children.length) App.closeCabinet(); });
})();
