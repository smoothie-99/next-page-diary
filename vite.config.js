import { defineConfig } from "vite";
import { readFile } from "node:fs/promises";
import { handler } from "./server/http.js";
import { transaction } from "./server/postgres.js";
async function local() {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite(process.env.PDS_TEST ? "memory://" : ".data/t07");
  await db.exec(await readFile("db/schema.sql", "utf8"));
  return (fn) =>
    db.transaction((tx) =>
      fn(async (sql, args) => (await tx.query(sql, args)).rows),
    );
}
async function attach(server) {
  const connect = process.env.PDS_USE_POSTGRES ? transaction : await local();
  server.middlewares.use("/api/diary", handler(connect, { secure:false }));
}
export default defineConfig({
  server: {
    fs: {
      deny: [".env", ".env.*", "**/.git/**", "**/.data/**", "**/*.{crt,pem}"],
    },
  },
  plugins: [
    {
      name: "diary-api",
      configureServer: attach,
      configurePreviewServer: attach,
    },
  ],
});
