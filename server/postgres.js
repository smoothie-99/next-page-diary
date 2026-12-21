import postgres from "postgres";
import { databaseTls } from "./database-tls.js";
let db;
export function connection() {
  const url = process.env.T07_DATABASE_URL;
  if (!url) throw Error("T07_DATABASE_URL missing");
  if (!db)
    db = postgres(url, {
      max: 3,
      max_pipeline: 1,
      prepare: false,
      ssl: databaseTls(new URL(url).hostname),
      connect_timeout: 7,
      idle_timeout: 15,
      onnotice: () => {},
    });
  return db;
}
export function transaction(fn) {
  return connection().begin((tx) =>
    fn(async (sql, args = []) => Array.from(await tx.unsafe(sql, args))),
  );
}
