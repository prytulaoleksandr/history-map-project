/* ==========================================================
   cloud.js — зв’язок із сервером (Supabase): вхід, класи,
   матеріали викладача для класу, результати учнів.
   Якщо js/config.js порожній — App.cloud.enabled === false,
   і сайт працює в старому режимі (лише браузер + файли).
   ========================================================== */
(function () {
  "use strict";
  var App = window.App;
  var cfg = window.CLOUD_CONFIG || {};
  var KEY = { active: "uaHistoryMap.activeClass", dirty: "uaHistoryMap.dirtyPacks", join: "uaHistoryMap.pendingJoin", ws: "uaHistoryMap.workspaceClass" };
  var EMPTY_PACK = { type: "ua-history-pack", v: 1, name: "", custom: [], overrides: {}, hidden: {}, plans: {} };

  var cloud = (App.cloud = { enabled: false, client: null, user: null, profile: null, classes: [], activeId: null, applying: false, missingLib: false });

  if (cfg.url && cfg.anonKey) {
    if (window.supabase && window.supabase.createClient) {
      cloud.client = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
      cloud.enabled = true;
    } else {
      cloud.missingLib = true;   // не завантажилась бібліотека (немає інтернету)
    }
  }

  /* ---------- Допоміжне ---------- */
  function q(promise) {
    return promise.then(function (r) { if (r.error) throw r.error; return r.data; });
  }
  cloud.errText = function (e) {
    var m = String((e && (e.message || e.error_description)) || e || "");
    if (/Invalid login credentials/i.test(m)) return "Невірна пошта або пароль.";
    if (/already registered|already been registered/i.test(m)) return "Ця пошта вже зареєстрована — спробуйте увійти.";
    if (/at least \d+ characters/i.test(m)) return "Пароль має містити щонайменше 6 символів.";
    if (/valid email|invalid format|Unable to validate email/i.test(m)) return "Перевірте адресу пошти.";
    if (/Email not confirmed/i.test(m)) return "Підтвердіть пошту за листом, який ми надіслали, і спробуйте знову.";
    if (/class_not_found/.test(m)) return "Клас із таким кодом не знайдено. Перевірте код.";
    if (/rate limit|too many/i.test(m)) return "Забагато спроб. Зачекайте кілька хвилин.";
    if (/Failed to fetch|NetworkError|network/i.test(m)) return "Немає зв’язку із сервером. Перевірте інтернет.";
    return "Сталася помилка. Спробуйте ще раз.";
  };
  function ls(key, fallback) { return App.load(key, fallback); }

  /* ---------- Вхід ---------- */
  cloud.session = function () {
    return cloud.client.auth.getSession().then(function (r) { return r.data && r.data.session; });
  };
  cloud.signUp = function (o) {
    return cloud.client.auth.signUp({ email: o.email, password: o.password, options: { data: { name: o.name, role: o.role } } })
      .then(function (r) { if (r.error) throw r.error; return { needsConfirm: !r.data.session }; });
  };
  cloud.signIn = function (email, password) {
    return cloud.client.auth.signInWithPassword({ email: email, password: password })
      .then(function (r) { if (r.error) throw r.error; return r.data; });
  };
  cloud.signOut = function () { return cloud.client.auth.signOut(); };
  cloud.resetPassword = function (email) {
    return cloud.client.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname })
      .then(function (r) { if (r.error) throw r.error; });
  };

  cloud.loadProfile = function (uid) {
    return q(cloud.client.from("profiles").select("id,name,role").eq("id", uid).single());
  };

  /* ---------- Класи ---------- */
  var CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // без схожих символів 0/O, 1/I
  function newCode() {
    var a = new Uint32Array(6), out = "";
    (window.crypto || window.msCrypto).getRandomValues(a);
    for (var i = 0; i < 6; i++) out += CODE_CHARS[a[i] % CODE_CHARS.length];
    return out;
  }

  cloud.loadClasses = function () {
    var isT = cloud.profile.role === "teacher";
    return q(cloud.client.from("classes").select("id,name,code,teacher_id,pack,pack_version,pack_updated,created_at").order("created_at", { ascending: true }))
      .then(function (rows) {
        var ids = {};
        rows.forEach(function (c) { ids[c.teacher_id] = true; });
        var tReq = q(cloud.client.from("profiles").select("id,name").in("id", Object.keys(ids)));
        var cReq = isT ? q(cloud.client.from("class_members").select("class_id")) : Promise.resolve([]);
        return Promise.all([tReq, cReq]).then(function (res) {
          var names = {}, counts = {};
          res[0].forEach(function (p) { names[p.id] = p.name; });
          res[1].forEach(function (m) { counts[m.class_id] = (counts[m.class_id] || 0) + 1; });
          rows.forEach(function (c) { c.teacherName = names[c.teacher_id] || "Викладач"; c.students = counts[c.id] || 0; });
          cloud.classes = rows;
          if (isT) cloud.loadClassStats().catch(function () {});
          if (!cloud.classById(cloud.activeId)) {
            var saved = ls(KEY.active, null);
            cloud.activeId = cloud.classById(saved) ? saved : (rows[0] ? rows[0].id : null);
          }
          return rows;
        });
      });
  };
  /* Короткий підсумок по кожному класу (для екрана «Класи»): точність і остання активність */
  cloud.classStats = {};
  cloud.loadClassStats = function () {
    var ids = cloud.classes.map(function (c) { return c.id; });
    if (!ids.length) { cloud.classStats = {}; return Promise.resolve(); }
    return q(cloud.client.from("results").select("class_id,kind,ok,total,created_at").in("class_id", ids).limit(10000)).then(function (rows) {
      var st = {};
      rows.forEach(function (r) {
        var s = st[r.class_id] = st[r.class_id] || { ok: 0, total: 0, last: 0, series: 0 };
        if (r.kind === "quiz") { s.ok += r.ok; s.total += r.total; s.series++; }
        s.last = Math.max(s.last, Date.parse(r.created_at) || 0);
      });
      cloud.classStats = st;
      App.emit("classstats");
    });
  };
  cloud.classById = function (id) {
    for (var i = 0; i < cloud.classes.length; i++) if (cloud.classes[i].id === id) return cloud.classes[i];
    return null;
  };
  cloud.active = function () { return cloud.classById(cloud.activeId); };

  cloud.createClass = function (name, tries) {
    tries = tries || 0;
    return cloud.client.from("classes").insert({ teacher_id: cloud.user.id, name: name, code: newCode() }).select().single()
      .then(function (r) {
        if (r.error) {
          if (r.error.code === "23505" && tries < 5) return cloud.createClass(name, tries + 1);   // код вже зайнятий
          throw r.error;
        }
        r.data.teacherName = cloud.profile.name; r.data.students = 0;
        cloud.classes.push(r.data);
        return r.data;
      });
  };
  cloud.deleteClass = function (id) {
    return q(cloud.client.from("classes").delete().eq("id", id)).then(function () {
      cloud.classes = cloud.classes.filter(function (c) { return c.id !== id; });
      cloud.setDirty(id, false);
      if (cloud.activeId === id) cloud.activeId = cloud.classes[0] ? cloud.classes[0].id : null;
    });
  };
  cloud.renameClass = function (id, name) {
    return q(cloud.client.from("classes").update({ name: name }).eq("id", id)).then(function () { var c = cloud.classById(id); if (c) c.name = name; });
  };
  cloud.joinClass = function (code) {
    return q(cloud.client.rpc("join_class", { p_code: code })).then(function (cid) {
      return cloud.loadClasses().then(function () { return cid; });
    });
  };
  cloud.leaveClass = function (classId) {
    return q(cloud.client.from("class_members").delete().eq("class_id", classId).eq("student_id", cloud.user.id)).then(function () {
      cloud.classes = cloud.classes.filter(function (c) { return c.id !== classId; });
      if (cloud.activeId === classId) cloud.activeId = cloud.classes[0] ? cloud.classes[0].id : null;
    });
  };
  cloud.removeStudent = function (classId, studentId) {
    return q(cloud.client.from("class_members").delete().eq("class_id", classId).eq("student_id", studentId));
  };

  /* ---------- Матеріали класу ---------- */
  cloud.buildPack = function () { return App.buildPack(cloud.active() ? cloud.active().name : ""); };

  cloud.applyClassPack = function (cls) {
    var pack = cls && cls.pack && cls.pack.type === "ua-history-pack" ? cls.pack : EMPTY_PACK;
    cloud.applying = true;
    try { App.applyPack(pack, "reset"); } finally { cloud.applying = false; }
  };

  cloud.publish = function () {
    clearTimeout(saveTimer);
    var cls = cloud.active();
    if (!cls) return Promise.reject(new Error("no class"));
    var pack = cloud.buildPack(), ver = (cls.pack_version || 0) + 1, when = new Date().toISOString();
    return q(cloud.client.from("classes").update({ pack: pack, pack_version: ver, pack_updated: when }).eq("id", cls.id)).then(function () {
      cls.pack = pack; cls.pack_version = ver; cls.pack_updated = when;
      cloud.setDirty(cls.id, false);
    });
  };

  /* Чи є в навчальній програмі зміни, яких учні ще не бачать */
  cloud.isDirty = function (id) { return !!(ls(KEY.dirty, {})[id || cloud.activeId]); };
  cloud.setDirty = function (id, on) {
    if (!id) return;
    var d = ls(KEY.dirty, {});
    if (on) d[id] = true; else delete d[id];
    App.save(KEY.dirty, d);
    App.emit("cloud:dirty", { id: id, on: !!on });
  };
  var saveTimer = null;
  function onContentChange() {
    if (cloud.applying || !cloud.enabled || !App.teacher || !cloud.activeId || cloud.workspace() !== cloud.activeId) return;
    cloud.setDirty(cloud.activeId, true);
    // автозбереження: через 1,5 с після останньої правки зміни самі потрапляють до класу
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      if (!cloud.isDirty()) return;
      cloud.publish().catch(function (e) { App.toast("Зміни не збереглися: " + cloud.errText(e), "err"); });
    }, 1500);
  }
  /* зберегти негайно (перед зміною класу чи виходом) */
  cloud.flush = function () {
    clearTimeout(saveTimer);
    return cloud.activeId && cloud.isDirty() ? cloud.publish() : Promise.resolve();
  };
  window.addEventListener("beforeunload", function (e) {
    if (cloud.enabled && App.teacher && cloud.activeId && cloud.isDirty()) { e.preventDefault(); e.returnValue = ""; }
  });
  App.on("content", onContentChange);
  App.on("plans:changed", onContentChange);

  /* Робоча область викладача (його локальні зміни) належить одному класу — запам’ятовуємо якому */
  cloud.workspace = function () { return ls(KEY.ws, null); };
  cloud.hasDirty = function () { return Object.keys(ls(KEY.dirty, {})).length > 0; };

  /* Для викладача: показати в робочій області матеріали класу, але не затирати його непублікувані зміни після перезавантаження */
  cloud.loadWorkspace = function () {
    var cls = cloud.active();
    if (!cls) return;
    if (cloud.workspace() === cls.id && cloud.isDirty(cls.id)) return;
    App.save(KEY.ws, cls.id);
    cloud.applyClassPack(cls);
  };

  /* Обрати клас. opts.keepWorkspace — узяти поточні матеріали викладача за основу цього класу. */
  cloud.setActive = function (id, opts) {
    opts = opts || {};
    var prev = cloud.activeId, cls = cloud.classById(id);
    cloud.activeId = cls ? cls.id : null;
    App.save(KEY.active, cloud.activeId);
    if (App.teacher) {
      if (cls && opts.keepWorkspace) {
        if (prev && prev !== id) cloud.setDirty(prev, false);   // ці правки тепер належать новому класу
        App.save(KEY.ws, cls.id);
        cloud.setDirty(cls.id, true);
      } else {
        if (prev && prev !== id) cloud.setDirty(prev, false);   // переходимо без публікації — ті зміни відкинуто
        if (cls) App.save(KEY.ws, cls.id);
        cloud.applyClassPack(cls || null);
      }
      return cloud.loadRoster();
    }
    cloud.applyClassPack(cls || null);
    cloud.shown = cls ? cls.pack_version : null;
    App.user.group = cls ? cls.name : "";
    return cloud.loadMyResults();
  };

  /* ---------- Учні й результати (для викладача) ---------- */
  function ms(t) { return t ? Date.parse(t) || 0 : 0; }
  function addResult(st, r) {
    var p = r.payload || {};
    if (r.kind === "quiz") {
      st.quizzes.push({ id: "q" + r.id, t: ms(r.created_at), topic: r.topic, ok: r.ok, total: r.total, answers: Array.isArray(p.answers) ? p.answers : [] });
    } else {
      st.lessons.push({ id: "l" + r.id, t: ms(r.created_at), topic: r.topic, viewed: r.ok, total: r.total, done: !!p.done });
    }
  }
  cloud.loadRoster = function () {
    var cls = cloud.active();
    if (!cls) { App.progressRemote({}); App.emit("roster"); return Promise.resolve(); }
    return Promise.all([
      q(cloud.client.from("class_members").select("student_id,viewed,last_seen,joined_at,profiles(name)").eq("class_id", cls.id)),
      q(cloud.client.from("results").select("id,student_id,kind,topic,ok,total,payload,created_at").eq("class_id", cls.id).order("created_at", { ascending: true }).limit(5000))
    ]).then(function (res) {
      var map = {};
      res[0].forEach(function (m) {
        map[m.student_id] = {
          key: m.student_id, name: (m.profiles && m.profiles.name) || "Учень", group: cls.name, quizzes: [], lessons: [],
          viewed: m.viewed || {}, firstSeen: ms(m.joined_at), lastSeen: ms(m.last_seen)
        };
      });
      res[1].forEach(function (r) { if (map[r.student_id]) addResult(map[r.student_id], r); });
      cls.students = res[0].length;
      App.progressRemote(map);
      App.emit("roster");
    });
  };

  /* ---------- Результати учня ---------- */
  cloud.loadMyResults = function () {
    var cls = cloud.active();
    if (!cls) { App.progressRemote({}); return Promise.resolve(); }
    return Promise.all([
      q(cloud.client.from("class_members").select("viewed,last_seen,joined_at").eq("class_id", cls.id).eq("student_id", cloud.user.id).maybeSingle()),
      q(cloud.client.from("results").select("id,kind,topic,ok,total,payload,created_at").eq("class_id", cls.id).eq("student_id", cloud.user.id).order("created_at", { ascending: true }).limit(2000))
    ]).then(function (res) {
      var m = res[0] || {}, key = App.studentKey(App.user.name, App.user.group), map = {};
      var st = map[key] = { key: key, name: App.user.name, group: cls.name, quizzes: [], lessons: [], viewed: m.viewed || {}, firstSeen: ms(m.joined_at) || Date.now(), lastSeen: ms(m.last_seen) };
      res[1].forEach(function (r) { addResult(st, r); });
      App.progressRemote(map);
    });
  };

  function canPush() { return cloud.enabled && cloud.user && cloud.activeId && App.user && App.user.role === "student"; }
  var viewedTimer = null;
  App.on("tracked", function (e) {
    if (!canPush()) return;
    var classId = cloud.activeId;
    if (e.kind === "viewed") {
      clearTimeout(viewedTimer);
      viewedTimer = setTimeout(function () {
        cloud.client.from("class_members").update({ viewed: e.viewed, last_seen: new Date().toISOString() })
          .eq("class_id", classId).eq("student_id", cloud.user.id).then(function () {});
      }, 4000);
      return;
    }
    var row = e.kind === "quiz"
      ? { kind: "quiz", topic: e.rec.topic, ok: e.rec.ok, total: e.rec.total, payload: { answers: e.rec.answers } }
      : { kind: "lesson", topic: e.rec.topic, ok: e.rec.viewed, total: e.rec.total, payload: { done: !!e.rec.done } };
    row.class_id = classId; row.student_id = cloud.user.id;
    cloud.client.from("results").insert(row).then(function (r) {
      if (r.error) App.toast("Результат не вдалося зберегти на сервері.", "err");
      else cloud.client.from("class_members").update({ last_seen: new Date().toISOString() }).eq("class_id", classId).eq("student_id", cloud.user.id).then(function () {});
    });
  });

  /* ---------- Відкладене приєднання (посилання ?join=КОД) ---------- */
  cloud.pendingCode = function () { return String(ls(KEY.join, "") || ""); };
  cloud.setPendingCode = function (c) { App.save(KEY.join, c ? String(c).toUpperCase().slice(0, 12) : ""); };
  try {
    var m = /[?&]join=([A-Za-z0-9]{4,12})/.exec(location.search);
    if (m) {
      cloud.setPendingCode(m[1]);
      if (window.history && history.replaceState) history.replaceState(null, "", location.pathname);
    }
  } catch (e) { /* ігноруємо */ }

  cloud.inviteLink = function (code) { return location.origin + location.pathname + "?join=" + encodeURIComponent(code); };
})();
