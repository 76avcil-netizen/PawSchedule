import { test } from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { once } from "node:events";
import { makeServer } from "../app.mjs";

const sample = {
  day: "2027-01-05",
  time: "10:00",
  dog: "Luna",
  lesson: "Temel itaat",
};
async function setup(t, options = {}) {
  const mailbox = new Map();
  let time = 100;
  const origin = "https://paw.example";
  const server = makeServer({
    origin,
    file: ":memory:",
    clock: () => time,
    deliver: (address, code) => mailbox.set(address, code),
    ...options,
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  function client() {
    const cookies = new Map();
    const browser = { cookies, binding: "" };
    async function call(
      path,
      method = "GET",
      data,
      expected = 200,
      extra = {},
    ) {
      const headers = {
        host: "paw.example",
        origin,
        "X-Paw": "1",
        "X-Paw-Binding": browser.binding,
        cookie: [...cookies].map(([key, v]) => key + "=" + v).join("; "),
        "content-type": "application/json",
        ...extra,
      };
      if (data)
        headers["Content-Length"] = Buffer.byteLength(JSON.stringify(data));
      const response = await new Promise((resolve, reject) => {
        const req = request(
          {
            hostname: "127.0.0.1",
            port: server.address().port,
            path,
            method,
            headers,
          },
          (res) => {
            let text = "";
            res.on("data", (chunk) => (text += chunk));
            res.on("end", () => resolve({ res, text }));
          },
        );
        req.on("error", reject);
        req.end(JSON.stringify(data));
      });
      const { res, text } = response;
      assert.equal(
        res.statusCode,
        expected,
        method + " " + path + " " + res.statusCode,
      );
      assert.equal(res.headers["cache-control"], "no-store");
      for (const entry of res.headers["set-cookie"] || []) {
        assert.match(entry, /^__Host-paw-/);
        for (const flag of ["HttpOnly", "SameSite=Strict", "Secure", "Path=/"])
          assert.ok(entry.includes(flag));
        const [name, value] = entry.split(";")[0].split("=");
        cookies.set(name, value);
      }
      if (!path.startsWith("/api/")) return text;
      if (expected >= 400) assert.equal(text, "{}");
      return JSON.parse(text);
    }
    async function login(email) {
      assert.deepEqual(await call("/api/code", "POST", { email }, 202), {});
      const code = mailbox.get(email);
      assert.match(code, /^\d{8}$/);
      await call("/api/verify", "POST", { code });
      const me = await call("/api/me");
      assert.equal(me.email, email);
      browser.binding = me.binding;
    }
    return Object.assign(browser, { call, login });
  }
  return { client, mailbox, advance: (seconds) => (time += seconds) };
}
const path = "/api/appointments";
test("İki eğitmenin okuma, ekleme, güncelleme ve silme yetkileri ayrıdır", async (t) => {
  const { client } = await setup(t);
  const a = client(),
    b = client();
  await a.login("a@example.org");
  await b.login("b@example.org");
  const [record] = await a.call(path, "POST", sample);
  assert.deepEqual(await b.call(path), []);
  const other = { ...sample, dog: "Max" };
  const [second] = await b.call(path, "POST", other);
  assert.deepEqual(second, { ...other, id: second.id });
  await b.call(
    path + "/" + record.id,
    "PUT",
    { ...sample, time: "11:00" },
    404,
  );
  await b.call(path + "/" + record.id, "DELETE", {}, 404);
  await b.call(path, "POST", { ...sample, owner: "a" }, 400);
  assert.deepEqual(await a.call(path), [record]);
  await a.call(path, "POST", sample, 409);
  await a.call(path + "/" + record.id, "PUT", { ...sample, time: "12:00" });
  assert.equal((await a.call(path))[0].time, "12:00");
  assert.deepEqual(await a.call(path + "/" + record.id, "DELETE", {}), []);
  assert.deepEqual(await b.call(path), [second]);
});
test("Oturum, istek kaynağı ve sekme kontrolü", async (t) => {
  const { client } = await setup(t);
  const c = client();
  await c.call(path, "GET", undefined, 401);
  await c.call(path, "POST", sample, 401);
  await c.login("a@example.org");
  await c.call(path, "POST", sample, 403, { origin: "https://other.example" });
  await c.call(path, "POST", sample, 403, { "X-Paw-Binding": "old" });
  await c.call(path, "POST", { ...sample, day: "2027-02-31" }, 400);
  assert.deepEqual(await c.call(path), []);
  const old = new Map(c.cookies);
  await c.call("/api/logout", "POST", {});
  for (const [k, v] of old) c.cookies.set(k, v);
  await c.call(path, "GET", undefined, 401);
});
test("Kod yalnızca isteğin yapıldığı tarayıcıda ve tek sefer geçerli", async (t) => {
  const { client, mailbox } = await setup(t);
  const a = client(),
    b = client(),
    email = "a@example.org";
  await a.call("/api/code", "POST", { email }, 202);
  const code = mailbox.get(email);
  const prev = new Map(a.cookies);
  await b.call("/api/verify", "POST", { code }, 401);
  await a.call("/api/verify", "POST", { code });
  for (const [k, v] of prev) a.cookies.set(k, v);
  await a.call("/api/verify", "POST", { code }, 401);
});
test("Kod süresi, tekrar gönderim ve deneme sınırı", async (t) => {
  const { client, mailbox, advance } = await setup(t);
  const c = client();
  const email = "a@example.org";
  await c.call("/api/code", "POST", { email }, 202);
  await c.call("/api/code", "POST", { email }, 429);
  advance(600);
  await c.call("/api/verify", "POST", { code: mailbox.get(email) }, 401);
  await c.call("/api/code", "POST", { email }, 202);
  const code = mailbox.get(email);
  const wrong = code === "00000000" ? "11111111" : "00000000";
  for (let i = 0; i < 5; i++)
    await c.call("/api/verify", "POST", { code: wrong }, 401);
  await c.call("/api/verify", "POST", { code }, 401);
});
test("Oturum 30 dakika boşta kalınca veya 8 saat sonra biter", async (t) => {
  const { client, advance } = await setup(t);
  const c = client();
  await c.login("a@example.org");
  advance(1800);
  await c.call(path, "GET", undefined, 401);
  await c.login("a@example.org");
  for (let i = 1; i < 24; i++) {
    advance(1200);
    await c.call(path);
  }
  advance(1200);
  await c.call(path, "GET", undefined, 401);
});
test("E-posta servisi kapalıyken giriş yapılmaz, demo çalışır", async (t) => {
  const { client } = await setup(t, { deliver: null });
  const c = client();
  await c.call("/api/code", "POST", { email: "a@example.org" }, 503);
  const panel = await c.call("/panel");
  assert.match(panel, /id="offline"/);
  assert.match(panel, /Seanslar eğitmen hesabına/);
  assert.doesNotMatch(panel, /formspree|>Demo</);
  assert.match(await c.call("/"), /Eğitmen girişi/);
});
