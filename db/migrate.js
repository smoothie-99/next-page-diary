import { connection } from "../server/postgres.js";
import { readFile } from "node:fs/promises";
try {
  const db = connection();
  await db
    .unsafe(await readFile(new URL("./schema.sql", import.meta.url), "utf8"))
    .simple();
  console.log("nextpage schema ready");
  await db.end();
} catch (err) {
  console.error("DB setup failed", err.code || "Check DATABASE_URL");
  process.exit(1);
}
