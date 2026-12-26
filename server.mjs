import { mkdirSync } from "node:fs";
import { join, isAbsolute, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { makeServer } from "./app.mjs";

const port = Number(process.env.PORT || 3210);
const origin = process.env.PAW_ORIGIN || "http://127.0.0.1:" + port;
const key = process.env.RESEND_API_KEY;
const from = process.env.PAW_FROM;
if (!!key !== !!from || (key && !origin.startsWith("https://"))) {
  throw new Error(
    "Gerçek giriş için HTTPS PAW_ORIGIN, RESEND_API_KEY ve PAW_FROM birlikte gereklidir.",
  );
}
async function deliver(email, code) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [email],
      subject: "PawSchedule eğitmen girişi",
      text:
        "Giriş kodun: " +
        code +
        "\nBu kod 10 dakika geçerlidir. Kimseyle paylaşma. Kodu sen istemediysen bu iletiyi yok say.",
    }),
  });
  if (!response.ok) throw new Error("E-posta gönderilemedi");
}
process.umask(0o077);
const directory = process.env.PAW_DATA;
if (key) {
  const root = fileURLToPath(new URL(".", import.meta.url));
  const rel = directory && relative(root, directory);
  if (
    !directory ||
    !isAbsolute(directory) ||
    !rel ||
    !(rel.startsWith(".." + sep) || isAbsolute(rel))
  ) {
    throw new Error("PAW_DATA, proje dışında ve mutlak bir dizin olmalıdır.");
  }
}
if (key) mkdirSync(directory, { recursive: true, mode: 0o700 });
makeServer({
  origin,
  file: key ? join(directory, "paw.sqlite") : ":memory:",
  deliver: key ? deliver : null,
}).listen(port, "127.0.0.1", () =>
  console.log(origin + "/panel", key ? "" : "(E-posta kapalı)"),
);
