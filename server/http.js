import { exportText } from "./export-text.js";
import { Problem, write, snapshot } from "./diary.js";
export function handler(connect) {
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
          req.headers["sec-fetch-site"] === "cross-site"
        )
          throw new Problem("잘못된 요청입니다.");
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
      const result = await connect(async (q) => {
        const id = body ? await write(q, body) : undefined;
        return { ...(await snapshot(q)), id };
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
