import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { verifyDiary } from "../db/check.js";

test("이전 DB의 자료를 보존하며 타이머 스키마를 두 번 적용한다", async () => {
  const db = new PGlite();
  try {
    const sql = await readFile("db/schema.sql", "utf8");
    await db.exec(sql.split("-- Additive timer")[0] + "COMMIT;");
    const [u] = (
      await db.query(
        "INSERT INTO nextpage_t07.users(username,password_hash) VALUES('migration_test','fixture') RETURNING id",
      )
    ).rows;
    const [p] = (
      await db.query(
        "INSERT INTO nextpage_t07.plans(owner_id) VALUES($1) RETURNING id",
        [u.id],
      )
    ).rows;
    const [t] = (
      await db.query(
        "INSERT INTO nextpage_t07.tasks(plan_id,title,due_date,priority,tags,estimated_minutes) VALUES($1,'기존 할 일','2026-12-19',2,'{}',30) RETURNING id",
        [p.id],
      )
    ).rows;
    await db.query(
      "INSERT INTO nextpage_t07.execution_logs(task_id,started_at,ended_at,actual_minutes) VALUES($1,'2026-12-19T00:00+09','2026-12-19T00:12+09',12)",
      [t.id],
    );
    const old = (await db.query("SELECT * FROM nextpage_t07.execution_logs"))
      .rows[0];
    await db.exec(sql);
    await db.exec(sql);
    const current = (
      await db.query("SELECT * FROM nextpage_t07.execution_logs")
    ).rows[0];
    assert.deepEqual(current, { ...old, source: "manual" });
    assert.equal(
      (
        await db.query(
          "SELECT timer_started_at FROM nextpage_t07.tasks WHERE id=$1",
          [t.id],
        )
      ).rows[0].timer_started_at,
      null,
    );
    await verifyDiary((fn) =>
      db.transaction((tx) =>
        fn(async (query, args = []) => (await tx.query(query, args)).rows),
      ),
    );
    assert.deepEqual(
      (await db.query("SELECT * FROM nextpage_t07.execution_logs")).rows,
      [current],
    );
  } finally {
    await db.close();
  }
});
