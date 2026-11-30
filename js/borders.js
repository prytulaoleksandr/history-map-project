/* ==========================================================
   borders.js — історичні кордони, що змінюються разом із роком.
   Базові мапи: data/borders/borders_XXXX.js (завантажуються за потреби).
   Українські утворення, яких немає на базових мапах: data/borders/ukrainian-states.js
   ========================================================== */
(function () {
  "use strict";
  var App = window.App, map = App.map, esc = App.esc;

  /* [рік мапи, з якого року її показувати] — межі підібрано під ключові зміни кордонів
     (напр., мапу 1783 р. показуємо від першого поділу Речі Посполитої 1772 р.) */
  var SNAPS = [
    [800, -Infinity], [900, 880], [1000, 960], [1100, 1060], [1200, 1150], [1279, 1240], [1300, 1290],
    [1400, 1362], [1492, 1450], [1500, 1496], [1530, 1515], [1600, 1569], [1650, 1640], [1700, 1686],
    [1715, 1709], [1783, 1772], [1800, 1793], [1815, 1812], [1880, 1850], [1914, 1900], [1920, 1917],
    [1930, 1922], [1938, 1934], [1945, 1944], [1960, 1954], [1994, 1991]
  ];

  App.snapFor = function (year) {
    var s = SNAPS[0][0];
    for (var i = 0; i < SNAPS.length; i++) if (SNAPS[i][1] <= year) s = SNAPS[i][0];
    return s;
  };

  /* ---------- Кольори ---------- */
  function hash(str) { var h = 0; for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0; return Math.abs(h); }
  function shade(hex, name) {
    var r = parseInt(hex.substr(1, 2), 16) / 255, g = parseInt(hex.substr(3, 2), 16) / 255, b = parseInt(hex.substr(5, 2), 16) / 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b), h = 0, s = 0, l = (max + min) / 2, d = max - min;
    if (d) {
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h *= 60;
    }
    var shift = (hash(name) % 5 - 2) * 0.05; // невеликий зсув яскравості, щоб сусіди однієї «родини» розрізнялись
    return "hsl(" + Math.round(h) + "," + Math.round(s * 100) + "%," + Math.round(Math.max(0.25, Math.min(0.72, l + shift)) * 100) + "%)";
  }
  function colorOf(p) { return shade(FAMILY_COLORS[p.f] || FAMILY_COLORS.other, p.n); }

  /* ---------- Шари ---------- */
  var baseLayer = null, overlayLayer = null, labelLayer = L.layerGroup().addTo(map);
  var current = { snap: null, overlayKey: "" };
  window.BORDERS_DATA = window.BORDERS_DATA || {};

  function loadSnap(snap, cb) {
    if (BORDERS_DATA[snap]) return cb(BORDERS_DATA[snap]);
    var s = document.createElement("script");
    s.src = "data/borders/borders_" + snap + ".js";
    s.onload = function () { cb(BORDERS_DATA[snap] || null); };
    s.onerror = function () { cb(null); };
    document.head.appendChild(s);
  }

  function labelIcon(name, area, cls) {
    var size = area > 40 ? "lg" : area > 8 ? "md" : "sm";
    return L.divIcon({ className: "", html: '<span class="state-label ' + size + " " + (cls || "") + '">' + esc(name) + "</span>", iconSize: [0, 0] });
  }

  function drawLabels(baseData, overlays) {
    labelLayer.clearLayers();
    if (baseData) baseData.features.forEach(function (f) {
      var p = f.properties;
      if (p.a < 1.2) return;
      // не дублюємо підпис, якщо поруч уже є підпис українського утворення
      var near = overlays.some(function (o) {
        return Math.abs(o.properties.lp[0] - p.lp[0]) < 1.4 && Math.abs(o.properties.lp[1] - p.lp[1]) < 2.2;
      });
      if (near && p.f === "ua") return;
      L.marker(p.lp, { icon: labelIcon(p.n, p.a), pane: "stateLabels", interactive: false, keyboard: false }).addTo(labelLayer);
    });
    overlays.forEach(function (f) {
      var p = f.properties;
      L.marker(p.lp, { icon: labelIcon(p.n, 9, "ua"), pane: "stateLabels", interactive: false, keyboard: false }).addTo(labelLayer);
    });
  }

  function activeOverlays(year) {
    return (window.UA_OVERLAYS ? UA_OVERLAYS.features : []).filter(function (f) {
      return year >= f.properties.from && year <= f.properties.to;
    });
  }

  function clearAll() {
    if (baseLayer) map.removeLayer(baseLayer);
    if (overlayLayer) map.removeLayer(overlayLayer);
    baseLayer = overlayLayer = null;
    labelLayer.clearLayers();
    current = { snap: null, overlayKey: "" };
  }

  App.updateBorders = function (year) {
    // для найдавніших часів держав із чіткими кордонами на цих землях ще немає
    if (year < 700) {
      clearAll();
      App.emit("borders", { snap: null, overlays: [] });
      App.$("legendTitle").textContent = "Кордони";
      App.$("legendBody").innerHTML = '<p class="lg-note">Для найдавніших часів кордони держав не показуються — дивіться розташування культур і поселень на маркерах.</p>';
      return;
    }
    var snap = App.snapFor(year);
    var overlays = activeOverlays(year);
    var oKey = overlays.map(function (f) { return f.properties.n + f.properties.from; }).join("|");
    App.emit("borders", { snap: snap, overlays: overlays });
    if (snap === current.snap && oKey === current.overlayKey) return;

    var snapChanged = snap !== current.snap;
    current.snap = snap; current.overlayKey = oKey;

    // українські утворення поверх
    if (overlayLayer) map.removeLayer(overlayLayer);
    overlayLayer = L.geoJSON({ type: "FeatureCollection", features: overlays }, {
      pane: "overlays",
      style: function () {
        return { color: FAMILY_COLORS.ua, weight: 2.2, dashArray: "6 4", fillColor: FAMILY_COLORS.ua, fillOpacity: 0.32, opacity: 0.95 };
      },
      onEachFeature: function (f, l) {
        l.bindTooltip("<b>" + esc(f.properties.n) + "</b><br>" + f.properties.from + "–" + f.properties.to + "<br><span class='tt-note'>" + esc(f.properties.note) + "</span>", { sticky: true, className: "state-tt" });
      }
    }).addTo(map);

    if (!snapChanged) { drawLabels(BORDERS_DATA[snap], overlays); renderLegend(); return; }

    loadSnap(snap, function (data) {
      if (current.snap !== snap) return; // користувач уже пересунув повзунок далі
      if (baseLayer) map.removeLayer(baseLayer);
      baseLayer = null;
      if (!data) { App.emit("borders:error", snap); drawLabels(null, overlays); renderLegend(); return; }
      baseLayer = L.geoJSON(data, {
        pane: "borders",
        style: function (f) {
          var c = colorOf(f.properties);
          return { color: c, weight: 1, opacity: 0.75, fillColor: c, fillOpacity: f.properties.f === "ua" ? 0.34 : 0.2 };
        },
        onEachFeature: function (f, l) {
          l.bindTooltip(esc(f.properties.n), { sticky: true, className: "state-tt" });
          l.on("mouseover", function () { l.setStyle({ fillOpacity: 0.38 }); });
          l.on("mouseout", function () { baseLayer && baseLayer.resetStyle(l); });
        }
      }).addTo(map);
      drawLabels(data, overlays);
      renderLegend();
    });
  };

  /* ---------- Легенда ---------- */
  function renderLegend() {
    if (!current.snap) return;
    var body = App.$("legendBody"), title = App.$("legendTitle");
    var data = BORDERS_DATA[current.snap];
    var year = App.state.year;
    title.textContent = "Кордони станом на ~" + current.snap + " р.";
    var bounds = map.getBounds();
    var html = "";
    activeOverlays(year).forEach(function (f) {
      html += '<div class="lg-row ua"><i style="background:' + FAMILY_COLORS.ua + '"></i><span>' + esc(f.properties.n) + "</span></div>";
    });
    if (data && baseLayer) {
      // держави, що реально видно на екрані: сортуємо за площею їхньої частини в полі зору
      var seen = [];
      baseLayer.eachLayer(function (l) {
        var lb = l.getBounds();
        if (!bounds.intersects(lb)) return;
        var s = Math.max(0, Math.min(lb.getNorth(), bounds.getNorth()) - Math.max(lb.getSouth(), bounds.getSouth())) *
                Math.max(0, Math.min(lb.getEast(), bounds.getEast()) - Math.max(lb.getWest(), bounds.getWest()));
        if (s > 0.3) seen.push({ p: l.feature.properties, s: s });
      });
      seen.sort(function (a, b) { return (b.p.f === "ua") - (a.p.f === "ua") || b.s - a.s; })
        .slice(0, 10)
        .forEach(function (x) {
          html += '<div class="lg-row"><i style="background:' + colorOf(x.p) + '"></i><span>' + esc(x.p.n) + "</span></div>";
        });
    }
    html += '<p class="lg-note">Кордони приблизні. Пунктиром — українські державні утворення, позначені схематично.</p>';
    body.innerHTML = html;
  }
  map.on("moveend", renderLegend);

  // на телефоні легенда спочатку згорнута, щоб не закривати карту
  if (window.innerWidth <= 900) {
    App.$("legend").classList.add("closed");
    App.$("legendToggle").setAttribute("aria-expanded", "false");
  }
  App.$("legendToggle").addEventListener("click", function () {
    var box = App.$("legend"), open = !box.classList.contains("closed");
    box.classList.toggle("closed", open);
    this.setAttribute("aria-expanded", String(!open));
  });
})();
