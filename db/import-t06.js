import { readFile } from "node:fs/promises";
import { connection, transaction } from "../server/postgres.js";
import { username } from "../server/auth.js";
import { importT06 } from "./import-data.js";

let db;
try {
  const [file, name] = process.argv.slice(2);
  if (!file || !name) throw Error("usage");
  const data = JSON.parse(await readFile(file, "utf8"));
  db = connection();
  const counts = await transaction(async (q) => {
    const [user] = await q(
      "SELECT id FROM nextpage_t07.users WHERE username=$1 FOR UPDATE",
      [username(name)],
    );
    if (!user) throw Error("ACCOUNT_NOT_FOUND");
    return importT06(q, user.id, data);
  });
  console.log("T06 import committed; counts:", JSON.stringify(counts));
} catch (e) {
  console.error(
    "Import failed. No partial changes committed. Verify path, account, schema, and an original T06 JSON export.",
  );
  process.exitCode = 1;
} finally {
  await db?.end({ timeout: 2 }).catch(() => {});
}
