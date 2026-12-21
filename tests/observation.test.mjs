import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { observe } from "../server/observation.js";
import { write } from "../server/diary.js";
test("5-day protocol simulated clock, duplicate rejection, change ordering and same calculation", async () => {
  const db = new PGlite();
  try {
    await db.exec(await readFile("db/schema.sql", "utf8"));
    const [u] = (
      await db.query(
        "INSERT INTO nextpage_t07.users(username,password_hash) VALUES('obs_demo','fixture') RETURNING id",
      )
    ).rows;
    const tx = (fn) =>
      db.transaction((t) => {
        const q = async (s, a) => (await t.query(s, a)).rows;
        q.owner = u.id;
        return fn(q);
      });
    const at = (n) => "2026-01-0" + n + "T14:00:00Z";
    const act = (op, n, extra = {}) =>
      tx((q) => observe(q, { op, ...extra }, at(n)));
    await act("observeStart", 1);
    await assert.rejects(act("observeChange", 1, { reason: "too early" }));
    const pid = await tx((q) =>
      write(q, {
        op: "plan",
        title: "fixture",
        key: crypto.randomUUID(),
        start_date: "2026-01-01",
        end_date: "2026-01-05",
        priority: 2,
        estimated_minutes: 10,
        success_criteria: "fixture",
      }),
    );
    const note = "simulated only";
    for (let d = 1; d <= 5; d++) {
      if (d === 3) {
        await assert.rejects(act("observeDay", d, { note }));
        await act("observeChange", 2, { reason: "fixture rule" });
        await assert.rejects(act("observeChange", 2, { reason: "duplicate" }));
      }
      for (let i = 0; i < d; i++) {
        const t = await tx((q) =>
          write(q, {
            op: "task",
            plan_id: pid,
            title: "fixture",
            priority: 2,
            due_date: "2026-01-0" + d,
            estimated_minutes: 1,
            key: crypto.randomUUID(),
          }),
        );
        await db.query(
          "INSERT INTO nextpage_t07.task_completions(task_id,completed_at) VALUES($1,$2)",
          [t, at(d)],
        );
      }
      const state = await act("observeDay", d, { note });
      assert.equal(state.days.at(-1).count, d);
      await assert.rejects(act("observeDay", d, { note }));
      if (d === 5) {
        assert.deepEqual(
          state.days.map((x) => x.phase),
          ["before", "before", "after", "after", "after"],
        );
        assert.deepEqual(state.change.basedOn, ["2026-01-01", "2026-01-02"]);
        assert.equal(
          state.days.slice(0, 2).reduce((n, d) => n + d.count, 0) / 2,
          1.5,
        );
        assert.equal(
          state.days.slice(2).reduce((n, d) => n + d.count, 0) / 3,
          4,
        );
      }
    }
    await assert.rejects(act("observeDay", 6, { note }));
  } finally {
    await db.close();
  }
});
