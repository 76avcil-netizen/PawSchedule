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

// Local calendar dates avoid UTC shifts at midnight.
const dayAt = (date, offset) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset, 12);
const format = (date, options) => date.toLocaleDateString("tr-TR", options);
const fullDate = (date) =>
  format(date, {
    day: "numeric",
    month: "long",
    year: "numeric",
    weekday: "long",
  });
let selected = dayAt(new Date(), 0);
const schedule = new Map([
  [
    selected.getTime(),
    [
      { dog: "Luna", lesson: "Temel itaat", time: "09:00" },
      { dog: "Max", lesson: "Tasma eğitimi", time: "11:00" },
      { dog: "Badem", lesson: "Yavru eğitimi", time: "14:00" },
    ],
  ],
  [
    dayAt(selected, 1).getTime(),
    [{ dog: "Zeytin", lesson: "Sosyalleşme", time: "10:00" }],
  ],
]);
const entries = () => schedule.get(selected.getTime()) || [];
const times = Array.from(
  { length: 13 },
  (_, i) => String(i + 8).padStart(2, "0") + ":00",
);
const week = get("week");
const sessions = get("sessions");
const dialog = document.querySelector("dialog");
const editor = get("editor");
const fields = editor.elements;
let editing;

function element(tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}

function render() {
  get("date").textContent = fullDate(selected);
  week.replaceChildren();
  const monday = dayAt(selected, -((selected.getDay() + 6) % 7));
  for (let i = 0; i < 7; i++) {
    const date = dayAt(monday, i);
    const button = element("button", format(date, { weekday: "short" }));
    button.append(element("b", date.getDate()));
    const count = schedule.get(date.getTime())?.length || 0;
    button.setAttribute("aria-label", fullDate(date) + ", " + count + " seans");
    button.setAttribute("aria-pressed", date.getTime() === selected.getTime());
    if (count) button.className = "busy";
    button.onclick = () => {
      selected = date;
      render();
      week.children[i].focus({ preventScroll: true });
    };
    week.append(button);
  }
  sessions.replaceChildren();
  if (!entries().length)
    sessions.append(element("p", "Bu gün için seans yok."));
  for (const item of entries()) {
    const row = element("button", "");
    const icon = element("span", "");
    icon.className = "avatar color" + (item.dog.charCodeAt(0) % 3);
    const description = element("span", "");
    description.append(element("b", item.dog), element("small", item.lesson));
    row.append(
      element("time", item.time),
      icon,
      description,
      element("span", "›"),
    );
    row.onclick = () => openEditor(item);
    sessions.append(row);
  }
  get("add").disabled = entries().length === times.length;
  get("add").textContent = get("add").disabled
    ? "Tüm saatler dolu"
    : "＋ Seans ekle";
}

function openEditor(item) {
  editing = item;
  get("title").textContent = item ? "Seansı düzenle" : "Seans ekle";
  get("day").textContent = fullDate(selected);
  get("remove").hidden = !item;
  editor.reset();
  fields.time.replaceChildren();
  for (const time of times) {
    if (!entries().some((entry) => entry !== item && entry.time === time)) {
      fields.time.add(new Option(time, time));
    }
  }
  if (item) for (const key of Object.keys(item)) fields[key].value = item[key];
  dialog.showModal();
}

function update(item) {
  const list = entries().filter((entry) => entry !== editing);
  if (item) list.push(item);
  schedule.set(
    selected.getTime(),
    list.sort((a, b) => a.time.localeCompare(b.time)),
  );
  dialog.close();
  render();
  week.querySelector("[aria-pressed=true]").focus({ preventScroll: true });
}

editor.onsubmit = (event) => {
  event.preventDefault();
  update({
    dog: fields.dog.value.trim(),
    lesson: fields.lesson.value,
    time: fields.time.value,
  });
};
get("remove").onclick = () => {
  if (confirm("Bu örnek seans silinsin mi?")) update();
};
get("add").onclick = () => openEditor();
get("cancel").onclick = () => dialog.close();
get("prev").onclick = () => {
  selected = dayAt(selected, -7);
  render();
};
get("next").onclick = () => {
  selected = dayAt(selected, 7);
  render();
};
get("today").onclick = () => {
  selected = dayAt(new Date(), 0);
  render();
};
render();
