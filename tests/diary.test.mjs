import { verifyDiary } from "../db/check.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { snapshot, write } from "../server/diary.js";
import { summary, kst } from "../src/metrics.js";
import { transaction, connection } from "../server/postgres.js";
const pg = process.env.PDS_TEST_PG === "1";
if (pg)
  assert.ok(
    ["localhost", "127.0.0.1"].includes(
      new URL(process.env.T07_DATABASE_URL).hostname,
    ),
  );
const db = pg ? null : new PGlite();
if (db) await db.exec(await readFile("db/schema.sql", "utf8"));
const rawTx = db
  ? (fn) =>
      db.transaction((t) =>
        fn(async (sql, args) => (await t.query(sql, args)).rows),
      )
  : transaction;
const [fixture] = await rawTx((q) =>
  q(
    "INSERT INTO nextpage_t07.users(username,password_hash) VALUES($1,'test-fixture-only') RETURNING id",
    ["test_" + crypto.randomUUID().replaceAll("-", "").slice(0, 20)],
  ),
);
const tx = (fn) =>
  rawTx((q) => {
    q.owner = fixture.id;
    return fn(q);
  });
test.after(() => (db ? db.close() : connection().end()));
const send = (body) =>
  tx((q) => write(q, { key: crypto.randomUUID(), ...body }));
const plan = {
  op: "plan",
  title: "검증 전용",
  priority: 3,
  start_date: "2026-12-14",
  end_date: "2026-12-25",
  estimated_minutes: 50,
  success_criteria: "검증",
};
const plan_id = await send(plan);
const due_date = "2026-12-17";
const task = {
  op: "task",
  plan_id,
  title: "A",
  priority: 2,
  tags: "DB,DB, UI",
  due_date,
  estimated_minutes: 30,
};
const get = async (from, to) =>
  summary({ ...(await tx(snapshot)), today: "2026-12-18" }, plan_id, from, to);
test("서울 자정, 빈 집계", async () => {
  assert.equal(kst("2026-12-17T15:00Z"), "2026-12-18T00:00");
  assert.equal(kst("2026-12-17T14:59Z"), "2026-12-17T23:59");
  assert.deepEqual(Object.values((await get()).metrics), Array(7).fill(0));
});
test("수정 이력, 충돌 및 잘못된 날짜", async () => {
  await send({ ...plan, id: plan_id, revision: 1, title: "수정" });
  await assert.rejects(send({ ...plan, id: plan_id, revision: 1 }));
  await assert.rejects(send({ ...task, due_date: "2026-02-30" }));
  const versions = (await tx(snapshot)).plan_versions.filter(
    (t) => t.plan_id === plan_id,
  );
  assert.deepEqual(
    versions.map((t) => t.title),
    [plan.title, "수정"],
  );
});
test("삭제 제외, 중복 막힘, 완료·취소·재전송, 날짜 경계, 다음 계획", async () => {
  const task_id = await send(task);
  const b = await send({ ...task, title: "B", estimated_minutes: 20 });
  await send({
    ...task,
    title: "C",
    estimated_minutes: 10,
    due_date: "2026-12-18",
  });
  const deleted = await send({ ...task, title: "삭제" });
  const log = {
    op: "log",
    task_id,
    plan_id,
    started_at: "2026-12-16T23:55",
    ended_at: "2026-12-17T00:15",
    blocker_reason: "확인",
  };
  await send({ ...log, task_id: deleted });
  await send({ op: "deleteTask", plan_id, task_id: deleted, revision: 1 });
  await assert.rejects(send({ ...log, ended_at: log.started_at }));
  await send(log);
  await send({
    ...log,
    started_at: "2026-12-17T01:00",
    ended_at: "2026-12-17T01:25",
  });
  await send({
    ...log,
    task_id: b,
    ended_at: "2026-12-17T00:05",
    blocker_reason: "  ",
  });
  const tmp = await send(log);
  await send({ op: "deleteLog", id: tmp, task_id, plan_id, revision: 1 });
  const done = { op: "complete", task_id, plan_id, done: true };
  const key = crypto.randomUUID();
  await Promise.all(
    Array.from({ length: 12 }, (_, i) => send(i % 2 ? done : { ...done, key })),
  );
  assert.equal(
    (await tx(snapshot)).task_completions.filter((c) => c.task_id === task_id)
      .length,
    1,
  );
  await assert.rejects(send({ ...done, key, done: false }));
  const { metrics, rows } = await get();
  assert.deepEqual(metrics, {
    count: 3,
    done: 1,
    late: 1,
    blocked: 1,
    estimate: 60,
    actual: 55,
    diff: -5,
  });
  assert.deepEqual(rows[0].tags, ["DB", "UI"]);
  assert.equal((await get(due_date, due_date)).metrics.count, 2);
  await send({ ...done, done: false });
  await send({ ...done, key });
  assert.equal((await get()).metrics.done, 0);
  await send(done);
  assert.equal((await get()).metrics.done, 1);
  const improvement = "시간 추가";
  const source = await send({
    op: "review",
    plan_id,
    reflection: "회고",
    improvement,
  });
  const next = await send({ ...plan, source });
  const data = await tx(snapshot);
  assert.equal(
    data.plans.find((p) => p.id === next).applied_improvement,
    improvement,
  );
  assert.equal(data.reviews.find((r) => r.id === source).metrics.actual, 55);
  assert.equal(
    data.plan_versions.find((v) => v.plan_id === plan_id).estimated_minutes,
    50,
  );
  await assert.rejects(send({ op: "deleteReview", id: source, plan_id }));
});
test("배포 연결 검사 뒤 기존 기록과 중복 방지 키가 그대로 유지된다", async () => {
  const records = () =>
    tx(async (q) => ({
      data: await snapshot(q),
      keys: await q(
        "SELECT request_key FROM nextpage_t07.write_requests ORDER BY request_key",
      ),
    }));
  const before = await records();
  await verifyDiary(tx);
  assert.deepEqual(await records(), before);
});

