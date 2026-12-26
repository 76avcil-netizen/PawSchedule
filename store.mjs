import { DatabaseSync } from "node:sqlite";
import {
  createHash,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";

const hash = (value) => createHash("sha256").update(value).digest("hex");
const secret = () => randomBytes(32).toString("base64url");
export const CODE_SECONDS = 600,
  SESSION_SECONDS = 8 * 3600;
const idle = 30 * 60;
export class Failure extends Error {
  constructor(status) {
    super(String(status));
    this.status = status;
  }
}
export function check(condition, status = 400) {
  if (!condition) throw new Failure(status);
}

export function createStore(file, clock = () => Math.floor(Date.now() / 1000)) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS trainers(
      id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS appointments(
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES trainers(id),
      day TEXT NOT NULL,time TEXT NOT NULL,dog TEXT NOT NULL,lesson TEXT NOT NULL,
      UNIQUE(owner,day,time)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sessions(
      digest TEXT PRIMARY KEY, trainer TEXT NOT NULL REFERENCES trainers(id),
      binding TEXT NOT NULL, expires INTEGER NOT NULL, seen INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS limits(
      bucket TEXT PRIMARY KEY,hits INTEGER NOT NULL,until INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS challenges(
      digest TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,proof TEXT NOT NULL,
      expires INTEGER NOT NULL,tries INTEGER NOT NULL
    ) STRICT;
  `);
  const query = (sql) => db.prepare(sql);
  function clean() {
    const now = clock();
    query("DELETE FROM sessions WHERE expires<=? OR seen<=?").run(
      now,
      now - idle,
    );
    query("DELETE FROM challenges WHERE expires<=?").run(now);
    query("DELETE FROM limits WHERE until<=?").run(now);
  }
  clean();
  const cleanup = setInterval(clean, 60000);
  cleanup.unref();

  function limit(key, max, seconds) {
    const t = clock();
    const row = query(`INSERT INTO limits VALUES(?,1,?)
      ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN until<=? THEN 1 ELSE hits+1 END,
      until=CASE WHEN until<=? THEN excluded.until ELSE until END RETURNING hits`).get(
      hash(key),
      t + seconds,
      t,
      t,
    );
    check(row.hits <= max, 429);
  }
  function issue(email, ip) {
    limit("request:" + ip, 30, 900);
    limit("email:" + email, 4, 900);
    limit("cooldown:" + email, 1, 60);
    limit("total", 250, 3600);
    const token = secret();
    const code = String(randomInt(100000000)).padStart(8, "0");
    // The browser holds the random component. Neither secret is stored as supplied.
    query("INSERT OR REPLACE INTO challenges VALUES(?,?,?,?,5)").run(
      hash(token),
      email,
      hash(token + ":" + code),
      clock() + CODE_SECONDS,
    );
    return { token, code };
  }
  function cancel(token) {
    query("DELETE FROM challenges WHERE digest=?").run(hash(token));
  }
  function logout(token) {
    query("DELETE FROM sessions WHERE digest=?").run(hash(token));
  }
  function verify(token, code, oldSession, ip) {
    limit("verify:" + ip, 80, 900);
    const t = clock();
    const attempt = query(`UPDATE challenges SET tries=tries-1
      WHERE digest=? AND expires>? AND tries>0 RETURNING proof,email`).get(
      hash(token),
      t,
    );
    check(
      attempt &&
        timingSafeEqual(
          Buffer.from(attempt.proof),
          Buffer.from(hash(token + ":" + code)),
        ),
      401,
    );
    check(
      query("DELETE FROM challenges WHERE digest=?").run(hash(token))
        .changes === 1,
      401,
    );
    logout(oldSession);
    query("INSERT INTO trainers VALUES(?,?) ON CONFLICT(email) DO NOTHING").run(
      randomUUID(),
      attempt.email,
    );
    const { id } = query("SELECT id FROM trainers WHERE email=?").get(
      attempt.email,
    );
    const session = secret();
    query("INSERT INTO sessions VALUES(?,?,?,?,?)").run(
      hash(session),
      id,
      randomUUID(),
      t + SESSION_SECONDS,
      t,
    );
    return session;
  }
  function current(token) {
    const t = clock();
    const user =
      query(`SELECT t.id,t.email,s.binding,s.expires FROM sessions s JOIN trainers t ON s.trainer=t.id
      WHERE s.digest=? AND s.expires>? AND s.seen>?`).get(
        hash(token),
        t,
        t - idle,
      );
    check(user, 401);
    query("UPDATE sessions SET seen=? WHERE digest=?").run(t, hash(token));
    return { ...user, remaining: Math.min(idle, user.expires - t) };
  }
  function list(owner) {
    return query(
      "SELECT id,day,time,dog,lesson FROM appointments WHERE owner=? ORDER BY day,time",
    ).all(owner);
  }
  function save(owner, id, { day, time, dog, lesson }) {
    check(
      typeof day === "string" &&
        /^20\d\d-\d\d-\d\d$/.test(day) &&
        Number.isFinite(Date.parse(day)) &&
        new Date(day).toISOString().slice(0, 10) === day,
    );
    check(typeof time === "string" && /^(0[89]|1\d|20):00$/.test(time));
    check(
      typeof dog === "string" &&
        dog.trim().length > 0 &&
        dog.length <= 24 &&
        !/[\p{Cc}\p{Cf}]/u.test(dog),
    );
    check(
      ["Temel itaat", "Tasma eğitimi", "Yavru eğitimi", "Sosyalleşme"].includes(
        lesson,
      ),
    );
    try {
      if (id) {
        const result = query(
          "UPDATE appointments SET day=?,time=?,dog=?,lesson=? WHERE owner=? AND id=?",
        ).run(day, time, dog.trim(), lesson, owner, id);
        check(result.changes === 1, 404);
      } else {
        query("INSERT INTO appointments VALUES(?,?,?,?,?,?)").run(
          randomUUID(),
          owner,
          day,
          time,
          dog.trim(),
          lesson,
        );
      }
    } catch (error) {
      if (error.errcode === 2067) throw new Failure(409);
      throw error;
    }
  }
  function remove(owner, id) {
    check(
      query("DELETE FROM appointments WHERE owner=? AND id=?").run(owner, id)
        .changes === 1,
      404,
    );
  }
  return {
    issue,
    cancel,
    verify,
    logout,
    current,
    list,
    save,
    remove,
    close() {
      clearInterval(cleanup);
      db.close();
    },
  };
}
