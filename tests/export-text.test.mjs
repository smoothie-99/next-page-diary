import test from "node:test";
import assert from "node:assert/strict";
import { exportText } from "../server/export-text.js";

test("TXT는 원본을 바꾸지 않고 서울 시간, 삭제 및 수정 이력과 회고를 표시한다", () => {
  const input = {
    today: "2026-12-19",
    plans: [{ id: "p", applied_improvement: "사전 확인" }],
    plan_versions: [
      { plan_id: "p", version: 1, title: "최초" },
      { plan_id: "p", version: 2, title: "수정" },
    ],
    tasks: [
      {
        id: "t",
        plan_id: "p",
        title: "작업",
        deleted_at: "2026-12-18T15:00:00Z",
      },
    ],
    execution_logs: [
      {
        id: "l",
        task_id: "t",
        started_at: "2026-12-18T14:59:00Z",
        ended_at: "2026-12-18T15:01:00Z",
        actual_minutes: 2,
        blocker_reason: "<script>alert(1)</script>",
      },
    ],
    task_completions: [
      { id: "c", task_id: "t", revoked_at: "2026-12-18T15:05:00Z" },
    ],
    reviews: [
      {
        id: "r",
        plan_id: "p",
        metrics: { diff: -3 },
        evidence: [{ id: "t", logs: [{ id: "l" }] }],
      },
    ],
  };
  const original = structuredClone(input);
  const out = exportText(input);
  assert.deepEqual(input, original);
  for (const text of [
    "최초",
    "수정",
    "(삭제됨)",
    "2026-12-18 23:59:00 KST",
    "2026-12-19 00:01:00 KST",
    "실제 시간: 2분",
    "차이: -3분",
    "완료 취소 시각",
    "사전 확인",
    "<script>alert(1)</script>",
    "근거 기록",
  ])
    assert.ok(out.includes(text), text);
  assert.match(exportText({ today: "2026-12-19" }), /기록 없음/);
});
