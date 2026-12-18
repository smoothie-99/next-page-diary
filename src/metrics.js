/** @param {number|string} [value] */
export function kst(value = Date.now()) {
  return new Date(new Date(value).getTime() + 32400000)
    .toISOString()
    .slice(0, 16);
}
export function summary(data, id, from = "", to = "") {
  const map = new Map();
  for (const t of data.tasks)
    if (
      !t.deleted_at &&
      t.plan_id === id &&
      (!from || t.due_date >= from) &&
      (!to || t.due_date <= to)
    )
      map.set(t.id, { ...t, logs: [], actual: 0, done: false, blocked: false });
  for (const c of data.task_completions)
    if (!c.revoked_at && map.has(c.task_id)) {
      const row = map.get(c.task_id);
      row.done = true;
      row.completed = c.completed_at;
    }
  for (const l of data.execution_logs) {
    const t = map.get(l.task_id);
    if (t && !l.deleted_at) {
      t.logs.push(l);
      t.actual += l.actual_minutes;
      if (l.blocker_reason?.trim()) t.blocked = true;
    }
  }
  const rows = [...map.values()];
  const metrics = {
    count: rows.length,
    done: 0,
    late: 0,
    blocked: 0,
    estimate: 0,
    actual: 0,
    diff: 0,
  };
  for (const t of rows) {
    t.late = !t.done && t.due_date < data.today;
    t.diff = t.actual - t.estimated_minutes;
    metrics.done += Number(t.done);
    metrics.late += Number(t.late);
    metrics.blocked += Number(t.blocked);
    metrics.estimate += t.estimated_minutes;
    metrics.actual += t.actual;
    metrics.diff += t.diff;
  }
  return { rows, metrics };
}
