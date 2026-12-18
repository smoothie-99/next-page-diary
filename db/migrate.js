import { connection, transaction } from "../server/postgres.js";
import { readFile } from "node:fs/promises";
import { verifyDiary } from "./check.js";

const deploy = process.argv.includes("--deploy");
const checkOnly = process.argv.includes("--check");
let db;
let stage = "connect";
try {
  if (!process.env.DATABASE_URL) {
    console.error(
      "DATABASE_URL missing. Set the server variable before deploying.",
    );
    process.exit(1);
  }
  db = connection();
  const [schema] =
    await db`SELECT to_regnamespace('nextpage') IS NOT NULL AS present`;
  // Automatic deploys may initialize a new schema, never change an existing one.
  if (!checkOnly && (!deploy || !schema.present)) {
    stage = "schema";
    await db
      .unsafe(await readFile(new URL("./schema.sql", import.meta.url), "utf8"))
      .simple();
    console.log("nextpage schema ready");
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
