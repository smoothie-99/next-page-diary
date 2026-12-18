// Serve the built client with the real Vercel handler, against disposable local PostgreSQL only.
import { preview } from "vite";
import handle from "../api/diary.js";
if (
  !["localhost", "127.0.0.1"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  )
)
  throw Error("local only");
await preview({
  configFile: false,
  preview: { host: "127.0.0.1", port: 5190, strictPort: true },
  plugins: [
    {
      name: "api",
      configurePreviewServer(s) {
        s.middlewares.use("/api/diary", handle);
      },
    },
  ],
});
