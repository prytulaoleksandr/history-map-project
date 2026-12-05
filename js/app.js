/* ==========================================================
   app.js — запуск: з’єднує модулі між собою.
   Будь-яка зміна стану (App.set) → оновлюються маркери,
   список, кордони й стрічка часу.
   ========================================================== */
(function () {
  "use strict";
  var App = window.App;

  App.on("change", function (patch) {
    App.renderMarkers();
    App.renderSidebar(patch);
    App.updateBorders(App.state.year);
  });

  App.on("borders:error", function () {
    App.$("legendBody").innerHTML = '<p class="lg-note">Не вдалося завантажити файл кордонів. Перевірте, що папка <b>data/borders</b> лежить поруч з index.html.</p>';
  });

  // Старт
  App.initTimeline();
  App.renderMarkers();
  App.renderSidebar();
  App.updateBorders(App.state.year);
  App.renderSettlements();
})();
