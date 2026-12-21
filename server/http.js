import { exportText } from "./export-text.js";
import { Problem, write, snapshot } from "./diary.js";
import { authenticate, authAction } from "./auth.js";
import { observe, observation } from "./observation.js";
const authOps = ["signup", "login", "logout", "password", "deleteAccount"];
export function handler(connect, { secure = true } = {}) {
  return async (req, res) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const send = (status, data) => {
      res.statusCode = status;
      res.end(JSON.stringify(data));
    };
    try {
      if (!["GET", "POST"].includes(req.method))
        return send(405, { error: "지원하지 않는 요청입니다." });
      let body;
      if (req.method === "POST") {
        if (
          req.headers["content-type"]?.split(";")[0] !== "application/json" ||
          ["cross-site", "same-site"].includes(req.headers["sec-fetch-site"])
        )
          throw new Problem("잘못된 요청입니다.", 403);
        if (req.body === undefined) {
          let raw = "";
          req.setEncoding("utf8");
          for await (const chunk of req) {
            raw += chunk;
            if (raw.length > 12000) throw new Problem("입력이 너무 깁니다.");
          }
          try {
            body = JSON.parse(raw);
          } catch {
            throw new Problem("JSON 형식을 확인하세요.");
          }
        } else body = req.body;
        if (!body || JSON.stringify(body).length > 12000)
          throw new Problem("입력을 확인하세요.");
      }
      const url = new URL(req.url || "/", "http://localhost");
      // Reject browser cross-origin mutations even if they are same-site.
      if (req.method === "POST" && req.headers.origin) {
        const expected = (secure ? "https://" : "http://") + req.headers.host;
        if (req.headers.origin !== expected)
          throw new Problem("잘못된 요청입니다.", 403);
      }
      if (body && authOps.includes(body.op)) {
        const { setCookie, status, ...result } = await connect((q) =>
          authAction(q, body, req, secure),
        );
        if (setCookie) res.setHeader("Set-Cookie", setCookie);
        return send(status || 200, result);
      }
      const result = await connect(async (q) => {
        const { user } = await authenticate(q, req, secure);
        if (url.searchParams.get("auth") === "1" && !body) return { user };
        const record = url.searchParams.get("record");
        if (record && !body) {
          const data = await snapshot(q);
          const plan = data.plans.find((p) => p.id === record && !p.deleted_at);
          if (!plan) throw new Problem("기록을 찾을 수 없습니다.", 404);
          return {
            plan,
            versions: data.plan_versions.filter((v) => v.plan_id === plan.id),
          };
        }
        const isObserve =
          body &&
          ["observeStart", "observeChange", "observeDay"].includes(body.op);
        const id = body && !isObserve ? await write(q, body) : undefined;
        const obs = isObserve ? await observe(q, body) : await observation(q);
        return { ...(await snapshot(q)), observation: obs, user, id };
      });
      const format =
        req.method === "GET"
          ? new URL(req.url || "/", "http://localhost").searchParams.get(
              "export",
            )
          : null;
      if (format === "txt") {
        const content = exportText(result);
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.setHeader(
          "Content-Disposition",
          'attachment; filename="pds-export-' + result.today + '.txt"',
        );
        res.statusCode = 200;
        return res.end(content);
      }
      if (format === "1")
        res.setHeader(
          "Content-Disposition",
          'attachment; filename="pds-export-' + result.today + '.json"',
        );
      send(200, result);
    } catch (err) {
      if (err instanceof Problem) send(err.status, { error: err.message });
      else
        send(503, {
          error: "저장소에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.",
        });
    }
  };
}
