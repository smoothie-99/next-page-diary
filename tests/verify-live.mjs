// Run only against your own deployed T07 app. Creates and deletes two disposable accounts.
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const site = new URL(process.argv[2]);
if (site.protocol !== "https:" || site.username || site.password)
  throw Error("Use your own HTTPS T07 deployment URL");
const base = site.origin + "/api/diary";
const evidence = [];
const accounts = [];
const password = randomUUID();
const key = () => randomUUID();
async function request(
  label,
  { session, body, query = "", headers = {}, status = 200 } = {},
) {
  const method = body ? "POST" : "GET";
  const resp = await fetch(base + query, {
    method,
    headers: {
      ...(session ? { Cookie: session } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    redirect: "error",
  });
  const data = await resp.json();
  const cookie = resp.headers.get("set-cookie");
  const record = {
    label,
    request: {
      method,
      url: base + query,
      headers: { ...(session ? { Cookie: "[MASKED]" } : {}), ...headers },
      body: body
        ? { ...body, ...("password" in body ? { password: "[MASKED]" } : {}) }
        : undefined,
    },
    response: {
      status: resp.status,
      body: Array.isArray(data.plans)
        ? {
            user: data.user,
            id: data.id,
            plans: data.plans.map((p) => ({
              id: p.id,
              deleted_at: p.deleted_at,
            })),
            tasks: data.tasks.map((t) => t.id),
            logs: data.execution_logs.map((l) => l.id),
            reviews: data.reviews.map((r) => r.id),
          }
        : data,
      ...(cookie ? { setCookie: cookie.replace(/=[^;]*;/, "=[MASKED];") } : {}),
    },
  };
  if (JSON.stringify(record).includes(password))
    throw Error("Refusing to persist secret");
  evidence.push(record);
  assert.equal(resp.status, status, label);
  return { data, session: cookie?.split(";")[0] };
}
let failure = false;
try {
  await request("anonymous list", { status: 401 });
  for (const suffix of ["a", "b"]) {
    const username =
      "verify_" + suffix + "_" + key().replaceAll("-", "").slice(0, 16);
    await request("signup " + suffix, {
      body: { op: "signup", username, password },
      status: 201,
    });
    const login = await request("login " + suffix, {
      body: { op: "login", username, password },
    });
    accounts.push({ username, id: login.data.user.id, session: login.session });
  }
  const date = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const plan = {
    op: "plan",
    title: "T07 disposable verification",
    start_date: date,
    end_date: date,
    estimated_minutes: 10,
    priority: 2,
    success_criteria: "Temporary test only",
  };
  for (const a of accounts)
    a.plan = (
      await request("own create", {
        session: a.session,
        body: { ...plan, key: key() },
      })
    ).data.id;
  for (const [a, b] of [accounts, [accounts[1], accounts[0]]]) {
    await request("own read", {
      session: a.session,
      query: "?record=" + a.plan,
    });
    await request("own update", {
      session: a.session,
      body: { ...plan, id: a.plan, revision: 1, key: key() },
    });
    const before = (await request("victim before", { session: b.session }))
      .data;
    await request("foreign read", {
      session: a.session,
      query: "?record=" + b.plan,
      status: 404,
    });
    await request("foreign update", {
      session: a.session,
      body: { ...plan, id: b.plan, revision: 1, key: key() },
      status: 404,
    });
    await request("foreign delete", {
      session: a.session,
      body: { op: "deletePlan", plan_id: b.plan, revision: 1, key: key() },
      status: 404,
    });
    const list = (
      await request("forged query/header", {
        session: a.session,
        query: "?user_id=" + b.id,
        headers: { "X-User-Id": b.id },
      })
    ).data;
    assert.deepEqual(
      list.plans.map((p) => p.id),
      [a.plan],
    );
    const own = (
      await request("forged body", {
        session: a.session,
        body: {
          op: "task",
          plan_id: a.plan,
          owner_id: b.id,
          user_id: b.id,
          title: "Temporary own task",
          due_date: date,
          priority: 2,
          estimated_minutes: 10,
          key: key(),
        },
      })
    ).data;
    assert.deepEqual(
      own.plans.map((p) => p.id),
      [a.plan],
    );
    const after = (await request("victim after", { session: b.session })).data;
    assert.deepEqual(before, after);
    evidence.push({
      label: "victim unchanged",
      plans: before.plans.length,
      tasks: before.tasks.length,
      deepEqual: true,
    });
  }
  const a = accounts[0];
  await request("session before logout", { session: a.session });
  await request("logout", { session: a.session, body: { op: "logout" } });
  await request("same session replay", { session: a.session, status: 401 });
  a.session = (
    await request("login for cleanup", {
      body: { op: "login", username: a.username, password },
    })
  ).session;
  for (const a of accounts)
    await request("own export", { session: a.session, query: "?export=1" });
} catch (e) {
  failure = true;
  console.error("Verification stopped:", e.name);
} finally {
  for (const a of accounts) {
    try {
      await request("delete disposable account", {
        session: a.session,
        body: { op: "deleteAccount", password },
      });
    } catch {
      failure = true;
      console.error("Disposable account cleanup needs review:", a.username);
    }
  }
  await writeFile(
    process.argv[3] || "../t07-live-evidence.json",
    JSON.stringify(
      {
        site: site.origin,
        observedAt: new Date().toISOString(),
        passed: !failure,
        checks: evidence,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    "Evidence saved (credentials masked).",
    failure ? "Review failures." : "Passed.",
  );
  process.exitCode = failure ? 1 : 0;
}
