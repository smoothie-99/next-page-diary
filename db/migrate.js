import { connection, transaction } from "../server/postgres.js";
import { readFile } from "node:fs/promises";
import { verifyDiary } from "./check.js";

const checkOnly = process.argv.includes("--check");
let db;
let stage = "connect";
const revision = process.env.VERCEL_GIT_COMMIT_SHA ?? "";
const target = ["production", "preview", "development"].includes(
  process.env.VERCEL_ENV,
)
  ? process.env.VERCEL_ENV
  : "unknown";
console.log(
  "NextPage build",
  target,
  /^[a-f0-9]{40}$/i.test(revision) ? revision.slice(0, 7) : "unversioned",
);
try {
  if (!process.env.T07_DATABASE_URL) {
    console.error(
      "T07_DATABASE_URL missing. Set the server variable before deploying.",
    );
    process.exit(1);
  }
  db = connection();
  const { ssl } = db.options;
  const trust = !ssl
    ? "local"
    : Array.isArray(ssl.ca)
      ? "node+supabase"
      : "node";
  console.log("NextPage DB trust", trust);
  // Apply idempotent schema additions on fresh and existing DBs.
  if (!checkOnly) {
    stage = "schema";
    await db
      .unsafe(await readFile(new URL("./schema.sql", import.meta.url), "utf8"))
      .simple();
    console.log("nextpage_t07 schema ready");
  }
  stage = "read/write/rollback";
  await verifyDiary(transaction);
  console.log("NextPage DB OK (Plan, Do, See, rollback)");
} catch (err) {
  // Never log the URI, SQL, driver message or user records.
  const code = /^[A-Z0-9_]{3,40}$/.test(err.code) ? err.code : "CHECK_FAILED";
  console.error("NextPage DB failed", stage, code);
  process.exitCode = 1;
} finally {
  await db?.end({ timeout: 2 });
}
