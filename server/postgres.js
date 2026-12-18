import postgres from "postgres";
let db;
export function connection() {
  const url = process.env.DATABASE_URL;
  if (!url) throw Error("DATABASE_URL missing");
  const local = ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
  if (!db)
    db = postgres(url, {
      max: 3,
      max_pipeline: 1,
      prepare: false,
      ssl: local ? false : "verify-full",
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
