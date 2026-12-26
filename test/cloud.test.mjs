import { test } from "node:test";
import assert from "node:assert/strict";
import { handle } from "../api/paw.js";
import { randomUUID } from "node:crypto";

const origin = "https://paw.local";
const env = {
  VERCEL_URL: "paw.local",
  SUPABASE_URL: "http://127.0.0.1:57321",
  SUPABASE_PUBLISHABLE_KEY: process.env.LOCAL_PAW_KEY,
};
const inbox = "http://127.0.0.1:57324/api/v1/";
function browser() {
  const cookies = new Map();
  let binding = "";
  async function call(op, method = "GET", data, expected = 200) {
    const res = await handle(
      new Request(origin + "/api/paw?op=" + op, {
        method,
        body: JSON.stringify(data),
        headers: {
          origin,
          "x-paw": "1",
          "content-type": "application/json",
          "x-paw-binding": binding,
          cookie: [...cookies].map((x) => x.join("=")).join("; "),
        },
      }),
      env,
    );
    assert.equal(res.status, expected, op + " " + res.status);
    for (const s of res.headers.getSetCookie()) {
      assert.match(s, /HttpOnly; Secure; SameSite=Strict; Path=\//);
      const [key, v] = s.split(";")[0].split("=");
      cookies.set(key, v);
    }
    return res.json();
  }
  async function login() {
    const email = randomUUID() + "@example.org";
    await call("code", "POST", { email }, 202);
    let message;
    for (let tries = 0; tries < 20 && !message; tries++) {
      const list = await (await fetch(inbox + "messages")).json();
      message = list.messages.find((m) =>
        m.To.some((x) => x.Address === email),
      );
      if (!message) await new Promise((r) => setTimeout(r, 200));
    }
    assert.ok(message, "Mailpit");
    const msg = await (await fetch(inbox + "message/" + message.ID)).json();
    const link = msg.HTML.match(
      /href="([^"]*\/verify\?[^"]*)"/,
    )?.[1]?.replaceAll("&amp;", "&");
    assert.ok(
      link && link.startsWith("http://127.0.0.1:57321/"),
      "Local mail link",
    );
    const response = await fetch(link, { redirect: "manual" });
    const code = new URL(response.headers.get("location")).searchParams.get(
      "code",
    );
    assert.ok(code, "PKCE callback");
    await browser().call("verify", "POST", { code }, 401);
    await call("verify", "POST", { code });
    const user = await call("me");
    binding = user.binding;
    assert.equal(user.email, email);
  }
  return { call, login, cookies };
}
test(
  "Supabase + Mailpit: iki gerçek yerel oturum ve RLS",
  { skip: !env.SUPABASE_PUBLISHABLE_KEY },
  async () => {
    const a = browser(),
      b = browser();
    const op = "appointments";
    await a.call(op, "GET", undefined, 401);
    await a.login();
    await b.login();
    const record = {
      dog: "Luna",
      day: "2027-03-20",
      time: "12:00",
      lesson: "Temel itaat",
    };
    const [mine] = await a.call(op, "POST", record);
    assert.deepEqual(await b.call(op), []);
    const [other] = await b.call(op, "POST", { ...record, dog: "Max" });
    assert.equal(other.dog, "Max");
    await b.call(op + "/" + mine.id, "PUT", record, 404);
    await b.call(op + "/" + mine.id, "DELETE", {}, 404);
    await a.call(op, "POST", record, 409);
    assert.deepEqual(await a.call(op), [mine]);
    await a.call(op + "/" + mine.id, "PUT", { ...record, time: "15:00" });
    assert.equal((await a.call(op))[0].time, "15:00");
    assert.deepEqual(await a.call(op + "/" + mine.id, "DELETE", {}), []);
    const saved = new Map(b.cookies);
    await b.call("logout", "POST", {});
    for (const [k, v] of saved) b.cookies.set(k, v);
    await b.call(op, "GET", undefined, 401);
    await a.call("logout", "POST", {});
  },
);
