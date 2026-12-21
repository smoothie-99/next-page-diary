import { createHash } from "node:crypto";
import { summary, kst } from "../src/metrics.js";

export class Problem extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
function check(ok, msg = "입력값과 날짜를 확인해 주세요.", status = 400) {
  if (!ok) throw new Problem(msg, status);
}
function str(v, max = 100, optional = false) {
  if (optional && v == null) return null;
  check(
    typeof v === "string" &&
      v.length <= max &&
      !v.includes("\0") &&
      (optional || v.trim()),
  );
  return v.trim() || null;
}
function num(n, max = 525600) {
  check(Number.isInteger(n) && n > 0 && n <= max);
  return n;
}
function date(s) {
  check(
    typeof s === "string" &&
      /^[1-9]\d{3}-\d\d-\d\d$/.test(s) &&
      Number.isFinite(Date.parse(s)) &&
      new Date(s).toISOString().slice(0, 10) === s,
  );
  return s;
}
function time(s) {
  check(
    typeof s === "string" &&
      /^.{10}T([01]\d|2[0-3]):[0-5]\d$/.test(s) &&
      date(s.slice(0, 10)),
  );
  return s + "+09:00";
}
function uuid(v) {
  check(
    typeof v === "string" &&
      /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v),
  );
  return v;
}
const tables = [
  "plans",
  "plan_versions",
  "tasks",
  "execution_logs",
  "task_completions",
  "reviews",
];
// Scope every read to the authenticated owner, including deleted history and descendants.
const scopes = {
  plans: "r.owner_id=$1",
  plan_versions:
    "EXISTS (SELECT 1 FROM nextpage_t07.plans p WHERE p.id=r.plan_id AND p.owner_id=$1)",
  tasks:
    "EXISTS (SELECT 1 FROM nextpage_t07.plans p WHERE p.id=r.plan_id AND p.owner_id=$1)",
  reviews:
    "EXISTS (SELECT 1 FROM nextpage_t07.plans p WHERE p.id=r.plan_id AND p.owner_id=$1)",
  execution_logs:
    "EXISTS (SELECT 1 FROM nextpage_t07.tasks t JOIN nextpage_t07.plans p ON p.id=t.plan_id WHERE t.id=r.task_id AND p.owner_id=$1)",
  task_completions:
    "EXISTS (SELECT 1 FROM nextpage_t07.tasks t JOIN nextpage_t07.plans p ON p.id=t.plan_id WHERE t.id=r.task_id AND p.owner_id=$1)",
};
export async function snapshot(q) {
  const owner = uuid(q.owner);
  const [data] = await q(
    "SELECT " +
      tables
        .map(
          (table) =>
            "(SELECT coalesce(json_agg(r ORDER BY " +
            (table === "task_completions" ? "completed_at" : "created_at") +
            "),'[]') FROM nextpage_t07." +
            table +
            " r WHERE " +
            scopes[table] +
            ") AS " +
            table,
        )
        .join(","),
    [owner],
  );
  return {
    ...data,
    today: kst().slice(0, 10),
    schemaVersion: 3,
    timezone: "Asia/Seoul",
    unit: "minutes",
  };
}
export async function write(q, body) {
  check(body && typeof body === "object");
  const owner = uuid(q.owner);
  const { key, ...input } = body;
  uuid(key);
  const hash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  // Serialize writes only within the authenticated account.
  await q("SELECT id FROM nextpage_t07.users WHERE id=$1 FOR UPDATE", [owner]);
  const [prev] = await q(
    "SELECT * FROM nextpage_t07.write_requests WHERE request_key=$1 AND owner_id=$2",
    [key, owner],
  );
  if (prev) {
    check(prev.payload_hash === hash, "같은 요청 키의 내용이 다릅니다.", 409);
    return prev.result_id;
  }
  const result = await apply(q, input);
  await q(
    "INSERT INTO nextpage_t07.write_requests(request_key,payload_hash,result_id,owner_id) VALUES($1,$2,$3,$4)",
    [key, hash, result, owner],
  );
  return result;
}
// The account row lock serializes timer transitions, including repeated clicks.
async function stopTimer(q, task) {
  if (!task.timer_started_at) return;
  await q(
    `WITH stopped AS (
    UPDATE nextpage_t07.tasks SET timer_started_at=NULL WHERE id=$1 AND timer_started_at IS NOT NULL RETURNING id
  ), duration AS (
    SELECT id, $2::timestamptz AS started_at, greatest($2::timestamptz, date_trunc('second', clock_timestamp())) AS ended_at FROM stopped
  )
  INSERT INTO nextpage_t07.execution_logs(task_id, started_at, ended_at, actual_minutes, source)
  SELECT id, started_at, ended_at, round(extract(epoch FROM ended_at-started_at)/60)::int, 'timer' FROM duration`,
    [task.id, task.timer_started_at],
  );
}
async function apply(q, b) {
  const data = await snapshot(q);
  const find = (table, id) => {
    uuid(id);
    const item = data[table].find((t) => t.id === id && !t.deleted_at);
    check(item, "기록을 찾을 수 없습니다.", 404);
    return item;
  };
  const version = (v) =>
    check(
      v === b.revision,
      "기록이 바뀌었습니다. 새로고침 후 확인하세요.",
      409,
    );
  const getId = async (sql, args) =>
    (await q(sql + " RETURNING id", args))[0].id;
  const { op, id } = b;
  if (op === "plan") {
    let pid = id,
      ver = 1;
    if (pid) {
      find("plans", pid);
      ver =
        1 +
        Math.max(
          ...data.plan_versions
            .filter((t) => t.plan_id === pid)
            .map((t) => t.version),
        );
      version(ver - 1);
    } else {
      const source = b.source ? find("reviews", b.source) : null;
      if (source)
        check(
          !data.plans.some((p) => p.source_review_id === source.id),
          "이미 연결한 계획입니다.",
          409,
        );
      pid = await getId(
        "INSERT INTO nextpage_t07.plans(source_review_id,applied_improvement,owner_id) VALUES($1,$2,$3)",
        [source?.id ?? null, source?.improvement ?? null, q.owner],
      );
    }
    check(date(b.start_date) <= date(b.end_date));
    await q(
      "INSERT INTO nextpage_t07.plan_versions(plan_id,version,title,start_date,end_date,priority,success_criteria,estimated_minutes,change_reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [
        pid,
        ver,
        str(b.title),
        b.start_date,
        b.end_date,
        num(b.priority, 3),
        str(b.success_criteria, 500),
        num(b.estimated_minutes),
        str(b.change_reason, 200, true),
      ],
    );
    return pid;
  }
  const p = find("plans", b.plan_id);
  if (op === "deletePlan") {
    check(
      !data.reviews.some(
        (r) =>
          r.plan_id === p.id &&
          data.plans.some((x) => x.source_review_id === r.id),
      ),
      "후속 계획이 연결된 계획입니다.",
      409,
    );
    version(
      Math.max(
        ...data.plan_versions
          .filter((v) => v.plan_id === p.id)
          .map((v) => v.version),
      ),
    );
    for (const task of data.tasks.filter(
      (t) => t.plan_id === p.id && !t.deleted_at,
    ))
      await stopTimer(q, task);
    await q(
      "UPDATE nextpage_t07.plans SET deleted_at=now(),source_review_id=NULL WHERE id=$1",
      [p.id],
    );
    return p.id;
  }
  if (op === "review") {
    const from = b.from ? date(b.from) : null,
      to = b.to ? date(b.to) : null;
    check(!from || !to || from <= to);
    const { rows, metrics } = summary(data, p.id, from, to);
    return getId(
      "INSERT INTO nextpage_t07.reviews(plan_id,period_from,period_to,as_of_kst,metrics,evidence,reflection,improvement) VALUES($1,$2,$3,$4,$5::text::jsonb,$6::text::jsonb,$7,$8)",
      [
        p.id,
        from,
        to,
        data.today,
        JSON.stringify(metrics),
        JSON.stringify(rows),
        str(b.reflection, 800),
        str(b.improvement, 200),
      ],
    );
  }
  if (op === "deleteReview") {
    check(find("reviews", id).plan_id === p.id);
    check(
      !data.plans.some((x) => x.source_review_id === id),
      "후속 계획에 연결된 회고입니다.",
      409,
    );
    await q("UPDATE nextpage_t07.reviews SET deleted_at=now() WHERE id=$1", [
      id,
    ]);
    return id;
  }
  if (op === "task") {
    const tags = [
      ...new Set(
        (str(b.tags, 180, true) || "")
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      ),
    ];
    const args = [
      str(b.title),
      date(b.due_date),
      num(b.priority, 3),
      tags,
      num(b.estimated_minutes),
    ];
    if (!id)
      return getId(
        "INSERT INTO nextpage_t07.tasks(title,due_date,priority,tags,estimated_minutes,plan_id) VALUES($1,$2,$3,$4,$5,$6)",
        [...args, p.id],
      );
    const t = find("tasks", id);
    check(t.plan_id === p.id);
    version(t.revision);
    return getId(
      "UPDATE nextpage_t07.tasks SET title=$1,due_date=$2,priority=$3,tags=$4,estimated_minutes=$5,revision=revision+1 WHERE id=$6",
      [...args, id],
    );
  }
  const t = find("tasks", b.task_id);
  check(t.plan_id === p.id);
  if (op === "startTimer") {
    check(
      !data.task_completions.some((c) => c.task_id === t.id && !c.revoked_at),
      "완료한 일은 완료 취소 후 시작하세요.",
      409,
    );
    if (!t.timer_started_at)
      await q(
        "UPDATE nextpage_t07.tasks SET timer_started_at=date_trunc('second',clock_timestamp()) WHERE id=$1",
        [t.id],
      );
    return t.id;
  }
  if (op === "pauseTimer") {
    await stopTimer(q, t);
    return t.id;
  }
  if (op === "deleteTask") {
    version(t.revision);
    await stopTimer(q, t);
    await q("UPDATE nextpage_t07.tasks SET deleted_at=now() WHERE id=$1", [
      t.id,
    ]);
    return t.id;
  }
  if (op === "complete") {
    check(typeof b.done === "boolean");
    if (b.done) {
      await stopTimer(q, t);
      await q(
        "INSERT INTO nextpage_t07.task_completions(task_id) VALUES($1) ON CONFLICT DO NOTHING",
        [t.id],
      );
    } else
      await q(
        "UPDATE nextpage_t07.task_completions SET revoked_at=now() WHERE task_id=$1 AND revoked_at IS NULL",
        [t.id],
      );
    return t.id;
  }
  check(op === "log" || op === "deleteLog" || op === "logNote");
  if (op === "logNote") {
    const l = find("execution_logs", id);
    check(l.task_id === t.id);
    version(l.revision);
    const reason = str(b.blocker_reason, 500, true);
    return getId(
      "UPDATE nextpage_t07.execution_logs SET blocker_reason=$1,category=$2,revision=revision+1 WHERE id=$3",
      [reason, reason ? str(b.category, 40, true) : null, id],
    );
  }
  if (id || op === "deleteLog") {
    const l = find("execution_logs", id);
    check(l.task_id === t.id);
    version(l.revision);
    if (op === "deleteLog") {
      await q(
        "UPDATE nextpage_t07.execution_logs SET deleted_at=now() WHERE id=$1",
        [id],
      );
      return id;
    }
  }
  const start = time(b.started_at),
    end = time(b.ended_at);
  const reason = str(b.blocker_reason, 500, true);
  const values = [
    start,
    end,
    num((Date.parse(end) - Date.parse(start)) / 60000),
    reason,
    reason ? str(b.category, 40, true) : null,
  ];
  if (!id)
    return getId(
      "INSERT INTO nextpage_t07.execution_logs(started_at,ended_at,actual_minutes,blocker_reason,category,task_id) VALUES($1,$2,$3,$4,$5,$6)",
      [...values, t.id],
    );
  return getId(
    "UPDATE nextpage_t07.execution_logs SET source='manual',started_at=$1,ended_at=$2,actual_minutes=$3,blocker_reason=$4,category=$5,revision=revision+1 WHERE id=$6",
    [...values, id],
  );
}
