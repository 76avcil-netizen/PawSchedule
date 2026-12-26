import { isIP } from "node:net";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import {
  check,
  Failure,
  createStore,
  CODE_SECONDS,
  SESSION_SECONDS,
} from "./store.mjs";

const read = (name) => readFileSync(new URL(name, import.meta.url));
const types = {
  css: "text/css",
  svg: "image/svg+xml",
  woff2: "font/woff2",
  js: "text/javascript",
  html: "text/html",
};
function assets(enabled) {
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
function cookie(req, name) {
  const pair = (req.headers.cookie || "")
    .split(/;\s*/)
    .find((x) => x.startsWith(name + "="));
  const value = pair?.slice(name.length + 1);
  return /^[\w-]{43}$/.test(value || "") ? value : "";
}
async function json(req) {
  check(req.headers["content-type"]?.split(";")[0] === "application/json", 415);
  const buffers = [];
  let n = 0;
  for await (const buf of req) {
    n += buf.length;
    check(n <= 2048, 413);
    buffers.push(buf);
  }
  let data;
  try {
    data = JSON.parse(Buffer.concat(buffers).toString());
  } catch {
    throw new Failure(400);
  }
  check(data && typeof data === "object" && !Array.isArray(data));
  return data;
}
function address(value) {
  check(typeof value === "string" && value.length <= 254);
  const [local, domain, ...extra] = value.trim().split("@");
  check(
    !extra.length &&
      /^[a-zA-Z0-9_+%-]+(?:\.[a-zA-Z0-9_+%-]+)*$/.test(local) &&
      local.length <= 64 &&
      domain &&
      /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/.test(
        domain,
      ),
  );
  return local + "@" + domain.toLowerCase();
}

export function makeServer({ origin, file, deliver, clock }) {
  const url = new URL(origin);
  const secure = url.protocol === "https:";
  check(
    url.origin === origin &&
      (secure || (url.protocol === "http:" && url.hostname === "127.0.0.1")),
  );
  const prefix = secure ? "__Host-paw-" : "paw-local-";
  const sid = prefix + "session",
    challenge = prefix + "challenge";
  const set = (name, value, seconds) =>
    name +
    "=" +
    value +
    "; Max-Age=" +
    seconds +
    "; HttpOnly; SameSite=Strict; Path=/" +
    (secure ? "; Secure" : "");
  const files = assets(!!deliver);
  const store = createStore(file, clock);
  const server = createServer(
    { requestTimeout: 15000, headersTimeout: 10000 },
    async (req, res) => {
      const path = req.url,
        method = req.method;
      const panel = path === "/panel" || path.startsWith("/api/");
      const forms = panel ? "" : " https://formspree.io";
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'" +
          forms +
          "; form-action 'self'" +
          forms +
          "; base-uri 'none'; frame-ancestors 'none'",
      );
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      res.setHeader("Cache-Control", "no-store");
      if (secure)
        res.setHeader("Strict-Transport-Security", "max-age=31536000");
      const send = (status, body = {}) => {
        res.writeHead(status, {
          "Content-Type": "application/json; charset=utf-8",
        });
        res.end(JSON.stringify(body));
      };
      try {
        check(req.headers.host === url.host, 403);
        if (method === "GET" && files.has(path)) {
          const [type, data] = files.get(path);
          res.writeHead(200, {
            "Content-Type":
              type + (type.startsWith("text/") ? "; charset=utf-8" : ""),
          });
          return res.end(data);
        }
        check(path.startsWith("/api/"), 404);
        check(deliver, 503);
        check(
          req.headers["x-paw"] === "1" &&
            (!req.headers.origin || req.headers.origin === origin),
          403,
        );
        if (method !== "GET") check(req.headers.origin === origin, 403);
        const data = method === "GET" ? {} : await json(req);
        const token = cookie(req, sid),
          pending = cookie(req, challenge);
        // A TLS proxy may supply a single trusted address. Never parse X-Forwarded-For.
        const ip =
          secure && isIP(req.headers["x-paw-client-ip"] || "")
            ? req.headers["x-paw-client-ip"]
            : req.socket.remoteAddress;
        if (path === "/api/code" && method === "POST") {
          const email = address(data.email);
          const issued = store.issue(email, ip);
          try {
            await deliver(email, issued.code);
          } catch {
            store.cancel(issued.token);
            throw new Failure(503);
          }
          res.setHeader(
            "Set-Cookie",
            set(challenge, issued.token, CODE_SECONDS),
          );
          return send(202);
        }
        if (path === "/api/verify" && method === "POST") {
          check(typeof data.code === "string" && /^\d{8}$/.test(data.code));
          const session = store.verify(pending, data.code, token, ip);
          res.setHeader("Set-Cookie", [
            set(challenge, "", 0),
            set(sid, session, SESSION_SECONDS),
          ]);
          return send(200);
        }
        const user = store.current(token);
        res.setHeader("X-Paw-Remaining", String(user.remaining));
        if (path === "/api/me" && method === "GET")
          return send(200, { email: user.email, binding: user.binding });
        // Reject requests from a tab opened under a previous session.
        check(req.headers["x-paw-binding"] === user.binding, 403);
        if (path === "/api/logout" && method === "POST") {
          store.logout(token);
          store.cancel(pending);
          res.setHeader("Set-Cookie", [set(sid, "", 0), set(challenge, "", 0)]);
          return send(200);
        }
        const route = /^\/api\/appointments(?:\/([a-f0-9-]{36}))?$/.exec(path);
        check(route, 404);
        const id = route[1];
        if (method === "GET" && !id) return send(200, store.list(user.id));
        if ((method === "POST" && !id) || (method === "PUT" && id)) {
          check(Object.keys(data).sort().join(",") === "day,dog,lesson,time");
          store.save(user.id, id, data);
        } else if (method === "DELETE" && id) {
          store.remove(user.id, id);
        } else throw new Failure(404);
        return send(200, store.list(user.id));
      } catch (error) {
        if (!(error instanceof Failure))
          console.error("İstek işlenemedi.", error.code || "INTERNAL");
        send(error instanceof Failure ? error.status : 500);
      }
    },
  );
  server.on("close", () => store.close());
  return server;
}
