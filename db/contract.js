import { writeFile } from "node:fs/promises";
import { connection } from "../server/postgres.js";
const sql = connection();
const columns =
  await sql`select table_name,column_name,udt_name,is_nullable,column_default from information_schema.columns where table_schema='nextpage_t07' order by table_name,ordinal_position`;
if (!columns.length) throw Error("Run db:setup first");
const tables = {};
for (const c of columns) {
  const table = (tables[c.table_name] ??= { columns: {}, constraints: [] });
  table.columns[c.column_name] = {
    type: c.udt_name === "_text" ? "text[]" : c.udt_name,
    nullable: c.is_nullable === "YES",
    default: c.column_default,
  };
}
const constraints =
  await sql`select conrelid::regclass::text as name,pg_get_constraintdef(oid) as rule from pg_constraint where connamespace='nextpage_t07'::regnamespace and contype in ('p','f','u','c') order by name,rule`;
for (const c of constraints)
  tables[c.name.split(".").pop()].constraints.push(c.rule);
const indexes =
  await sql`select indexdef from pg_indexes where schemaname='nextpage_t07' and indexname='one_completion'`;
const contract = {
  version: 3,
  schema: "nextpage_t07",
  tables,
  partialIndexes: indexes.map((i) => i.indexdef),
  dateRules: {
    timeZone: "Asia/Seoul",
    date: "YYYY-MM-DD",
    timestamps:
      "timestamptz, input YYYY-MM-DDTHH:mm KST, output ISO with offset",
    period:
      "All active tasks of the selected plan by default. Optional due_date range inclusive on both ends. Include all active logs for those tasks.",
    unit: "minutes",
    actual_minutes:
      "Manual logs: positive whole minutes. Timer logs: exact start/end seconds, duration rounded to nearest whole minute (zero allowed).",
    timer:
      "tasks.timer_started_at is a server timestamp; pause/complete inserts one closed timer log and clears the timestamp atomically.",
    today: "server time in Asia/Seoul",
  },
  rules: {
    deleted:
      "Ignore deleted_at IS NOT NULL and descendants of deleted parents in live summaries. Export retains history.",
    plan: "Highest version is current, 1 is original.",
    done: "one active completion per task where revoked_at is null",
    late: "not done and due_date < today",
    blocked: "distinct tasks with at least one nonblank blocker_reason",
    estimate: "sum tasks.estimated_minutes",
    actual: "sum execution_logs.actual_minutes",
    diff: "actual - estimate",
    empty: 0,
    review:
      "Frozen metrics and evidence at save time, subsequent plan references source_review_id.",
  },
};
await writeFile(
  "contracts/pds-schema-v3.json",
  JSON.stringify(contract, null, 2) + "\n",
);
await sql.end();
