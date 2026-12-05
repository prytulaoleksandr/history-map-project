/* ==========================================================
   map.js — карта Leaflet, маркери подій і спливаючі картки.
   ========================================================== */
(function () {
  "use strict";
  var App = window.App, esc = App.esc;

  var map = (App.map = L.map("map", { zoomControl: false, minZoom: 3, maxZoom: 12, worldCopyJump: true, preferCanvas: true })
    .fitBounds([[32, -14], [67, 55]], { padding: [10, 10] }));  // майже вся Європа
  L.control.zoom({ position: "bottomright" }).addTo(map);
  L.control.scale({ position: "bottomleft", imperial: false }).addTo(map);

  // Темна підкладка без сучасних підписів — щоб не плутати з історичними кордонами
  L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_nolabels/{z}/{x}/{y}{r}.png", {
    subdomains: "abcd", maxZoom: 19,
    keepBuffer: 6, updateWhenIdle: false, updateWhenZooming: false,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a> · кордони: <a href="https://github.com/aourednik/historical-basemaps">historical-basemaps</a>'
  }).addTo(map);

  // Окремі «шари» (panes), щоб кордони були під маркерами
  map.createPane("borders").style.zIndex = 350;
  map.createPane("overlays").style.zIndex = 360;
  map.createPane("stateLabels").style.zIndex = 380;
  map.getPane("stateLabels").style.pointerEvents = "none";

  // розмір контейнера міг змінитись без зміни вікна (нижня панель, бічна панель) — інакше частина карти лишається чорною
  if (window.ResizeObserver) {
    var rt;
    new ResizeObserver(function () {
      clearTimeout(rt);
      rt = setTimeout(function () { map.invalidateSize({ animate: false }); }, 60);
    }).observe(document.getElementById("map"));
  }

  /* ---------- Іконки ---------- */
  var GLYPHS = {
    battle: '<path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    person: '<circle cx="8" cy="5.6" r="2.7" fill="currentColor"/><path d="M3 13.5c.6-3 2.6-4.3 5-4.3s4.4 1.3 5 4.3z" fill="currentColor"/>',
    star:   '<path d="M8 2l1.8 3.9 4.2.5-3.1 2.9.8 4.2L8 11.4 4.3 13.5l.8-4.2L2 6.4l4.2-.5z" fill="currentColor"/>',
    doc:    '<rect x="3.5" y="2" width="9" height="12" rx="1.3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M5.8 5.5h4.4M5.8 8h4.4M5.8 10.5h2.6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
    book:   '<path d="M8 4.2C6.6 3 4.6 2.7 2.5 3v9.6c2.1-.3 4.1 0 5.5 1.2 1.4-1.2 3.4-1.5 5.5-1.2V3C11.4 2.7 9.4 3 8 4.2z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M8 4.2v9.6" stroke="currentColor" stroke-width="1.3"/>'
  };
  App.glyph = function (cat) {
    return '<svg viewBox="0 0 16 16" aria-hidden="true">' + GLYPHS[CATEGORIES[cat].glyph] + "</svg>";
  };

  function makeIcon(ev, active) {
    var cls = "mk mk-" + ev.cat + (ev.key ? " key" : "") + (ev.custom ? " custom" : "") + (active ? " active" : "");
    return L.divIcon({
      className: "",
      html: '<span class="' + cls + '">' + App.glyph(ev.cat) + "</span>",
      iconSize: [26, 26],
      iconAnchor: [13, 13],
      popupAnchor: [0, -12],
      tooltipAnchor: [12, 0]
    });
  }

  /* ---------- Картка події ---------- */
  App.popupHtml = function (ev) {
    var topic = App.topicById(ev.topic);
    var url = App.safeUrl(ev.test);
    var inPlan = App.isInPlan && App.isInPlan(ev);
    return '<div class="pop">' +
      '<div class="pop-date"><span class="dot dot-' + ev.cat + '"></span>' + esc(ev.d) +
        (ev.key ? '<span class="must" title="Дата з переліку обов’язкових">знати напам’ять</span>' : "") + "</div>" +
      '<h3 class="pop-title">' + esc(ev.title) + "</h3>" +
      '<p class="pop-text">' + esc(ev.desc) + "</p>" +
      (ev.note ? '<div class="pop-note"><b>Від викладача</b>' + esc(ev.note).replace(/\n/g, "<br>") + "</div>" : "") +
      '<p class="pop-meta">' + esc(ev.placeName) + "<br>" + esc(topic ? topic.title : "") + "</p>" +
      '<div class="pop-actions">' +
        (url ? '<a class="pop-btn" href="' + esc(url) + '" target="_blank" rel="noopener">Пройти тест</a>' : "") +
        '<button type="button" class="pop-btn ghost" data-act="quiz" data-id="' + ev.id + '">Тренувати тему</button>' +
        (App.canPlan() ? '<button type="button" class="pop-btn ghost" data-act="plan" data-id="' + ev.id + '">' + (inPlan ? "Прибрати з уроку" : "Додати до уроку") + "</button>" : "") +
        (App.teacher ? '<button type="button" class="pop-btn edit" data-act="edit" data-id="' + ev.id + '">Редагувати</button>' : "") +
      "</div></div>";
  };

  map.on("popupopen", function (e) {
    var root = e.popup.getElement();
    if (!root || root._bound) return;   // не вішаємо обробник повторно
    root._bound = true;
    root.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-act]");
      if (!b) return;
      var item = App.byId[b.getAttribute("data-id")];
      if (b.getAttribute("data-act") === "quiz") App.emit("quiz:topic", item.topic);
      if (b.getAttribute("data-act") === "edit") { map.closePopup(); App.openEditor(item.id); }
      if (b.getAttribute("data-act") === "plan") {
        App.togglePlan(item);
        b.textContent = App.isInPlan(item) ? "Прибрати з уроку" : "Додати до уроку";
      }
    });
  });

  /* ---------- Маркери ---------- */
  // події біля одного місця групуються в «кластер» із цифрою; клік — наближення або розгортання
  var layer = L.markerClusterGroup({
    maxClusterRadius: 38,
    spiderfyOnMaxZoom: true,
    showCoverageOnHover: false,
    zoomToBoundsOnClick: true,
    iconCreateFunction: function (c) {
      var n = c.getChildCount();
      return L.divIcon({
        className: "",
        html: '<span class="cl">' + n + "</span>",
        iconSize: [34, 34], iconAnchor: [17, 17]
      });
    }
  }).addTo(map);
  var markers = (App.markers = {});
  App.activeId = null;

  App.renderMarkers = function () {
    layer.clearLayers();
    for (var k in markers) delete markers[k];
    var list = App.visible();
    var placeCount = {};
    var zoom = map.getZoom(), lesson = App.state.lesson;
    list.forEach(function (ev) { placeCount[ev.place] = (placeCount[ev.place] || 0) + 1; });
    // постійні підписи — лише там, де вони не налізуть один на одного
    function permanentLabel(ev) {
      if (lesson) return ev.id === App.activeId;
      if (list.length > 40) return false;
      return (ev.key || list.length <= 15) && (placeCount[ev.place] === 1 || zoom >= 8);
    }

    list.forEach(function (ev) {
      var m = L.marker([ev.lat, ev.lng], {
        icon: makeIcon(ev, ev.id === App.activeId),
        title: ev.d + " — " + ev.title,
        riseOnHover: true,
        zIndexOffset: ev.key ? 100 : 0
      });
      m.bindPopup(function () { return App.popupHtml(ev); }, { maxWidth: 320, minWidth: 260 });
      m.bindTooltip(esc(ev.title), {
        direction: "right", className: "mk-label",
        permanent: permanentLabel(ev), opacity: 1
      });
      m.on("click", function () { App.activeId = ev.id; App.emit("active", ev.id); });
      layer.addLayer(m);
      markers[ev.id] = m;
    });
  };

  /* Перелетіти до події й відкрити її картку */
  App.focusEvent = function (id, opts) {
    var ev = App.byId[id];
    if (!ev) return;
    opts = opts || {};
    App.activeId = id;
    App.emit("active", id);
    // повзунок і кордони переходять на рік події
    if (!opts.keepYear && App.clampYear(ev.y) !== App.state.year) {
      App.set({ year: App.clampYear(ev.y) });
    } else {
      App.renderMarkers();
    }
    var go = function () {
      var m = markers[id];
      var z = Math.max(map.getZoom(), opts.zoom || 7);
      var target = L.latLng(ev.lat, ev.lng);
      if (opts.liftBy) target = map.unproject(map.project(target, z).add([0, opts.liftBy]), z);
      map.stop();
      // плавно — лише якщо точка поруч (вже в полі зору й масштаб той самий);
      // далекий переліт «flyTo» вантажить плитки на всіх проміжних масштабах і лишає чорні діри
      var near = z === map.getZoom() && map.getBounds().pad(-0.1).contains(target);
      var delay;
      if (near) { map.panTo(target, { animate: true, duration: 0.5 }); delay = 560; }
      else { map.setView(target, z, { animate: false }); delay = 120; }
      if (m && !opts.noPopup) setTimeout(function () {
        if (!markers[id] || App.activeId !== id) return;
        // якщо маркер захований у кластері — розкриваємо його й тоді відкриваємо картку
        layer.zoomToShowLayer(markers[id], function () { if (App.activeId === id) markers[id].openPopup(); });
      }, delay);
    };
    // маркер міг щойно перемалюватись — даємо кадр на оновлення
    requestAnimationFrame(go);
  };

  // підписи залежать від масштабу: перемальовуємо лише при переході через поріг 8
  var closeZoom = map.getZoom() >= 8;
  map.on("zoomend", function () {
    var now = map.getZoom() >= 8;
    if (now !== closeZoom) { closeZoom = now; App.renderMarkers(); }
  });

  /* Клік по карті передаємо модулю «Додати» */
  map.on("click", function (e) { App.emit("mapclick", e.latlng); });
})();
