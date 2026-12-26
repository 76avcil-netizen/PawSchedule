import { createHash, randomBytes } from "node:crypto";

const hash = (value) => createHash("sha256").update(value).digest("hex");
const login = "__Host-paw-code",
  sid = "__Host-paw-session";
const fields = "id,day,time,dog,lesson";
class Refused extends Error {
  constructor(status) {
    super("Request declined");
    this.status = status;
  }
}
function requireThat(value, status = 400) {
  if (!value) throw new Refused(status);
}
function read(req, name) {
  return (
    (req.headers.get("cookie") || "")
      .split(/;\s*/)
      .find((x) => x.startsWith(name + "="))
      ?.slice(name.length + 1) || ""
  );
}
function write(headers, name, value, seconds) {
  headers.append(
    "Set-Cookie",
    name +
      "=" +
      value +
      "; Max-Age=" +
      seconds +
      "; HttpOnly; Secure; SameSite=Strict; Path=/",
  );
}
async function body(req) {
  if (req.method === "GET") return {};
  requireThat(
    req.headers.get("content-type")?.split(";")[0] === "application/json",
    415,
  );
  requireThat(Number(req.headers.get("content-length")) <= 2048, 413);
  const text = await req.text();
  requireThat(text.length <= 2048, 413);
  let result;
  try {
    result = JSON.parse(text);
  } catch {
    throw new Refused(400);
  }
  requireThat(result && typeof result === "object" && !Array.isArray(result));
  return result;
}

export async function handle(req, env = process.env) {
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
  });
  const respond = (status, value = {}) =>
    Response.json(value, { status, headers });
  try {
    const { SUPABASE_URL: base, SUPABASE_PUBLISHABLE_KEY: key } = env;
    const url = new URL(req.url);
    const allowed =
      env.VERCEL_ENV === "production"
        ? "https://paw-schedule.vercel.app"
        : "https://" + env.VERCEL_URL;
    const origin = req.headers.get("origin");
    requireThat(
      url.origin === allowed &&
        req.headers.get("x-paw") === "1" &&
        (origin === allowed || (!origin && req.method === "GET")),
      403,
    );
    requireThat(
      key &&
        base &&
        (base.startsWith("https://") ||
          (!env.VERCEL && base === "http://127.0.0.1:57321")),
      503,
    );
    const op = url.searchParams.get("op");
    const method = req.method;
    const data = await body(req);
    const token = read(req, sid);
    const pending = read(req, login);
    const authorized = { Authorization: "Bearer " + token };
    async function call(path, verb, content, auth = false) {
      const res = await fetch(base + path, {
        method: verb,
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(9000),
        headers: {
          apikey: key,
          "Content-Type": "application/json",
          ...(auth ? authorized : {}),
          ...(path.startsWith("/rest/v1/paw_appointments") && verb !== "GET"
            ? { Prefer: "return=representation" }
            : {}),
        },
        body: content === undefined ? undefined : JSON.stringify(content),
      });
      if (!res.ok) {
        if (res.status === 429) throw new Refused(429);
        if (path.startsWith("/auth/v1/token") && res.status < 500)
          throw new Refused(401);
        if (path.startsWith("/auth/v1/otp")) throw new Refused(503);
        throw new Refused(
          [400, 401, 403, 409].includes(res.status) ? res.status : 503,
        );
      }
      const raw = await res.text();
      return raw ? JSON.parse(raw) : null;
    }
    if (op === "code" && method === "POST") {
      requireThat(!env.VERCEL || env.VERCEL_ENV === "production", 403);
      requireThat(typeof data.email === "string");
      const email = data.email.trim().toLowerCase();
      requireThat(
        email.length <= 254 &&
          /^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@(?:[a-z0-9-]+\.)+[a-z]{2,63}$/.test(
            email,
          ),
      );
      const value = randomBytes(48).toString("base64url");
      const code_challenge = createHash("sha256")
        .update(value)
        .digest("base64url");
      const target = env.VERCEL
        ? "https://paw-schedule.vercel.app/panel"
        : "http://127.0.0.1:3000";
      await call(
        "/auth/v1/otp?redirect_to=" + encodeURIComponent(target),
        "POST",
        {
          email,
          create_user: true,
          code_challenge,
          code_challenge_method: "s256",
        },
      );
      write(headers, login, value, 600);
      return respond(202);
    }
    if (op === "verify" && method === "POST") {
      requireThat(
        typeof data.code === "string" &&
          /^[a-zA-Z0-9_-]{20,128}$/.test(data.code),
        401,
      );
      requireThat(/^[\w-]{64}$/.test(pending), 401);
      const result = await call("/auth/v1/token?grant_type=pkce", "POST", {
        auth_code: data.code,
        code_verifier: pending,
      });
      requireThat(result?.access_token && result.user?.email_confirmed_at, 401);
      write(headers, login, "", 0);
      write(
        headers,
        sid,
        result.access_token,
        Math.min(28800, result.expires_in),
      );
      return respond(200);
    }
    requireThat(/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token), 401);
    const binding = hash("paw-tab:" + token);
    if (op !== "me")
      requireThat(req.headers.get("x-paw-binding") === binding, 403);
    if (op === "logout" && method === "POST") {
      try {
        await call("/auth/v1/logout?scope=local", "POST", {}, true);
      } catch (e) {
        if (e.status !== 401 && e.status !== 403) throw e;
      }
      write(headers, sid, "", 0);
      write(headers, login, "", 0);
      return respond(200);
    }
    // The token is verified by Supabase. Only use its exp claim for the display timeout.
    const active = await call("/rest/v1/rpc/paw_touch", "POST", {}, true);
    requireThat(active === true, 401);
    const { exp } = JSON.parse(
      Buffer.from(token.split(".")[1], "base64url").toString(),
    );
    headers.set(
      "X-Paw-Remaining",
      String(Math.min(1800, Math.max(0, exp - Math.floor(Date.now() / 1000)))),
    );
    if (op === "me" && method === "GET") {
      const user = await call("/auth/v1/user", "GET", undefined, true);
      return respond(200, { email: user.email, binding });
    }
    const route = /^appointments(?:\/([\da-f-]{36}))?$/.exec(op);
    requireThat(route, 404);
    const id = route[1];
    const endpoint = "/rest/v1/paw_appointments?select=" + fields;
    if (method !== "GET") {
      const deleting = method === "DELETE" && id;
      requireThat(
        deleting || (method === "POST" && !id) || (method === "PUT" && id),
        404,
      );
      if (!deleting) {
        requireThat(
          Object.keys(data).sort().join(",") === "day,dog,lesson,time" &&
            Object.values(data).every((v) => typeof v === "string"),
        );
        requireThat(
          /^20\d\d-\d\d-\d\d$/.test(data.day) &&
            data.dog.trim() &&
            data.dog.length <= 24 &&
            !/[\p{Cc}\p{Cf}]/u.test(data.dog),
        );
        data.dog = data.dog.trim();
      }
      const changed = await call(
        endpoint + (id ? "&id=eq." + id : ""),
        method === "PUT" ? "PATCH" : method,
        deleting ? undefined : data,
        true,
      );
      requireThat(changed.length === 1, 404);
    } else requireThat(!id, 404);
    const rows = [];
    for (;;) {
      const page = await call(
        endpoint + "&order=day,time&limit=500&offset=" + rows.length,
        "GET",
        undefined,
        true,
      );
      rows.push(...page);
      if (page.length < 500) break;
    }
    return respond(200, rows);
  } catch (e) {
    return respond(e instanceof Refused ? e.status : 503);
  }
}
export default {
  fetch(request) {
    return handle(request);
  },
};
