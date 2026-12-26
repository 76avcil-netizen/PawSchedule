import { readFileSync } from "node:fs";
const read = (name) => readFileSync(new URL(name, import.meta.url));
const types = {
  css: "text/css",
  svg: "image/svg+xml",
  woff2: "font/woff2",
  js: "text/javascript",
  html: "text/html",
};
export function assets(enabled) {
  const files = new Map();
  for (const name of [
    "style.css",
    "dog.svg",
    "favicon.svg",
    "script.js",
    "panel.js",
    "calendar.js",
    "manrope-latin-ext-wght-normal.woff2",
    "manrope-latin-wght-normal.woff2",
  ]) {
    files.set("/" + name, [types[name.split(".").pop()], read(name)]);
  }
  const index = read("index.html").toString();
  const home = [
    types.html,
    index.replace(
      'href="#waitlist">Erken erişim</a>',
      'href="/panel">Eğitmen girişi</a>',
    ),
  ];
  files.set("/", home);
  files.set("/index.html", home);
  const fragment = (key) => {
    const parts = index.split("<!-- " + key + " -->");
    if (parts.length !== 3) throw new Error(key);
    return parts[1];
  };
  files.set("/panel", [
    types.html,
    read("panel.html")
      .toString()
      .replace("<!-- calendar -->", fragment("calendar"))
      .replace("<!-- editor -->", fragment("editor"))
      .replace("Örnek seans takvimi", "Kişisel seans takvimi")
      .replace(">Demo<", ">Özel<")
      .replace(
        /Demo yenilendiğinde[\s\S]*?kullan\./,
        "Seanslar eğitmen hesabına kaydedilir.",
      )
      .replace(
        "<!-- availability -->",
        enabled
          ? ""
          : '<p id="offline">E-posta servisi henüz ayarlanmadı. Şimdilik ana sayfadaki örnek takvimi deneyebilirsin.</p>',
      ),
  ]);
  return files;
}
