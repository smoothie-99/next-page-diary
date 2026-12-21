// Administrative migration only; never exposed by the HTTP API.
const tables = [
  "plans",
  "plan_versions",
  "tasks",
  "execution_logs",
  "task_completions",
  "reviews",
];
export async function importT06(q, owner, data) {
  if (data?.schemaVersion !== 2 || tables.some((t) => !Array.isArray(data[t])))
    throw Error("Invalid T06 export");
  await q("SELECT id FROM nextpage_t07.users WHERE id=$1 FOR UPDATE", [owner]);
  if (
    (
      await q(
        "SELECT 1 FROM nextpage_t07.imports WHERE user_id=$1 UNION ALL SELECT 1 FROM nextpage_t07.plans WHERE owner_id=$1",
        [owner],
      )
    ).length
  )
    throw Error("Target not empty or previously imported");
  const plans = new Set(data.plans.map((r) => r.id)),
    tasks = new Set(data.tasks.map((r) => r.id)),
    reviews = new Set(data.reviews.map((r) => r.id));
  if (
    data.plan_versions.some((r) => !plans.has(r.plan_id)) ||
    data.tasks.some((r) => !plans.has(r.plan_id)) ||
    data.reviews.some((r) => !plans.has(r.plan_id)) ||
    data.execution_logs.some((r) => !tasks.has(r.task_id)) ||
    data.task_completions.some((r) => !tasks.has(r.task_id)) ||
    data.plans.some(
      (r) => r.source_review_id && !reviews.has(r.source_review_id),
    )
  )
    throw Error("Cross-export references");
  for (const table of tables) {
    for (const row of data[table]) {
      const item = { ...row };
      if (table === "plans") {
        item.owner_id = owner;
        item.source_review_id = null;
      }
      if (table === "execution_logs") item.source ??= "manual";
      await q(
        "INSERT INTO nextpage_t07." +
          table +
          " SELECT * FROM jsonb_populate_record(NULL::nextpage_t07." +
          table +
          ",$1::text::jsonb)",
        [JSON.stringify(item)],
      );
    }
  }
  for (const row of data.plans)
    if (row.source_review_id)
      await q(
        "UPDATE nextpage_t07.plans SET source_review_id=$1 WHERE id=$2 AND owner_id=$3",
        [row.source_review_id, row.id, owner],
      );
  await q("INSERT INTO nextpage_t07.imports(user_id) VALUES($1)", [owner]);
  return Object.fromEntries(tables.map((t) => [t, data[t].length]));
}
