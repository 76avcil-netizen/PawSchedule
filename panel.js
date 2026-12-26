const cloud = document.body.dataset.cloud === "true";
const get = (id) => document.getElementById(id);
let binding = "",
  version = 0;
const channel =
  typeof BroadcastChannel === "function"
    ? new BroadcastChannel("paw-session")
    : null;
const notice = get("notice");
const calendar = initCalendar(save);
const problem = document.createElement("small");
problem.setAttribute("role", "alert");
get("editor").prepend(problem);
document.querySelector("dialog").onclose = () => (problem.textContent = "");
const request = get("request"),
  verify = get("verify");
let expires = 0,
  expiryTimer;
function lockIfExpired() {
  if (binding && expires && Date.now() >= expires)
    signIn("Oturum süren doldu. Tekrar giriş yap.");
}
document.addEventListener("visibilitychange", lockIfExpired);
function startTimer(deadline) {
  clearTimeout(expiryTimer);
  expires = deadline;
  expiryTimer = setTimeout(lockIfExpired, Math.max(0, deadline - Date.now()));
}
async function api(path, method = "GET", body) {
  const stamp = version,
    started = Date.now();
  const res = await fetch(
    cloud ? "/api/paw?op=" + encodeURIComponent(path) : "/api/" + path,
    {
      method,
      mode: "same-origin",
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      headers: {
        "X-Paw": "1",
        "X-Paw-Binding": binding,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify(body),
    },
  );
  if (!res.ok) throw res.status;
  const data = await res.json();
  if (stamp === version && path.startsWith("appointments")) {
    const remaining = Number(res.headers.get("X-Paw-Remaining"));
    startTimer(started + remaining * 1000);
  }
  return data;
}
function reset() {
  clearTimeout(expiryTimer);
  expires = 0;
  version++;
  binding = "";
  get("private").hidden = true;
  get("logout").hidden = true;
  calendar.clear();
  request.reset();
  verify.reset();
  get("account").textContent =
    get("recipient").textContent =
    get("message").textContent =
      "";
  get("login").hidden = false;
  request.hidden = verify.hidden = true;
  notice.textContent = "";
}
function signIn(text = "") {
  reset();
  notice.textContent = text;
  request.hidden = false;
}
function changed() {
  signIn("Oturum değişti. Devam etmek için yeniden giriş yap.");
}
async function refresh() {
  const stamp = ++version;
  try {
    const me = await api("me");
    if (stamp !== version) return;
    if (binding && binding !== me.binding) return changed();
    binding = me.binding;
    const rows = await api("appointments");
    if (stamp !== version) return;
    get("account").textContent = me.email;
    calendar.load(rows);
    get("login").hidden = true;
    get("private").hidden = get("logout").hidden = false;
    verify.reset();
    request.reset();
    get("recipient").textContent = "";
  } catch (status) {
    if (stamp !== version) return;
    if (status === 401 && !binding) return signIn();
    if (status === 401 || status === 403) return changed();
    signIn("Takvim yüklenemedi. Bağlantını kontrol et ve sayfayı yenile.");
  }
}
async function save(id, body) {
  const stamp = version;
  problem.textContent = "Kaydediliyor…";
  try {
    const result = await api(
      "appointments" + (id ? "/" + id : ""),
      !id ? "POST" : body.day ? "PUT" : "DELETE",
      body,
    );
    if (stamp === version) return result;
  } catch (status) {
    if (stamp !== version) return;
    if (status === 401 || status === 403) return changed();
    if (status === 404 || status === 409) {
      document.querySelector("dialog").close();
      get("message").textContent =
        "Takvim değişti. Güncel saatleri kontrol edip tekrar dene.";
      return refresh();
    }
    problem.textContent =
      status === 400
        ? "Adı, tarihi ve saati kontrol et."
        : "İşlem doğrulanamadı. Bağlantını kontrol edip sayfayı yenile.";
  }
}
function onForm(form, action) {
  form.onsubmit = async (event) => {
    event.preventDefault();
    const stamp = version;
    const controls = [...form.elements];
    if (controls[0].disabled) return;
    controls.forEach((el) => (el.disabled = true));
    try {
      await action(stamp);
    } catch (status) {
      if (stamp !== version) return;
      notice.textContent =
        status === 401
          ? "Kod geçersiz veya süresi dolmuş. Kodu kontrol et ya da yeni bir kod iste."
          : status === 429
            ? "Çok sık deneme yaptın. Lütfen biraz bekle."
            : status === 400
              ? "E-posta adresini ve kod biçimini kontrol et."
              : "Giriş tamamlanamadı. Lütfen daha sonra tekrar dene.";
    } finally {
      controls.forEach((el) => (el.disabled = false));
    }
  };
}
onForm(request, async (stamp) => {
  const email = get("address").value.trim();
  notice.textContent = cloud ? "Bağlantı gönderiliyor…" : "Kod gönderiliyor…";
  await api("code", "POST", { email });
  if (stamp !== version) return;
  get("recipient").textContent = email;
  request.hidden = true;
  verify.hidden = false;
  notice.textContent = "";
  if (!cloud) get("code").focus();
});
if (!cloud)
  onForm(verify, async (stamp) => {
    notice.textContent = "Kod doğrulanıyor…";
    await api("verify", "POST", { code: get("code").value });
    if (stamp !== version) return;
    channel?.postMessage("change");
    await refresh();
  });
get("back").onclick = () => {
  verify.reset();
  verify.hidden = true;
  request.hidden = false;
  notice.textContent = cloud
    ? "Yeni bağlantı istemek için bir dakika bekle."
    : "Yeni kod için son talepten sonra en az bir dakika bekle.";
};
get("logout").onclick = async () => {
  const stamp = version;
  get("private").hidden = true;
  get("account").textContent = "";
  get("logout").disabled = true;
  calendar.clear();
  try {
    await api("logout", "POST", {});
    channel?.postMessage("change");
    signIn("Oturum kapatıldı.");
  } catch (status) {
    if (stamp !== version) return;
    if (status === 401 || status === 403) return changed();
    get("login").hidden = false;
    request.hidden = verify.hidden = true;
    notice.textContent =
      "Çıkış doğrulanamadı. Bağlantını kontrol edip tekrar çıkış yap.";
  } finally {
    get("logout").disabled = false;
  }
};
if (channel) channel.onmessage = changed;
window.addEventListener("pagehide", reset);
window.addEventListener("pageshow", (event) => {
  if (event.persisted && !get("offline")) refresh();
});
async function start() {
  if (get("offline")) return;
  const query = new URLSearchParams(location.search);
  if (
    cloud &&
    (query.has("code") ||
      query.has("error") ||
      location.hash.includes("error="))
  ) {
    history.replaceState(null, "", "/panel");
    notice.textContent = "Bağlantı doğrulanıyor…";
    try {
      if (!query.has("code")) throw new Error();
      await api("verify", "POST", { code: query.get("code") });
      channel?.postMessage("change");
    } catch {
      signIn(
        "Bağlantı geçersiz veya süresi dolmuş. Yeni bağlantıyı isteği yaptığın tarayıcıda aç.",
      );
      return;
    }
  }
  await refresh();
}
start();
