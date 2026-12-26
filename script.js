const get = (id) => document.getElementById(id);
const waitlist = get("waitlist");
waitlist.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = waitlist.querySelector("button");
  if (button.disabled) return;
  const data = new FormData(waitlist);
  button.disabled = true;
  waitlist.elements.email.readOnly = true;
  const status = get("status");
  status.textContent = "Gönderiliyor…";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(waitlist.action, {
      method: "POST",
      body: data,
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (response.ok) {
      waitlist.reset();
      status.textContent =
        "Listedesin! Erken erişim açıldığında sana haber vereceğiz.";
    } else {
      status.textContent =
        "Kayıt alınamadı. Adresini kontrol edip tekrar dene.";
    }
  } catch {
    status.textContent =
      "Gönderim doğrulanamadı. Bağlantını kontrol edip tekrar dene.";
  } finally {
    clearTimeout(timer);
    button.disabled = false;
    waitlist.elements.email.readOnly = false;
  }
});

initCalendar();
