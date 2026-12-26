function initCalendar(persist) {
  const get = (id) => document.getElementById(id);
  let saving = false;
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
  const schedule = new Map();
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
      button.setAttribute(
        "aria-label",
        fullDate(date) + ", " + count + " seans",
      );
      button.setAttribute(
        "aria-pressed",
        date.getTime() === selected.getTime(),
      );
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
      sessions.append(element("p", "Seçilen gün için seans yok."));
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
    if (item)
      for (const key of ["dog", "lesson", "time"])
        fields[key].value = item[key];
    dialog.showModal();
  }

  async function update(item) {
    if (saving) return;
    if (persist) {
      saving = true;
      const day = [
        selected.getFullYear(),
        String(selected.getMonth() + 1).padStart(2, "0"),
        String(selected.getDate()).padStart(2, "0"),
      ].join("-");
      try {
        const data = await persist(editing?.id, item ? { ...item, day } : {});
        if (!data) return;
        load(data);
        dialog.close();
      } finally {
        saving = false;
      }
      return;
    }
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
    if (!saving && confirm("Bu seans silinsin mi?")) update();
  };
  get("add").onclick = () => openEditor();
  get("cancel").onclick = () => {
    if (!saving) dialog.close();
  };
  dialog.oncancel = (event) => {
    if (saving) event.preventDefault();
  };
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

  function load(rows) {
    schedule.clear();
    for (const row of rows) {
      const key = new Date(row.day + "T12:00:00").getTime();
      if (!schedule.has(key)) schedule.set(key, []);
      schedule.get(key).push(row);
    }
    render();
  }
  function clear() {
    schedule.clear();
    selected = dayAt(new Date(), 0);
    editing = null;
    dialog.close();
    editor.reset();
    sessions.replaceChildren();
    week.replaceChildren();
  }
  if (!persist) {
    for (const [date, events] of new Map([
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
    ]))
      schedule.set(date, events);
    render();
  }
  return { load, clear };
}
