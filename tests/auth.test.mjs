import test from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { handler } from "../server/http.js";
import { importT06 } from "../db/import-data.js";
import { snapshot } from "../server/diary.js";
import { observe } from "../server/observation.js";

test("T07 HTTP security matrix, DB hashes, session replay, account deletion and import", async () => {
  const db = new PGlite();
  await db.exec(await readFile("db/schema.sql", "utf8"));
  const tx = (fn) =>
    db.transaction((t) =>
      fn(async (sql, args) => (await t.query(sql, args)).rows),
    );
  const server = createServer(handler(tx));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port + "/api/diary";
  const evidence = [];
  const password = randomUUID(),
    newPassword = randomUUID();
  const mask = (v) =>
    JSON.stringify(v, (k, x) =>
      ["password", "newPassword"].includes(k) ? "[MASKED]" : x,
    );
  const call = async (
    label,
    {
      cookie,
      body,
      query = "",
      headers = {},
      status = 200,
      detail = false,
    } = {},
  ) => {
    const method = body ? "POST" : "GET";
    const res = await fetch(base + query, {
      method,
      headers: {
        ...(cookie ? { Cookie: cookie } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const raw = await res.text();
    assert.equal(res.status, status, label + ": " + raw.slice(0, 140));
    assert.ok(!raw.includes(password) && !raw.includes(newPassword));
    const data = JSON.parse(raw);
    const setCookie = res.headers.get("set-cookie");
    const response =
      detail || !res.ok || !data.plans
        ? data
        : {
            user: data.user,
            plans: data.plans.map((p) => p.id),
            tasks: data.tasks.map((t) => t.id),
            logs: data.execution_logs.map((l) => l.id),
            reviews: data.reviews.map((r) => r.id),
            id: data.id,
          };
    evidence.push({
      label,
      request: {
        method,
        path: "/api/diary" + query,
        headers: {
          ...(cookie ? { Cookie: "__Host-nextpage=[MASKED]" } : {}),
          ...headers,
        },
        ...(body ? { body: JSON.parse(mask(body)) } : {}),
      },
      response: {
        status: res.status,
        body: response,
        ...(setCookie
          ? { setCookie: setCookie.replace(/=[a-f0-9]{64};/, "=[MASKED];") }
          : {}),
      },
    });
    assert.equal(res.headers.get("cache-control"), "no-store");
    return { data, cookie: setCookie?.split(";")[0], setCookie };
  };
  try {
    await call("anonymous list", { status: 401 });
    await call("A signup", {
      body: { op: "signup", username: "test_a", password },
      status: 201,
    });
    await call("B signup same password", {
      body: { op: "signup", username: "test_b", password },
      status: 201,
    });
    await call("duplicate normalized username", {
      body: { op: "signup", username: "TEST_A", password },
      status: 409,
    });
    const hashes = (
      await db.query(
        "SELECT username,password_hash FROM nextpage_t07.users ORDER BY username",
      )
    ).rows;
    assert.notEqual(hashes[0].password_hash, hashes[1].password_hash);
    assert.ok(
      hashes.every(
        (h) =>
          h.password_hash.startsWith("scrypt$131072$8$1$") &&
          !h.password_hash.includes(password),
      ),
    );
    evidence.push({
      label:
        "same password DB rows (disposable local accounts; random password not recorded)",
      rows: hashes,
    });
    const bad = await call("wrong password", {
      body: { op: "login", username: "test_a", password: newPassword },
      status: 401,
    });
    const missing = await call("unknown username", {
      body: { op: "login", username: "test_unknown", password: newPassword },
      status: 401,
    });
    assert.deepEqual(bad.data, missing.data);
    const a = await call("A login", {
      body: { op: "login", username: "test_a", password },
    });
    const b = await call("B login", {
      body: { op: "login", username: "test_b", password },
    });
    assert.match(
      a.setCookie,
      /HttpOnly; SameSite=Strict; Max-Age=604800; Secure/,
    );
    const plan = {
      op: "plan",
      title: "Security test",
      start_date: "2026-12-21",
      end_date: "2026-12-21",
      priority: 2,
      estimated_minutes: 30,
      success_criteria: "Test only",
    };
    const key = randomUUID();
    const create = async (account, title) =>
      call("own create " + title, {
        cookie: account.cookie,
        body: { ...plan, title, key },
      });
    const pa = (await create(a, "A private")).data.id;
    const pb = (await create(b, "B private")).data.id;
    assert.notEqual(pa, pb); // identical request key is scoped to owner
    for (const [who, other, id, foreign] of [
      [a, b, pa, pb],
      [b, a, pb, pa],
    ]) {
      const label = who.data.user.username;
      const read = await call(label + " own detail", {
        cookie: who.cookie,
        query: "?record=" + id,
      });
      assert.equal(read.data.plan.id, id);
      await call(label + " foreign read", {
        cookie: who.cookie,
        query: "?record=" + foreign,
        status: 404,
      });
      await call(label + " own update", {
        cookie: who.cookie,
        body: { ...plan, id, revision: 1, key: randomUUID() },
      });
      const before = (
        await call(label + " victim before", { cookie: other.cookie })
      ).data;
      await call(label + " foreign update", {
        cookie: who.cookie,
        body: { ...plan, id: foreign, revision: 1, key: randomUUID() },
        status: 404,
      });
      await call(label + " foreign delete", {
        cookie: who.cookie,
        body: {
          op: "deletePlan",
          plan_id: foreign,
          revision: 1,
          key: randomUUID(),
        },
        status: 404,
      });
      await call(label + " foreign child create", {
        cookie: who.cookie,
        body: {
          op: "task",
          plan_id: foreign,
          title: "denied",
          due_date: "2026-12-21",
          priority: 1,
          estimated_minutes: 10,
          key: randomUUID(),
        },
        status: 404,
      });
      const forged = (
        await call(label + " forged list query/header", {
          cookie: who.cookie,
          query: "?user_id=" + other.data.user.id,
          headers: { "X-User-Id": other.data.user.id },
        })
      ).data;
      assert.deepEqual(
        forged.plans.map((p) => p.id),
        [id],
      );
      const forgedBody = (
        await call(label + " forged body/header/query own write", {
          cookie: who.cookie,
          query: "?owner_id=" + other.data.user.id,
          headers: { "X-User-Id": other.data.user.id },
          body: {
            op: "task",
            plan_id: id,
            owner_id: other.data.user.id,
            user_id: other.data.user.id,
            title: "own task",
            due_date: "2026-12-21",
            priority: 1,
            estimated_minutes: 10,
            key: randomUUID(),
          },
        })
      ).data;
      assert.deepEqual(
        forgedBody.plans.map((p) => p.id),
        [id],
      );
      const after = (
        await call(label + " victim after", { cookie: other.cookie })
      ).data;
      assert.deepEqual(after, before);
      evidence.push({
        label: label + " victim unchanged",
        before: { plans: before.plans.length, tasks: before.tasks.length },
        after: { plans: after.plans.length, tasks: after.tasks.length },
        deepEqual: true,
      });
      const exported = await call(label + " own export", {
        cookie: who.cookie,
        query: "?export=1",
      });
      assert.deepEqual(
        exported.data.plans.map((p) => p.id),
        [id],
      );
    }
    {
      const who = a,
        label = "test_a";
      const temporary = (
        await call(label + " own temporary plan", {
          cookie: who.cookie,
          body: { ...plan, key: randomUUID() },
        })
      ).data.id;
      const removed = await call(label + " own delete", {
        cookie: who.cookie,
        body: {
          op: "deletePlan",
          plan_id: temporary,
          revision: 1,
          key: randomUUID(),
        },
      });
      assert.ok(removed.data.plans.find((p) => p.id === temporary).deleted_at);
      await call(label + " deleted own detail", {
        cookie: who.cookie,
        query: "?record=" + temporary,
        status: 404,
      });
    }
    await call("cross origin rejected", {
      cookie: a.cookie,
      body: { op: "logout" },
      headers: { Origin: "https://foreign.invalid" },
      status: 403,
    });
    await call("A valid session before logout", { cookie: a.cookie });
    await call("A logout", { cookie: a.cookie, body: { op: "logout" } });
    await call("A identical cookie replay after logout", {
      cookie: a.cookie,
      status: 401,
    });
    const a2 = await call("A login again", {
      body: { op: "login", username: "test_a", password },
    });
    const a3 = await call("A second active session", {
      body: { op: "login", username: "test_a", password },
    });
    await call("A password change", {
      cookie: a2.cookie,
      body: { op: "password", password, newPassword },
    });
    await call("A password change invalidates current", {
      cookie: a2.cookie,
      status: 401,
    });
    await call("A password change invalidates other", {
      cookie: a3.cookie,
      status: 401,
    });
    await call("old password invalid", {
      body: { op: "login", username: "test_a", password },
      status: 401,
    });
    const a4 = await call("new password login", {
      body: { op: "login", username: "test_a", password: newPassword },
    });
    await db.query(
      "UPDATE nextpage_t07.sessions SET expires_at=now()-interval '1 second' WHERE user_id=$1",
      [a4.data.user.id],
    );
    await call("expired session rejected", { cookie: a4.cookie, status: 401 });
    const a5 = await call("A login after expiry", {
      body: { op: "login", username: "test_a", password: newPassword },
    });
    await call("A delete account", {
      cookie: a5.cookie,
      body: { op: "deleteAccount", password: newPassword },
    });
    await call("A deleted session invalid", { cookie: a5.cookie, status: 401 });
    assert.equal(
      (
        await db.query("SELECT 1 FROM nextpage_t07.plans WHERE owner_id=$1", [
          a.data.user.id,
        ])
      ).rows.length,
      0,
    );
    const [u] = (
      await db.query(
        "INSERT INTO nextpage_t07.users(username,password_hash) VALUES('import_test','fixture') RETURNING id",
      )
    ).rows;
    const foreignOwner = b.data.user.id;
    const original = await tx((q) => {
      q.owner = foreignOwner;
      return snapshot(q);
    });
    // Emulate a T06 snapshot, preserve its relationship structure with new fixture IDs.
    const newPlan = randomUUID(),
      newTask = randomUUID();
    const data = {
      ...original,
      schemaVersion: 2,
      plans: original.plans.map((p) => ({ ...p, id: newPlan })),
      plan_versions: original.plan_versions.map((p) => ({
        ...p,
        plan_id: newPlan,
      })),
      tasks: original.tasks.map((t) => ({
        ...t,
        id: newTask,
        plan_id: newPlan,
      })),
      execution_logs: [],
      task_completions: [],
      reviews: [],
    };
    await tx((q) => importT06(q, u.id, data));
    const imported = await tx((q) => {
      q.owner = u.id;
      return snapshot(q);
    });
    assert.equal(imported.plans[0].id, newPlan);
    assert.equal(imported.tasks[0].id, newTask);
    await assert.rejects(tx((q) => importT06(q, u.id, data)));
    evidence.push({
      label:
        "T06 format fixture migration: IDs preserved; duplicate import denied",
      counts: {
        plans: imported.plans.length,
        versions: imported.plan_versions.length,
        tasks: imported.tasks.length,
      },
    });
    await call("B delete account", {
      cookie: b.cookie,
      body: { op: "deleteAccount", password },
    });
    assert.equal(
      (
        await db.query(
          "SELECT 1 FROM nextpage_t07.users WHERE username IN ('test_a','test_b')",
        )
      ).rows.length,
      0,
    );
    if (process.env.T07_EVIDENCE_PATH)
      await writeFile(
        process.env.T07_EVIDENCE_PATH,
        JSON.stringify(
          {
            environment:
              "local HTTP handler, PGlite disposable DB, not deployed production",
            node: process.version,
            observedAt: new Date().toISOString(),
            checks: evidence,
          },
          null,
          2,
        ) + "\n",
      );
  } finally {
    await new Promise((r) => server.close(r));
    await db.close();
  }
});
