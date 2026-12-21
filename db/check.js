import { randomUUID } from "node:crypto";
import { write, snapshot } from "../server/diary.js";
import { kst } from "../src/metrics.js";

// Use the same transaction and application writes as the API. Never commit the probe.
export async function verifyDiary(transaction) {
  const rollback = new Error("rollback probe");
  const key = randomUUID();
  const date = kst().slice(0, 10);
  let plan_id;
  try {
    await transaction(async (q) => {
      await q("SET LOCAL lock_timeout = '5s'");
      const [probe] = await q(
        "INSERT INTO nextpage_t07.users(username,password_hash) VALUES($1,'probe-rollback-only') RETURNING id",
        ["probe_" + randomUUID().replaceAll("-", "").slice(0, 24)],
      );
      q.owner = probe.id;
      plan_id = await write(q, {
        key,
        op: "plan",
        title: "DB 연결 확인",
        start_date: date,
        end_date: date,
        priority: 2,
        estimated_minutes: 10,
        success_criteria: "회고 조회 후 롤백",
      });
      const save = (input) =>
        write(q, { key: randomUUID(), plan_id, ...input });
      const task_id = await save({
        op: "task",
        title: "연결 확인",
        due_date: date,
        priority: 2,
        estimated_minutes: 10,
      });
      await save({
        op: "log",
        task_id,
        started_at: date + "T10:00",
        ended_at: date + "T10:12",
      });
      await save({ op: "startTimer", task_id });
      // Verify the schema and timer write path without waiting or committing a probe.
      const active = (await snapshot(q)).tasks.find((t) => t.id === task_id);
      if (!active?.timer_started_at) throw Error("Timer start failed");
      await save({ op: "pauseTimer", task_id });
      const stopped = await snapshot(q);
      if (
        stopped.tasks.find((t) => t.id === task_id).timer_started_at ||
        stopped.execution_logs.filter(
          (l) => l.task_id === task_id && l.source === "timer",
        ).length !== 1
      )
        throw Error("Timer pause failed");
      // The timer probe may cross a minute on slow storage; use the actual closed duration.
      const elapsed = stopped.execution_logs
        .filter((l) => l.task_id === task_id && l.source === "timer")
        .reduce((n, l) => n + l.actual_minutes, 0);
      await save({ op: "complete", task_id, done: true });
      const review = await save({
        op: "review",
        reflection: "연결 확인",
        improvement: "롤백 확인",
      });
      const data = await snapshot(q);
      const found = data.reviews.find(
        (r) => r.id === review && r.plan_id === plan_id,
      );
      const m = found?.metrics;
      if (
        m?.count !== 1 ||
        m.done !== 1 ||
        m.actual !== 12 + elapsed ||
        m.diff !== 2 + elapsed
      )
        throw Error("Review mismatch");
      throw rollback;
    });
  } catch (err) {
    if (err !== rollback) throw err;
  }
  const rows = await transaction((q) =>
    q(
      `SELECT 1 FROM nextpage_t07.plans WHERE id = $1
       UNION ALL SELECT 1 FROM nextpage_t07.write_requests WHERE request_key = $2`,
      [plan_id, key],
    ),
  );
  if (rows.length) throw Error("Rollback failed");
}