test("서버 타이머 시작·중복 시작·일시정지·이어하기·완료와 실행 구간 보존", async () => {
  const p = await send({ ...plan, title: "타이머 검증" });
  const task_id = await send({ ...task, plan_id: p });
  const command = (op, extra = {}) =>
    send({ op, plan_id: p, task_id, ...extra });
  const read = async () => {
    const d = await tx(snapshot);
    return {
      task: d.tasks.find((t) => t.id === task_id),
      logs: d.execution_logs.filter(
        (l) => l.task_id === task_id && !l.deleted_at,
      ),
      data: d,
    };
  };
  await command("startTimer");
  const running = await read();
  assert.ok(running.task.timer_started_at);
  await command("startTimer");
  assert.equal(
    (await read()).task.timer_started_at,
    running.task.timer_started_at,
  );
  await tx((q) =>
    q(
      "UPDATE nextpage_t07.tasks SET timer_started_at=date_trunc('second',clock_timestamp()) - interval '125 seconds' WHERE id=$1",
      [task_id],
    ),
  );
  await Promise.all([command("pauseTimer"), command("pauseTimer")]);
  let paused = await read();
  assert.equal(paused.task.timer_started_at, null);
  assert.equal(paused.logs.length, 1);
  assert.equal(paused.logs[0].source, "timer");
  assert.equal(paused.logs[0].actual_minutes, 2);
  await command("logNote", {
    id: paused.logs[0].id,
    revision: 1,
    blocker_reason: "환경 확인",
    category: "환경 설정",
  });
  assert.equal((await read()).logs[0].started_at, paused.logs[0].started_at);
  await command("startTimer");
  await tx((q) =>
    q(
      "UPDATE nextpage_t07.tasks SET timer_started_at=date_trunc('second',clock_timestamp()) - interval '61 seconds' WHERE id=$1",
      [task_id],
    ),
  );
  await Promise.all([
    command("complete", { done: true }),
    command("complete", { done: true }),
  ]);
  const completed = await read();
  assert.equal(completed.task.timer_started_at, null);
  assert.equal(completed.logs.length, 2);
  assert.equal(summary(completed.data, p).metrics.actual, 3);
  assert.equal(summary(completed.data, p).metrics.done, 1);
  assert.equal(summary(completed.data, p).metrics.blocked, 1);
  await assert.rejects(command("startTimer"));
  await command("complete", { done: false });
  await command("startTimer");
  await command("deleteTask", { revision: 1 });
  const deleted = await read();
  assert.ok(deleted.task.deleted_at);
  assert.equal(deleted.task.timer_started_at, null);
  assert.equal(deleted.logs.length, 3);
});
