import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { PGlite } from "@electric-sql/pglite";
import { snapshot, write } from "../server/diary.js";
import { handler } from "../server/http.js";
test("DB 종료 후 같은 파일로 복원", async () => {
  const path = await mkdtemp(join(tmpdir(), "nextpage-"));
  const sql = await readFile("db/schema.sql", "utf8");
  let owner;
  const run = async (f) => {
    const db = new PGlite(path);
    try {
      await db.exec(sql);
      return await db.transaction(async (tx) => {
        const q = async (s, args) => (await tx.query(s, args)).rows;
        if (!owner)
          owner = (
            await q(
              "INSERT INTO nextpage_t07.users(username,password_hash) VALUES('persist_test','fixture') RETURNING id",
            )
          )[0].id;
        q.owner = owner;
        return f(q);
      });
    } finally {
      await db.close();
    }
  };
  try {
    const before = await run(async (q) => {
      await write(q, {
        op: "plan",
        key: crypto.randomUUID(),
        title: "DB 확인",
        priority: 1,
        start_date: "2026-12-14",
        end_date: "2026-12-15",
        estimated_minutes: 45,
        success_criteria: "복원",
      });
      return snapshot(q);
    });
    const after = await run(snapshot);
    assert.deepEqual(after.plan_versions, before.plan_versions);
    assert.deepEqual(after.plans, before.plans);
  } finally {
    await rm(path, { recursive: true, force: true });
  }
});
test("장애 응답에서 내부 오류 문자열 차단", async () => {
  const res = {
    setHeader() {},
    end(raw) {
      this.raw = raw;
    },
  };
  await handler(async () => {
    throw Error("internal_marker");
  })({ method: "GET" }, res);
  assert.equal(res.statusCode, 503);
  assert.ok(!res.raw.includes("internal_marker"));
});
