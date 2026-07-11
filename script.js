// PawSchedule — waitlist form (Formspree AJAX) + demo counter
(function () {
  var form = document.getElementById("waitlist-form");
  var status = document.getElementById("form-status");

  if (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var data = new FormData(form);
      status.textContent = "Gönderiliyor...";
      status.className = "status";
      fetch(form.action, {
        method: "POST",
        body: data,
        headers: { Accept: "application/json" },
      })
        .then(function (res) {
          if (res.ok) {
            form.reset();
            status.textContent = "Listedesin! ✅ Erken erişim açılınca haber veririz.";
            status.className = "status ok";
          } else {
            status.textContent = "Bir şey ters gitti, tekrar dene.";
            status.className = "status err";
          }
        })
        .catch(function () {
          status.textContent = "Bağlantı hatası, tekrar dene.";
          status.className = "status err";
        });
    });
  }

  // Demo: local counter (gerçek sayaç backend ile değişecek)
  var counter = document.getElementById("counter");
  if (counter) {
    var n = 37; // placeholder — backend'den gelecek
    var el = counter;
    var cur = 0;
    var t = setInterval(function () {
      cur += Math.ceil((n - cur) / 4);
      if (cur >= n) { cur = n; clearInterval(t); }
      el.textContent = cur;
    }, 90);
  }
})();
