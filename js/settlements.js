/* ==========================================================
   settlements.js — міста, села й фортеці, що існували в обраному році.
   Видимість залежить від року (заснування/зникнення) і масштабу:
   далеко — лише головні міста, близько — і дрібні поселення.
   ========================================================== */
(function () {
  "use strict";
  var App = window.App, map = App.map, esc = App.esc;
  var on = true, shown = "";

  map.createPane("settlements").style.zIndex = 450;   // над кордонами, під маркерами подій
  var layer = L.layerGroup().addTo(map);

  function nameAt(s, year) {
    var n = s[0];
    if (typeof n === "string") return n;
    var res = n[0][1];
    for (var i = 0; i < n.length; i++) if (n[i][0] <= year) res = n[i][1];
    return res;
  }
  function maxRank(zoom) { return zoom < 5 ? 1 : zoom < 6.5 ? 2 : 3; }

  App.renderSettlements = function () {
    var year = App.state.year, zoom = map.getZoom(), rank = maxRank(zoom);
    var list = on ? SETTLEMENTS.filter(function (s) { return s[3] <= year && (!s[4] || s[4] >= year) && s[5] <= rank; }) : [];
    // не перемальовуємо, якщо видимий набір не змінився (повзунок рухається щоразу)
    var sig = list.map(function (s) { return nameAt(s, year) + s[1]; }).join("|");
    if (sig === shown) return;
    shown = sig;
    layer.clearLayers();
    list.forEach(function (s) {
      var name = nameAt(s, year);
      var icon = L.divIcon({
        className: "",
        html: '<span class="city r' + s[5] + '"><i></i><b>' + esc(name) + "</b></span>",
        iconSize: [0, 0]
      });
      var since = s[3] < 0 ? "заснований до н. е." : "з " + s[3] + " р.";
      L.marker([s[1], s[2]], { icon: icon, pane: "settlements", keyboard: false })
        .bindPopup('<div class="pop"><h3 class="pop-title">' + esc(name) + '</h3><p class="pop-meta">' + esc(since) + (s[4] ? ", до " + s[4] + " р." : "") +
          '</p><p class="pop-text">' + esc(s[6] || "") + "</p></div>", { maxWidth: 260 })
        .addTo(layer);
    });
  };

  App.on("change", App.renderSettlements);
  map.on("zoomend", App.renderSettlements);

  var btn = App.$("citiesToggle");
  btn.addEventListener("click", function () {
    on = !on;
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", String(on));
    shown = "";
    App.renderSettlements();
  });
})();
