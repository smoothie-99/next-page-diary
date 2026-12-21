import { Problem, snapshot } from "./diary.js";
import { kst } from "../src/metrics.js";

export const protocol = Object.freeze({
  question:
    "하루에 계획하는 할 일의 수를 제한하면 실제 완료 과제 수가 증가하는가?",
  metric: "완료 과제 수",
  unit: "개",
  calculation:
    "서울 날짜별 완료 시각을 기준으로, 기록 시점에 삭제되지 않은 계획·할 일의 미취소 완료 기록을 할 일 ID별 1회 집계. 기록 시점 값을 고정.",
  missing: "기록이 없는 날은 결측(0으로 대체하지 않음).",
  duplicates: "하루 한 번 저장, 같은 할 일 ID는 하루 1회.",
  outliers: "높거나 낮은 실제 값도 보존하고 사유를 기록.",
  rounding: "일별 수와 합계는 정수, 평균은 소수 첫째 자리 반올림.",
  weekStart: "월요일",
  before: "하루에 등록하는 할 일 수 제한 없음",
  after: "하루에 새로 계획하는 할 일은 최대 3개",
});
const fail = (message) => {
  throw new Problem(message, 409);
};
export async function observation(q) {
  const [row] = await q(
    "SELECT state FROM nextpage_t07.observations WHERE user_id=$1",
    [q.owner],
  );
  return row?.state ?? null;
}
export async function observe(q, body, now = new Date().toISOString()) {
  const day = kst(now).slice(0, 10);
  let state = await observation(q);
  if (body.op === "observeStart") {
    if (state) fail("이미 관찰을 시작했습니다.");
    state = { protocol, startedAt: now, days: [], change: null };
  } else {
    if (!state) fail("먼저 관찰을 시작하세요.");
    if (body.op === "observeChange") {
      if (state.days.length !== 2 || state.change)
        fail("2일차 이후 3일차 전에 한 번만 변경할 수 있습니다.");
      if (
        typeof body.reason !== "string" ||
        !body.reason.trim() ||
        body.reason.length > 500
      )
        fail("변경 이유를 입력하세요.");
      state.change = {
        at: now,
        before: protocol.before,
        after: protocol.after,
        reason: body.reason.trim(),
        basedOn: state.days.map((d) => d.date),
      };
    } else {
      if (state.days.length >= 5 || state.days.some((d) => d.date === day))
        fail("이미 오늘 기록했거나 5일 관찰이 끝났습니다.");
      if (state.days.length === 2 && !state.change)
        fail("3일차 전에 계획 규칙을 변경하세요.");
      const data = await snapshot(q);
      const plans = new Set(
        data.plans.filter((p) => !p.deleted_at).map((p) => p.id),
      );
      const tasks = new Set(
        data.tasks
          .filter((t) => !t.deleted_at && plans.has(t.plan_id))
          .map((t) => t.id),
      );
      const ids = [
        ...new Set(
          data.task_completions
            .filter(
              (c) =>
                !c.revoked_at &&
                tasks.has(c.task_id) &&
                kst(c.completed_at).slice(0, 10) === day,
            )
            .map((c) => c.task_id),
        ),
      ];
      if (
        typeof body.note !== "string" ||
        !body.note.trim() ||
        body.note.length > 500
      )
        fail("오늘 관찰 내용을 입력하세요.");
      state.days.push({
        date: day,
        recordedAt: now,
        count: ids.length,
        taskIds: ids,
        note: body.note.trim(),
        phase: state.change ? "after" : "before",
      });
    }
  }
  await q(
    "INSERT INTO nextpage_t07.observations(user_id,state) VALUES($1,$2::text::jsonb) ON CONFLICT(user_id) DO UPDATE SET state=excluded.state",
    [q.owner, JSON.stringify(state)],
  );
  return state;
}
