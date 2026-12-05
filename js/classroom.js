/* ==========================================================
   classroom.js — екрани «як у Classroom»:
   вхід / реєстрація, приєднання до класу за кодом,
   «Мій клас» для учня (матеріали від викладача),
   публікація матеріалів викладачем.
   Працює лише коли заповнено js/config.js.
   ========================================================== */
(function () {
  "use strict";
  var App = window.App, $ = App.$, esc = App.esc, cloud = App.cloud;

  /* Без налаштованого сервера — старий режим, цей модуль нічого не робить */
  if (!cloud.enabled) {
    if (cloud.missingLib) {
      setTimeout(function () { App.toast("Не вдалося завантажити модуль входу. Перевірте інтернет і оновіть сторінку.", "err"); }, 800);
    }
    return;
  }
  document.body.classList.add("cloud-on");

  function plural(n, a, b, c) { var m = n % 10, h = n % 100; return n + " " + (m === 1 && h !== 11 ? a : (m >= 2 && m <= 4 && (h < 12 || h > 14)) ? b : c); }

  /* ---------- Вікно з вибором із кількох дій ---------- */
  App.askChoice = function (title, text, buttons) {
    return new Promise(function (resolve) {
      var done = false;
      var m = App.modal("<h2>" + esc(title) + "</h2><p class=\"hint\">" + esc(text) + "</p>" +
        '<div class="modal-actions">' + buttons.map(function (b, i) {
          return '<button type="button" class="btn ' + (b.cls || "") + '" data-i="' + i + '">' + esc(b.label) + "</button>";
        }).join("") + "</div>", { onClose: function () { if (!done) { done = true; resolve(null); } } });
      m.el.addEventListener("click", function (e) {
        var b = e.target.closest("[data-i]"); if (!b) return;
        done = true; var v = buttons[Number(b.getAttribute("data-i"))].val; m.close(); resolve(v);
      });
    });
  };

  /* ---------- Після входу ---------- */
  function afterLogin(user) {
    cloud.user = user;
    return cloud.loadProfile(user.id).then(function (profile) {
      cloud.profile = profile;
      return cloud.loadClasses();
    }).then(function () {
      var code = cloud.pendingCode();
      if (!code || cloud.profile.role === "teacher") { cloud.setPendingCode(""); return null; }
      return cloud.joinClass(code).then(function (cid) {
        cloud.activeId = cid; App.save("uaHistoryMap.activeClass", cid);
        App.toast("Ви приєдналися до класу «" + cloud.classById(cid).name + "»", "ok");
      }).catch(function (e) { App.toast(cloud.errText(e), "err"); })
        .then(function () { cloud.setPendingCode(""); });
    }).then(function () {
      var cls = cloud.active();
      App.setCloudUser(cloud.profile, cls ? cls.name : "");
      if (App.teacher) {
        cloud.loadWorkspace();
        return cloud.loadRoster().then(function () {
          if (!cloud.classes.length) {
            App.toast("Створіть свій перший клас — і додайте учнів за кодом.", "ok");
            App.openCabinet("classes");
          }
        });
      }
      cloud.applyClassPack(cls || null);
      cloud.shown = cls ? cls.pack_version : null;
      return cloud.loadMyResults().then(function () {
        if (!cls) App.openJoin(true);
      });
    });
  }

  /* ---------- Вхід / реєстрація ---------- */
  App.openAuth = function (locked) {
    var mode = "in", role = "student", busy = false;
    var m = App.modal("", { locked: !!locked });

    function render(msg, ok) {
      var up = mode === "up";
      m.el.innerHTML =
        "<h2>" + (up ? "Реєстрація" : "Вхід") + "</h2>" +
        '<p class="hint">' + (up ? "Учні — щоб бачити свій клас і матеріали від викладача. Викладачі — щоб створювати класи." : "Увійдіть у свій обліковий запис.") + "</p>" +
        '<div class="auth-tabs" role="tablist">' +
        '<button type="button" class="auth-tab" role="tab" aria-selected="' + (!up) + '" data-mode="in">Вхід</button>' +
        '<button type="button" class="auth-tab" role="tab" aria-selected="' + up + '" data-mode="up">Реєстрація</button></div>' +
        '<form id="auForm" class="modal-form" novalidate>' +
        (up ? '<div class="role-pick"><label class="check"><input type="radio" name="role" value="student"' + (role === "student" ? " checked" : "") + "> Я учень</label>" +
              '<label class="check"><input type="radio" name="role" value="teacher"' + (role === "teacher" ? " checked" : "") + "> Я викладач</label></div>" +
              '<label class="field">Ім’я та прізвище<input type="text" id="auName" maxlength="80" autocomplete="name" placeholder="Олена Шевченко"></label>' : "") +
        '<label class="field">Пошта<input type="email" id="auEmail" autocomplete="email" placeholder="name@example.com"></label>' +
        '<label class="field">Пароль' + (up ? " (від 6 символів)" : "") + '<input type="password" id="auPass" autocomplete="' + (up ? "new-password" : "current-password") + '"></label>' +
        (up && role === "student" ? '<label class="field">Код класу (якщо вже є)<input type="text" id="auCode" maxlength="12" value="' + esc(cloud.pendingCode()) + '" placeholder="K7M2QX" style="text-transform:uppercase"></label>' : "") +
        '<p class="msg ' + (ok ? "ok" : "err") + '" id="auMsg" role="alert">' + esc(msg || "") + "</p>" +
        '<div class="modal-actions"><button type="submit" class="btn" id="auGo">' + (up ? "Створити акаунт" : "Увійти") + "</button>" +
        (locked ? "" : '<button type="button" class="btn ghost" data-close>Скасувати</button>') + "</div>" +
        '<p class="modal-foot">' + (up ? "" : '<button type="button" class="link" id="auForgot">Забули пароль?</button> · ') +
        (locked ? '<button type="button" class="link" id="auGuest">Переглянути карту без входу</button>' : "") + "</p></form>";
      var f = m.el.querySelector("input[type=text],input[type=email]"); if (f) f.focus();
    }
    function say(t, ok) { var el = m.el.querySelector("#auMsg"); el.textContent = t; el.className = "msg " + (ok ? "ok" : "err"); }
    function finish(user) { return afterLogin(user).then(function () { m.close(); App.toast("Вітаємо, " + App.user.name + "!", "ok"); }); }

    m.el.addEventListener("click", function (e) {
      var t = e.target.closest("[data-mode]");
      if (t) { mode = t.getAttribute("data-mode"); render(); return; }
      if (e.target.closest("[data-close]")) { m.close(); return; }
      if (e.target.id === "auGuest") { m.close(); return; }
      if (e.target.id === "auForgot") {
        var email = m.el.querySelector("#auEmail").value.trim();
        if (!email) return say("Спершу введіть пошту.");
        cloud.resetPassword(email).then(function () { say("Надіслали лист із посиланням для нового пароля.", true); })
          .catch(function (er) { say(cloud.errText(er)); });
      }
    });
    m.el.addEventListener("change", function (e) {
      if (e.target.name === "role") { role = e.target.value; var keep = { n: $("auName").value, e: $("auEmail").value }; render(); $("auName").value = keep.n; $("auEmail").value = keep.e; }
    });
    m.el.addEventListener("submit", function (e) {
      e.preventDefault();
      if (busy) return;
      var email = $("auEmail").value.trim(), pass = $("auPass").value;
      if (!email || !pass) return say("Введіть пошту й пароль.");
      busy = true; $("auGo").disabled = true;
      var p;
      if (mode === "in") {
        p = cloud.signIn(email, pass).then(function (d) { return finish(d.user); });
      } else {
        var name = $("auName").value.trim().replace(/\s+/g, " ");
        if (name.length < 2) { busy = false; $("auGo").disabled = false; return say("Введіть ім’я та прізвище."); }
        if (pass.length < 6) { busy = false; $("auGo").disabled = false; return say("Пароль має містити щонайменше 6 символів."); }
        var codeEl = $("auCode");
        if (role === "student" && codeEl && codeEl.value.trim()) cloud.setPendingCode(codeEl.value.trim());
        p = cloud.signUp({ email: email, password: pass, name: name, role: role }).then(function (r) {
          if (r.needsConfirm) { mode = "in"; busy = false; render("Ми надіслали лист на пошту. Підтвердіть її та увійдіть.", true); return null; }
          return cloud.session().then(function (s) { return finish(s.user); });
        });
      }
      p.catch(function (er) { busy = false; var b = $("auGo"); if (b) b.disabled = false; say(cloud.errText(er)); });
    });
    render();
  };

  /* ---------- Приєднання до класу ---------- */
  App.openJoin = function (first) {
    var m = App.modal(
      "<h2>Приєднатися до класу</h2>" +
      '<p class="hint">Введіть код, який дав викладач. Після цього ви побачите матеріали свого класу.</p>' +
      '<form class="modal-form" novalidate><label class="field">Код класу<input type="text" id="jnCode" maxlength="12" autocomplete="off" placeholder="K7M2QX" style="text-transform:uppercase;letter-spacing:.12em"></label>' +
      '<p class="msg err" id="jnMsg" role="alert"></p>' +
      '<div class="modal-actions"><button class="btn" type="submit" id="jnGo">Приєднатися</button><button type="button" class="btn ghost" data-close>' + (first ? "Пізніше" : "Скасувати") + "</button></div></form>");
    m.el.querySelector("[data-close]").addEventListener("click", m.close);
    m.el.querySelector("form").addEventListener("submit", function (e) {
      e.preventDefault();
      var code = $("jnCode").value.trim();
      if (code.length < 4) { $("jnMsg").textContent = "Введіть код повністю."; return; }
      $("jnGo").disabled = true;
      cloud.joinClass(code).then(function (cid) { return cloud.setActive(cid).then(function () { return cid; }); })
        .then(function (cid) {
          m.close();
          App.setCloudUser(cloud.profile, cloud.classById(cid).name);
          App.toast("Ви в класі «" + cloud.classById(cid).name + "»", "ok");
          App.openClassroom();
        }).catch(function (er) { $("jnGo").disabled = false; $("jnMsg").textContent = cloud.errText(er); });
    });
  };

  /* ---------- «Мій клас» (учень) ---------- */
  function evRow(ev, extra) {
    return '<li><button type="button" class="link" data-ev="' + esc(ev.id) + '"><span class="ev-date">' + esc(ev.d) + "</span> " + esc(ev.title) + "</button>" + (extra || "") +
      (ev.note ? '<div class="cr-note">' + esc(ev.note) + "</div>" : "") + "</li>";
  }
  App.openClassroom = function () {
    var cls = cloud.active();
    if (!cls) return App.openJoin();
    var pack = cls.pack && cls.pack.type === "ua-history-pack" ? cls.pack : {};
    var plans = pack.plans || {};
    var lessons = Object.keys(plans).map(Number).filter(function (t) { return App.topicById(t); }).map(function (t) {
      var n = (Array.isArray(plans[t]) ? plans[t] : []).filter(function (id) { return App.byId[id]; }).length;
      return n ? { t: t, n: n } : null;
    }).filter(Boolean);
    var own = (pack.custom || []).map(function (c) { return App.byId[c.id]; }).filter(Boolean);
    var notes = App.events.filter(function (ev) { return ev.note && !ev.custom; });
    var tests = App.events.filter(function (ev) { return ev.test; });
    var hasAny = lessons.length || own.length || notes.length || tests.length;

    var sel = cloud.classes.length > 1
      ? '<label class="field" style="max-width:260px">Мій клас<select id="clSel">' + cloud.classes.map(function (c) { return '<option value="' + c.id + '"' + (c.id === cls.id ? " selected" : "") + ">" + esc(c.name) + "</option>"; }).join("") + "</select></label>" : "";

    var html = '<div class="cr-head"><div><h2>' + esc(cls.name) + '</h2><p class="hint">Викладач: ' + esc(cls.teacherName) +
      (cls.pack_updated ? " · матеріали оновлено " + new Date(cls.pack_updated).toLocaleDateString("uk-UA", { day: "numeric", month: "long" }) : "") + "</p></div>" + sel + "</div>" +
      '<p class="hint">Ви бачите всю базову карту та лише ті матеріали, які дав ваш викладач.</p>' +
      (hasAny ? "" : '<div class="card"><p class="hint">Викладач ще нічого не додав. Поки що доступна базова карта й тренажер.</p></div>') +
      (lessons.length ? '<section class="card"><h4>Уроки від викладача</h4><ul class="cr-list">' + lessons.map(function (l) {
        return '<li><span>' + esc(App.topicById(l.t).title) + ' <em class="muted">· ' + plural(l.n, "подія", "події", "подій") + '</em></span><button type="button" class="btn ghost" data-lesson="' + l.t + '">Почати урок</button></li>';
      }).join("") + "</ul></section>" : "") +
      (own.length ? '<section class="card"><h4>Події, які додав викладач</h4><ul class="cr-list">' + own.map(function (ev) { return evRow(ev); }).join("") + "</ul></section>" : "") +
      (notes.length ? '<section class="card"><h4>Події з поясненнями викладача</h4><ul class="cr-list">' + notes.map(function (ev) { return evRow(ev); }).join("") + "</ul></section>" : "") +
      (tests.length ? '<section class="card"><h4>Тести</h4><ul class="cr-list">' + tests.map(function (ev) {
        return evRow(ev, '<a class="link" href="' + esc(App.safeUrl(ev.test)) + '" target="_blank" rel="noopener noreferrer">Відкрити тест ↗</a>');
      }).join("") + "</ul></section>" : "") +
      '<div class="modal-actions"><button class="btn" data-x="progress">Мій прогрес</button><button class="btn ghost" data-x="join">Приєднатися до ще одного класу</button>' +
      '<button class="btn ghost" data-close>Закрити</button><button class="link danger" data-x="leave" style="margin-left:auto">Вийти з класу</button></div>';

    var m = App.modal(html, { wide: true });
    m.el.addEventListener("click", function (e) {
      if (e.target.closest("[data-close]")) return m.close();
      var ev = e.target.closest("[data-ev]"), ls = e.target.closest("[data-lesson]"), x = e.target.closest("[data-x]");
      if (ev) { m.close(); App.selectTopic(-1); App.focusEvent(ev.getAttribute("data-ev")); }
      if (ls) { m.close(); App.startLesson(Number(ls.getAttribute("data-lesson"))); }
      if (x) {
        var a = x.getAttribute("data-x");
        if (a === "progress") { m.close(); App.openMyProgress(); }
        if (a === "join") { m.close(); App.openJoin(); }
        if (a === "leave" && window.confirm("Вийти з класу «" + cls.name + "»? Ваші результати залишаться в базі викладача.")) {
          cloud.leaveClass(cls.id).then(function () { return cloud.setActive(cloud.activeId); })
            .then(function () { m.close(); App.setCloudUser(cloud.profile, cloud.active() ? cloud.active().name : ""); App.toast("Ви вийшли з класу"); })
            .catch(function (er) { App.toast(cloud.errText(er), "err"); });
        }
      }
    });
    m.el.addEventListener("change", function (e) {
      if (e.target.id !== "clSel") return;
      cloud.setActive(e.target.value).then(function () { m.close(); App.setCloudUser(cloud.profile, cloud.active().name); App.openClassroom(); })
        .catch(function (er) { App.toast(cloud.errText(er), "err"); });
    });
  };

  /* ---------- Публікація матеріалів (викладач) ---------- */
  App.publishNow = function () {
    var cls = cloud.active();
    if (!cls) { App.toast("Спершу створіть клас.", "err"); App.openCabinet("classes"); return Promise.resolve(); }
    return cloud.publish().then(function () {
      App.toast("Збережено для класу «" + cls.name + "». Учні бачать зміни одразу.", "ok");
    }).catch(function (e) { App.toast(cloud.errText(e), "err"); });
  };

  /* ---------- Вихід ---------- */
  App.cloudLogout = function () {
    return (App.teacher ? cloud.flush() : Promise.resolve()).then(function () {
      return cloud.signOut();
    }).then(function () {
      cloud.user = null; cloud.profile = null; cloud.classes = []; cloud.activeId = null;
      App.save("uaHistoryMap.dirtyPacks", {}); App.save("uaHistoryMap.workspaceClass", null);
      App.progressRemote({});
      cloud.applyClassPack(null);
      App.closeCabinet && App.closeCabinet();
      App.clearCloudUser();
      App.openAuth(true);
    }).catch(function (e) { App.toast(cloud.errText(e), "err"); });
  };

  /* ---------- Учень: підтягнути свіжі матеріали, коли повертається на вкладку ---------- */
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState !== "visible" || !cloud.user || App.teacher || App.state.lesson) return;
    cloud.loadClasses().then(function () {
      var cls = cloud.active();
      if (cls && cloud.shown != null && cls.pack_version !== cloud.shown) {
        cloud.applyClassPack(cls); cloud.shown = cls.pack_version;
        App.toast("Викладач оновив матеріали класу", "ok");
      }
    }).catch(function () { /* офлайн — нічого страшного */ });
  });

  /* ---------- Відновлення пароля за посиланням з листа ---------- */
  cloud.client.auth.onAuthStateChange(function (event) {
    if (event !== "PASSWORD_RECOVERY") return;
    var m = App.modal("<h2>Новий пароль</h2>" +
      '<form class="modal-form" novalidate><label class="field">Новий пароль (від 6 символів)<input type="password" id="npPass" autocomplete="new-password"></label>' +
      '<p class="msg err" id="npMsg" role="alert"></p><div class="modal-actions"><button class="btn" type="submit">Зберегти</button></div></form>', { locked: true });
    m.el.querySelector("form").addEventListener("submit", function (e) {
      e.preventDefault();
      var v = $("npPass").value;
      if (v.length < 6) { $("npMsg").textContent = "Щонайменше 6 символів."; return; }
      cloud.client.auth.updateUser({ password: v }).then(function (r) {
        if (r.error) { $("npMsg").textContent = cloud.errText(r.error); return; }
        m.close(); App.toast("Пароль змінено", "ok");
        cloud.session().then(function (s) { if (s && !cloud.user) afterLogin(s.user); });
      });
    });
  });

  /* ---------- Старт ---------- */
  cloud.session().then(function (sess) {
    if (!sess) {
      App.clearCloudUser();
      if (!cloud.hasDirty()) cloud.applyClassPack(null);   // гість бачить лише базову карту
      App.openAuth(true);
      return;
    }
    return afterLogin(sess.user);
  }).catch(function () {
    App.clearCloudUser();
    App.toast("Не вдалося з’єднатися із сервером. Перевірте інтернет.", "err");
  });
})();
