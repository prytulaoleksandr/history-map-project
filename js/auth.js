/* ==========================================================
   auth.js — «хто користується»: учень (ім’я + група) або викладач.
   Також пакети матеріалів: викладач зберігає свої зміни у файл,
   учні завантажують його — і бачать оновлені події.
   УВАГА: це програма без сервера, тому PIN лише захищає від
   випадкових змін на спільному комп’ютері, а не від зламу.
   ========================================================== */
(function () {
  "use strict";
  var App = window.App, $ = App.$, esc = App.esc;
  var TEACHER_FLAG = "uaHistoryMap.teacherOn";

  /* ---------- Модальні вікна ---------- */
  App.modal = function (html, opts) {
    opts = opts || {};
    var back = document.createElement("div");
    back.className = "modal-back";
    back.innerHTML = '<div class="modal' + (opts.wide ? " wide" : "") + '" role="dialog" aria-modal="true">' + html + "</div>";
    $("modalRoot").appendChild(back);
    var api = { el: back.firstChild, close: function () { back.remove(); document.removeEventListener("keydown", onKey); if (opts.onClose) opts.onClose(); } };
    function onKey(e) { if (e.key === "Escape" && !opts.locked) { e.stopPropagation(); api.close(); } }
    document.addEventListener("keydown", onKey);
    if (!opts.locked) back.addEventListener("mousedown", function (e) { if (e.target === back) api.close(); });
    var first = back.querySelector("input,select,textarea,button.btn");
    if (first) setTimeout(function () { first.focus(); }, 30);
    return api;
  };
  App.toast = function (text, type) {
    var t = document.createElement("div");
    t.className = "toast " + (type || "");
    t.textContent = text;
    $("modalRoot").appendChild(t);
    setTimeout(function () { t.classList.add("out"); }, 2600);
    setTimeout(function () { t.remove(); }, 3100);
  };

  /* ---------- Користувач ---------- */
  var saved = App.load(App.STORE.user, null);
  App.user = { role: "student", name: saved && saved.name || "", group: saved && saved.group || "", skipped: !!(saved && saved.skipped) };
  var pinHash = App.load(App.STORE.pin, null);
  App.teacher = false;
  try { App.teacher = sessionStorage.getItem(TEACHER_FLAG) === "1"; } catch (e) {}
  App.user.role = App.teacher ? "teacher" : "student";

  function saveUser() { App.save(App.STORE.user, { name: App.user.name, group: App.user.group, skipped: App.user.skipped }); }
  function hash(s) { var h = 5381; s = "ua-map:" + s; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); }

  function setTeacher(on) {
    App.teacher = on;
    App.user.role = on ? "teacher" : "student";
    try { sessionStorage.setItem(TEACHER_FLAG, on ? "1" : "0"); } catch (e) {}
    applyRole();
  }
  function applyRole() {
    $("tab-teacher").hidden = !App.teacher;
    $("tab-plan").hidden = !App.canPlan();
    if (!App.canPlan() && App.currentTab === "plan") App.selectTab("events");
    if (!App.teacher && App.currentTab === "teacher") App.selectTab("events");
    document.body.classList.toggle("is-teacher", App.teacher);
    var cl = App.cloud && App.cloud.enabled;
    var label = App.teacher ? (cl && App.user.name ? App.user.name : "Викладач") : (App.user.name || "Увійти");
    $("profileName").textContent = label;
    $("profileBtn").classList.toggle("teacher", App.teacher);
    App.map && App.map.closePopup();
    App.emit("role", App.teacher);
    App.emit("change", { role: true });
  }

  /* Режим із сервером: роль і ім’я беруться з облікового запису */
  App.setCloudUser = function (profile, className) {
    App.user = { role: profile.role, name: profile.name, group: className || "", skipped: false };
    App.teacher = profile.role === "teacher";
    applyRole();
  };
  App.clearCloudUser = function () {
    App.user = { role: "student", name: "", group: "", skipped: true };
    App.teacher = false;
    applyRole();
  };

  /* ---------- Вікно входу ---------- */
  function studentForm(first) {
    var groups = App.groups();
    var m = App.modal(
      "<h2>" + (first ? "Привіт! Хто ви?" : "Ваші дані") + "</h2>" +
      '<p class="hint">Ім’я та група потрібні, щоб викладач бачив ваш прогрес у тренажері й на уроках. Дані зберігаються в цьому браузері.</p>' +
      '<p class="hint" style="color:var(--gold)">Сервер не підключено, тому це тимчасовий режим «лише цей браузер»: PIN діє лише на цьому комп’ютері, а обмін іде файлами. Облікові записи викладачів, класи за кодом і статистика без файлів з’являться після підключення сервера (інструкція — SETUP.md).</p>' +
      '<form id="stForm" class="modal-form" novalidate>' +
      '<label class="field">Ім’я та прізвище<input type="text" id="stName" maxlength="80" value="' + esc(App.user.name) + '" placeholder="Олена Шевченко" autocomplete="name"></label>' +
      '<label class="field">Група або клас<input type="text" id="stGroup" maxlength="40" list="groupList" value="' + esc(App.user.group) + '" placeholder="11-А"></label>' +
      '<datalist id="groupList">' + groups.map(function (g) { return '<option value="' + esc(g) + '">'; }).join("") + "</datalist>" +
      '<p class="msg err" id="stMsg" role="alert"></p>' +
      '<div class="modal-actions"><button type="submit" class="btn">Зберегти</button>' +
      (first ? '<button type="button" class="btn ghost" id="stSkip">Без імені</button>' : '<button type="button" class="btn ghost" data-close>Скасувати</button>') + "</div>" +
      (first ? '<p class="modal-foot"><button type="button" class="link" id="stTeacher">Я викладач →</button></p>' : "") +
      "</form>", { locked: first });
    m.el.querySelector("form").addEventListener("submit", function (e) {
      e.preventDefault();
      var name = $("stName").value.trim().replace(/\s+/g, " ");
      if (name.length < 2) { $("stMsg").textContent = "Введіть ім’я (хоча б 2 літери)."; return; }
      App.user.name = name; App.user.group = $("stGroup").value.trim(); App.user.skipped = false;
      saveUser(); m.close(); applyRole();
      App.toast("Вітаємо, " + name + "!", "ok");
    });
    var skip = m.el.querySelector("#stSkip");
    if (skip) skip.addEventListener("click", function () { App.user.skipped = true; saveUser(); m.close(); applyRole(); });
    var t = m.el.querySelector("#stTeacher");
    if (t) t.addEventListener("click", function () { m.close(); teacherLogin(); });
    var c = m.el.querySelector("[data-close]");
    if (c) c.addEventListener("click", m.close);
  }

  function teacherLogin() {
    var has = !!pinHash;
    var m = App.modal(
      "<h2>Режим викладача</h2>" +
      '<p class="hint">' + (has ? "Введіть PIN, який ви створили раніше." : "Створіть PIN (4+ символи) — або залиште порожнім, щоб входити без нього.") +
      " PIN захищає лише від випадкових змін на цьому комп’ютері.</p>" +
      '<p class="hint" style="color:var(--gold)">Сервер не підключено, тому це тимчасовий режим «лише цей браузер»: PIN діє лише на цьому комп’ютері, а обмін іде файлами. Облікові записи викладачів, класи за кодом і статистика без файлів з’являться після підключення сервера (інструкція — SETUP.md).</p>' +
      '<form class="modal-form" novalidate><label class="field">PIN<input type="password" id="pinIn" autocomplete="off"></label>' +
      '<p class="msg err" id="pinMsg" role="alert"></p>' +
      '<div class="modal-actions"><button class="btn" type="submit">' + (has ? "Увійти" : "Далі") + '</button><button type="button" class="btn ghost" data-close>Скасувати</button></div></form>');
    m.el.querySelector("[data-close]").addEventListener("click", m.close);
    m.el.querySelector("form").addEventListener("submit", function (e) {
      e.preventDefault();
      var v = $("pinIn").value;
      if (has) {
        if (hash(v) !== pinHash) { $("pinMsg").textContent = "Невірний PIN."; return; }
      } else if (v) {
        if (v.length < 4) { $("pinMsg").textContent = "PIN має містити щонайменше 4 символи."; return; }
        pinHash = hash(v); App.save(App.STORE.pin, pinHash);
      }
      m.close(); setTeacher(true);
      App.toast("Режим викладача увімкнено", "ok");
    });
  }
  function changePin() {
    var m = App.modal("<h2>Змінити PIN</h2>" +
      '<form class="modal-form" novalidate><label class="field">Новий PIN (порожнє поле — без PIN)<input type="password" id="pinNew" autocomplete="off"></label>' +
      '<p class="msg err" id="pinMsg2"></p><div class="modal-actions"><button class="btn" type="submit">Зберегти</button><button type="button" class="btn ghost" data-close>Скасувати</button></div></form>');
    m.el.querySelector("[data-close]").addEventListener("click", m.close);
    m.el.querySelector("form").addEventListener("submit", function (e) {
      e.preventDefault();
      var v = $("pinNew").value;
      if (v && v.length < 4) { $("pinMsg2").textContent = "Щонайменше 4 символи."; return; }
      pinHash = v ? hash(v) : null; App.save(App.STORE.pin, pinHash);
      m.close(); App.toast(v ? "PIN змінено" : "PIN прибрано", "ok");
    });
  }

  /* ---------- Меню профілю ---------- */
  var menu = $("profileMenu"), btn = $("profileBtn");
  function renderMenu() {
    var items = [], cl = App.cloud && App.cloud.enabled;
    if (cl) {
      var cls = App.cloud.active();
      if (!App.cloud.user) {
        items.push(["login", "Увійти або зареєструватися", "щоб бачити свій клас і зберігати результати"]);
      } else if (App.teacher) {
        items.push(["cabinet", "Кабінет викладача", "класи, учні, статистика"]);
        items.push(["publish", "Зберегти зараз", cls ? "клас «" + cls.name + "» · зміни зберігаються самі" : "спершу створіть клас"]);
        items.push(["clogout", "Вийти з акаунта", ""]);
      } else {
        items.push(["classroom", "Мій клас", cls ? cls.name : "ще не приєднано до класу"]);
        items.push(["me", "Мій прогрес", ""]);
        items.push(["join", "Приєднатися до класу", "за кодом від викладача"]);
        items.push(["clogout", "Вийти з акаунта", ""]);
      }
    } else if (App.teacher) {
      items.push(["cabinet", "Кабінет викладача", "Статистика, учні, редагування"]);
      items.push(["pack", "Пакет для учнів", "Зберегти мої зміни у файл"]);
      items.push(["pin", "Змінити PIN", ""]);
      items.push(["logout", "Вийти з режиму викладача", ""]);
    } else {
      items.push(["me", "Мій прогрес", App.user.name ? "" : "потрібно вказати ім’я"]);
      items.push(["send", "Надіслати результати викладачу", "зберегти у файл"]);
      items.push(["loadpack", "Завантажити матеріали від викладача", "файл .json"]);
      items.push(["profile", App.user.name ? "Змінити ім’я / групу" : "Вказати ім’я та групу", ""]);
      items.push(["teacher", "Я викладач", ""]);
    }
    var head = cl && App.cloud.user ? (App.teacher ? "Викладач" : "Учень") + " · " + esc(App.user.name) : null;
    menu.innerHTML = (head ? '<div class="pm-head">' + head + "</div>" : App.teacher ? '<div class="pm-head">Режим викладача</div>' :
      '<div class="pm-head">' + (App.user.name ? esc(App.user.name) + (App.user.group ? " · " + esc(App.user.group) : "") : "Гість") + "</div>") +
      items.map(function (it) {
        return '<button type="button" class="pm-item" data-act="' + it[0] + '">' + esc(it[1]) + (it[2] ? "<small>" + esc(it[2]) + "</small>" : "") + "</button>";
      }).join("");
  }
  function toggleMenu(open) {
    if (open === undefined) open = menu.hidden;
    if (open) renderMenu();
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
  }
  btn.addEventListener("click", function (e) { e.stopPropagation(); toggleMenu(); });
  document.addEventListener("click", function (e) { if (!menu.hidden && !menu.contains(e.target)) toggleMenu(false); });

  // прихований вибір файлу для пакету
  var packInput = document.createElement("input");
  packInput.type = "file"; packInput.accept = "application/json,.json"; packInput.hidden = true;
  document.body.appendChild(packInput);
  packInput.addEventListener("change", function () {
    var f = packInput.files[0]; if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      try { var res = App.applyPack(JSON.parse(r.result), App.teacher ? "merge" : "replace"); App.toast(res, "ok"); }
      catch (err) { App.toast("Не вдалося прочитати файл. Потрібен пакет, збережений цією програмою.", "err"); }
      packInput.value = "";
    };
    r.readAsText(f);
  });
  App.pickPackFile = function () { packInput.click(); };

  menu.addEventListener("click", function (e) {
    var b = e.target.closest("[data-act]"); if (!b) return;
    toggleMenu(false);
    var a = b.getAttribute("data-act");
    if (a === "cabinet") App.openCabinet();
    if (a === "pack") App.exportPack();
    if (a === "pin") changePin();
    if (a === "logout") { setTeacher(false); App.closeCabinet && App.closeCabinet(); App.toast("Ви вийшли з режиму викладача"); }
    if (a === "me") { if (!App.user.name) studentForm(false); else App.openMyProgress(); }
    if (a === "send") App.sendMyResults();
    if (a === "loadpack") App.pickPackFile();
    if (a === "profile") studentForm(false);
    if (a === "teacher") teacherLogin();
    if (a === "login") App.openAuth(false);
    if (a === "clogout") App.cloudLogout();
    if (a === "classroom") App.openClassroom();
    if (a === "join") App.openJoin();
    if (a === "publish") App.publishNow();
  });

  App.sendMyResults = function () {
    if (!App.user.name) { studentForm(false); return; }
    var k = App.studentKey(App.user.name, App.user.group);
    if (!App.progress.students[k] || !(App.progress.students[k].quizzes.length || App.progress.students[k].lessons.length)) {
      App.toast("Поки що немає результатів — пройдіть тренажер або урок.", "err"); return;
    }
    var fname = "rezultaty-" + App.user.name.toLowerCase().replace(/[^a-zа-яіїєґ0-9]+/gi, "-").replace(/^-|-$/g, "") + ".json";
    App.download(fname, JSON.stringify(App.exportResults([k]), null, 2));
    App.toast("Файл збережено — надішліть його викладачу.", "ok");
  };

  /* ---------- Пакет матеріалів ---------- */
  App.getPlans = function () { return App.load(App.STORE.plans, {}); };
  App.buildPack = function (name) {
    return { type: "ua-history-pack", v: 1, name: name || "", created: Date.now(), custom: App.customRaw, overrides: App.overrides, hidden: App.hidden, plans: App.getPlans() };
  };
  App.exportPack = function () {
    var m = App.modal("<h2>Пакет для учнів</h2>" +
      '<p class="hint">У пакеті — усі ваші зміни до подій, власні події, приховані події та плани уроків. Учні завантажують файл через меню профілю й одразу бачать оновлену карту.</p>' +
      '<form class="modal-form" novalidate><label class="field">Назва пакету<input type="text" id="packName" maxlength="80" placeholder="Історія, 11-А, тиждень 3" value="' + esc((App.load(App.STORE.packMeta, {}).name) || "") + '"></label>' +
      '<div class="modal-actions"><button class="btn" type="submit">Зберегти файл</button><button type="button" class="btn ghost" data-close>Скасувати</button></div></form>');
    m.el.querySelector("[data-close]").addEventListener("click", m.close);
    m.el.querySelector("form").addEventListener("submit", function (e) {
      e.preventDefault();
      var name = $("packName").value.trim() || "Матеріали викладача";
      App.save(App.STORE.packMeta, { name: name });
      var pack = App.buildPack(name);
      App.download("paket-istorychna-karta.json", JSON.stringify(pack, null, 2));
      m.close(); App.toast("Пакет збережено. Передайте файл учням.", "ok");
    });
  };

  function cleanOverride(o) {
    var out = {};
    if (!o || typeof o !== "object") return out;
    ["title", "desc", "d", "placeName", "test", "note"].forEach(function (f) { if (typeof o[f] === "string") out[f] = o[f].slice(0, f === "desc" || f === "note" ? 4000 : 300); });
    if (out.test && !App.safeUrl(out.test)) out.test = "";
    ["y", "y2", "lat", "lng", "topic"].forEach(function (f) { if (o[f] !== undefined && isFinite(o[f])) out[f] = Number(o[f]); });
    if (o.cat && CATEGORIES[o.cat]) out.cat = o.cat;
    if (typeof o.key === "boolean") out.key = o.key;
    if (out.topic != null && !App.topicById(out.topic)) delete out.topic;
    if (out.lat != null && Math.abs(out.lat) > 90) delete out.lat;
    if (out.lng != null && Math.abs(out.lng) > 180) delete out.lng;
    return out;
  }
  function cleanCustom(c) {
    if (!c || typeof c.title !== "string" || typeof c.desc !== "string" || !isFinite(c.year) || !isFinite(c.lat) || !isFinite(c.lng)) return null;
    if (Math.abs(c.lat) > 90 || Math.abs(c.lng) > 180) return null;
    var o = cleanOverride(c);
    return {
      id: String(c.id || "c" + Date.now() + Math.random().toString(36).slice(2, 5)).slice(0, 60),
      year: Number(c.year), year2: isFinite(c.year2) ? Number(c.year2) : 0, lat: Number(c.lat), lng: Number(c.lng),
      title: c.title.slice(0, 200), desc: c.desc.slice(0, 4000), d: o.d || "", test: o.test || "", note: o.note || "",
      placeName: o.placeName || "", key: !!c.key, topic: o.topic, cat: CATEGORIES[c.cat] ? c.cat : "e"
    };
  }

  /* mode: "replace" — для учнів (зміни викладача повністю замінюють попередні), "merge" — для колег */
  App.applyPack = function (data, mode) {
    var legacy = Array.isArray(data);                       // старий формат: лише масив власних подій
    if (!legacy && (!data || data.type !== "ua-history-pack")) throw new Error("bad");
    var customIn = (legacy ? data : data.custom || []).map(cleanCustom).filter(Boolean);
    var ovIn = {}, hidIn = {}, plansIn = {};
    if (!legacy) {
      Object.keys(data.overrides || {}).forEach(function (id) { var o = cleanOverride(data.overrides[id]); if (Object.keys(o).length) ovIn[id] = o; });
      Object.keys(data.hidden || {}).forEach(function (id) { if (data.hidden[id]) hidIn[id] = true; });
      Object.keys(data.plans || {}).forEach(function (t) { if (Array.isArray(data.plans[t])) plansIn[t] = data.plans[t].map(String).slice(0, 500); });
    }
    if ((mode === "replace" || mode === "reset") && !legacy) {
      App.customRaw = customIn; App.overrides = ovIn; App.hidden = hidIn;
      // "reset" (режим із сервером): плани теж повністю беруться з пакета, навіть якщо порожні
      App.save(App.STORE.plans, (Object.keys(plansIn).length || mode === "reset") ? plansIn : App.getPlans());
    } else {
      var have = {}; App.customRaw.forEach(function (c) { have[c.id] = true; });
      customIn.forEach(function (c) { if (!have[c.id]) App.customRaw.push(c); });
      Object.keys(ovIn).forEach(function (id) { App.overrides[id] = ovIn[id]; });
      Object.keys(hidIn).forEach(function (id) { App.hidden[id] = true; });
      var pl = App.getPlans(); Object.keys(plansIn).forEach(function (t) { pl[t] = plansIn[t]; }); App.save(App.STORE.plans, pl);
    }
    if (!legacy && data.name) App.save(App.STORE.packMeta, { name: String(data.name).slice(0, 80) });
    App.saveContent();
    App.emit("plans:reload");
    return "Матеріали оновлено" + (!legacy && data.name ? ": «" + String(data.name).slice(0, 60) + "»" : "") + ". Подій від викладача: " + customIn.length + ", змінених: " + Object.keys(ovIn).length + ".";
  };

  /* ---------- Старт ---------- */
  App.openLogin = function () { studentForm(!App.user.name); };
  applyRole();
  if (!(App.cloud && App.cloud.enabled) && !App.user.name && !App.user.skipped && !App.teacher) studentForm(true);
})();
