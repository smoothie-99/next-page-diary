import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { Problem } from "./diary.js";

const derive = promisify(scrypt);
const settings = { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 };
const ttl = 7 * 24 * 60 * 60;
const invalid = () =>
  new Problem("아이디 또는 비밀번호가 올바르지 않습니다.", 401);
const unauthorized = () => new Problem("로그인이 필요합니다.", 401);
const digest = (value) => createHash("sha256").update(value).digest("hex");
export function username(value) {
  const name = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!/^[a-z0-9_]{3,32}$/.test(name))
    throw new Problem("아이디는 영문, 숫자, 밑줄 3~32자로 입력하세요.");
  return name;
}
function password(value) {
  if (
    typeof value !== "string" ||
    value.length < 12 ||
    Buffer.byteLength(value) > 256
  )
    throw new Problem(
      "비밀번호는 12자 이상, UTF-8 256바이트 이하로 입력하세요.",
    );
  return value;
}
export async function hashPassword(value) {
  const salt = randomBytes(16);
  const hash = await derive(password(value), salt, 64, settings);
  return (
    "scrypt$131072$8$1$" + salt.toString("hex") + "$" + hash.toString("hex")
  );
}
export async function matches(value, stored) {
  if (typeof value !== "string" || Buffer.byteLength(value) > 256) return false;
  const parts = stored?.split("$");
  const salt = parts ? Buffer.from(parts[4], "hex") : Buffer.alloc(16);
  const expected = parts ? Buffer.from(parts[5], "hex") : Buffer.alloc(64);
  const got = await derive(value, salt, 64, settings);
  return !!stored && timingSafeEqual(got, expected);
}
function cookieName(secure) {
  return secure ? "__Host-nextpage" : "nextpage_dev";
}
export function tokenFrom(req, secure) {
  const prefix = cookieName(secure) + "=";
  const values = (req.headers?.cookie || "")
    .split(";")
    .map((v) => v.trim())
    .filter((v) => v.startsWith(prefix));
  const value = values.length === 1 ? values[0].slice(prefix.length) : "";
  return /^[a-f0-9]{64}$/.test(value) ? digest(value) : null;
}
export function cookie(value, secure, maxAge = ttl) {
  return (
    cookieName(secure) +
    "=" +
    value +
    "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
    maxAge +
    (secure ? "; Secure" : "")
  );
}
export async function authenticate(q, req, secure) {
  const token = tokenFrom(req, secure);
  if (!token) throw unauthorized();
  const [candidate] = await q(
    "SELECT user_id FROM nextpage_t07.sessions WHERE token_hash=$1 AND expires_at>now()",
    [token],
  );
  if (!candidate) throw unauthorized();
  // Serialize account deletion, session revocation and all diary requests for this account.
  const [user] = await q(
    "SELECT id,username FROM nextpage_t07.users WHERE id=$1 FOR UPDATE",
    [candidate.user_id],
  );
  if (
    !user ||
    !(
      await q(
        "SELECT 1 FROM nextpage_t07.sessions WHERE token_hash=$1 AND user_id=$2 AND expires_at>clock_timestamp()",
        [token, user.id],
      )
    ).length
  )
    throw unauthorized();
  q.owner = user.id;
  return { user, token };
}
export async function authAction(q, body, req, secure) {
  const op = body.op;
  if (op === "signup") {
    const name = username(body.username);
    const hash = await hashPassword(body.password);
    const [user] = await q(
      "INSERT INTO nextpage_t07.users(username,password_hash) VALUES($1,$2) ON CONFLICT(username) DO NOTHING RETURNING id,username",
      [name, hash],
    );
    if (!user) throw new Problem("이미 사용 중인 아이디입니다.", 409);
    return { user, status: 201 };
  }
  if (op === "login") {
    let name;
    try {
      name = username(body.username);
    } catch {
      name = "";
    }
    const [row] = await q(
      "SELECT id,username,password_hash FROM nextpage_t07.users WHERE username=$1 FOR UPDATE",
      [name],
    );
    if (!(await matches(body.password, row?.password_hash)) || !row)
      throw invalid();
    const value = randomBytes(32).toString("hex");
    await q(
      "DELETE FROM nextpage_t07.sessions WHERE user_id=$1 AND expires_at<=now()",
      [row.id],
    );
    await q(
      "INSERT INTO nextpage_t07.sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '7 days')",
      [digest(value), row.id],
    );
    return {
      user: { id: row.id, username: row.username },
      setCookie: cookie(value, secure),
    };
  }
  const { user, token } = await authenticate(q, req, secure);
  if (op === "logout") {
    await q("DELETE FROM nextpage_t07.sessions WHERE token_hash=$1", [token]);
  } else if (op === "password" || op === "deleteAccount") {
    const [row] = await q(
      "SELECT password_hash FROM nextpage_t07.users WHERE id=$1",
      [user.id],
    );
    if (!(await matches(body.password, row.password_hash))) throw invalid();
    if (op === "password") {
      await q("UPDATE nextpage_t07.users SET password_hash=$1 WHERE id=$2", [
        await hashPassword(body.newPassword),
        user.id,
      ]);
      await q("DELETE FROM nextpage_t07.sessions WHERE user_id=$1", [user.id]);
    } else {
      const ids = "SELECT id FROM nextpage_t07.plans WHERE owner_id=$1";
      const tasks =
        "SELECT id FROM nextpage_t07.tasks WHERE plan_id IN (" + ids + ")";
      await q(
        "UPDATE nextpage_t07.plans SET source_review_id=NULL WHERE owner_id=$1",
        [user.id],
      );
      for (const table of ["execution_logs", "task_completions"])
        await q(
          "DELETE FROM nextpage_t07." +
            table +
            " WHERE task_id IN (" +
            tasks +
            ")",
          [user.id],
        );
      for (const table of ["reviews", "plan_versions", "tasks"])
        await q(
          "DELETE FROM nextpage_t07." +
            table +
            " WHERE plan_id IN (" +
            ids +
            ")",
          [user.id],
        );
      await q("DELETE FROM nextpage_t07.plans WHERE owner_id=$1", [user.id]);
      await q("DELETE FROM nextpage_t07.write_requests WHERE owner_id=$1", [
        user.id,
      ]);
      await q("DELETE FROM nextpage_t07.users WHERE id=$1", [user.id]);
    }
  } else throw new Problem("지원하지 않는 요청입니다.", 400);
  return { user: null, setCookie: cookie("", secure, 0) };
}
