// Human-readable companion to the unchanged, lossless JSON export.
const labels = {
  id: "ID",
  plan_id: "계획 ID",
  task_id: "할 일 ID",
  source_review_id: "이전 회고 ID",
  applied_improvement: "반영한 개선점",
  version: "버전",
  title: "제목",
  start_date: "시작일",
  end_date: "종료일",
  due_date: "마감일",
  priority: "우선순위",
  success_criteria: "성공 기준",
  estimated_minutes: "예상 시간",
  actual_minutes: "실제 시간",
  change_reason: "수정 사유",
  tags: "태그",
  revision: "수정 번호",
  started_at: "시작 시각",
  ended_at: "종료 시각",
  blocker_reason: "막힘 사유",
  category: "막힘 분류",
  source: "기록 방식",
  created_at: "등록 시각",
  deleted_at: "삭제 시각",
  timer_started_at: "타이머 시작 시각",
  completed_at: "완료 시각",
  revoked_at: "완료 취소 시각",
  period_from: "회고 시작일",
  period_to: "회고 종료일",
  as_of_kst: "회고 기준일",
  metrics: "집계",
  evidence: "근거 기록",
  reflection: "회고",
  improvement: "다음 개선점",
  count: "계획한 할 일 수",
  done: "완료",
  late: "지연",
  blocked: "막힘",
  estimate: "예상 시간",
  actual: "실제 시간",
  diff: "차이",
  logs: "실행 기록",
  completed: "완료 시각",
};
const timeKeys = new Set([
  "estimate",
  "actual",
  "diff",
  "estimated_minutes",
  "actual_minutes",
]);
const timestamp = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
function value(key, input) {
  if (input == null || input === "") return "—";
  if (key === "priority")
    return { 1: "낮음", 2: "보통", 3: "높음" }[input] ?? String(input);
  if (key === "source")
    return { manual: "직접 입력", timer: "타이머" }[input] ?? String(input);
  if (timeKeys.has(key) && typeof input === "number") return input + "분";
  if (
    (key.endsWith("_at") || key === "completed") &&
    typeof input === "string" &&
    /^\d{4}-\d{2}-\d{2}T/.test(input) &&
    Number.isFinite(Date.parse(input))
  )
    return timestamp.format(new Date(input)) + " KST";
  if (typeof input === "boolean") return input ? "예" : "아니오";
  return String(input);
}
function record(obj, indent = "  ") {
  return Object.entries(obj).flatMap(([key, input]) => {
    const label = labels[key] ?? key;
    if (Array.isArray(input)) {
      if (!input.length) return [indent + label + ": 없음"];
      if (input.every((v) => typeof v !== "object"))
        return [
          indent + label + ": " + input.map((v) => value(key, v)).join(", "),
        ];
      return [
        indent + label + ":",
        ...input.flatMap((v, i) => [
          indent + "  [" + (i + 1) + "]",
          ...record(v, indent + "    "),
        ]),
      ];
    }
    if (input && typeof input === "object")
      return [indent + label + ":", ...record(input, indent + "  ")];
    return [
      indent +
        label +
        ": " +
        value(key, input).replace(/\r?\n/g, "\n" + indent + "  "),
    ];
  });
}
export function exportText(data) {
  const versions = data.plan_versions ?? [];
  const tasks = data.tasks ?? [];
  const planName = (id) =>
    versions
      .filter((v) => v.plan_id === id)
      .sort((a, b) => b.version - a.version)[0]?.title ?? id;
  const taskName = (id) => tasks.find((t) => t.id === id)?.title ?? id;
  const sections = [
    ["PLAN · 계획", data.plans, (p) => planName(p.id)],
    [
      "PLAN · 계획 수정 이력 (최초 계획 포함)",
      versions,
      (v) => v.title + " · v" + v.version,
    ],
    ["PLAN · 할 일", tasks, (t) => t.title + " / " + planName(t.plan_id)],
    ["DO · 실행 기록", data.execution_logs, (l) => taskName(l.task_id)],
    [
      "DO · 완료·완료 취소 이력",
      data.task_completions,
      (c) => taskName(c.task_id),
    ],
    ["SEE · 회고 및 다음 계획", data.reviews, (r) => planName(r.plan_id)],
  ];
  const lines = [
    "다음장 · Plan / Do / See",
    "내보낸 날짜: " + data.today,
    "날짜·시각: 서울(Asia/Seoul) · 시간 단위: 분",
    "삭제된 기록 및 변경 이력 포함 · 원본 데이터 검증/백업은 JSON 이용",
  ];
  for (const [title, rows = [], heading] of sections) {
    lines.push(
      "",
      "━━━━━━━━━━━━━━━━━━━━━━━━",
      title + " (" + rows.length + "건)",
      "━━━━━━━━━━━━━━━━━━━━━━━━",
    );
    if (!rows.length) lines.push("기록 없음");
    rows.forEach((r, i) => {
      lines.push(
        "",
        "[" + (i + 1) + "] " + heading(r) + (r.deleted_at ? " (삭제됨)" : ""),
        ...record(r),
      );
    });
  }
  if (data.observation)
    lines.push("", "5일 관찰", JSON.stringify(data.observation, null, 2));
  return (lines.join("\n") + "\n").replace(/\r?\n/g, "\r\n");
}
