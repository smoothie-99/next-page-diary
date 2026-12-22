import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import {
  BookOpen,
  Download,
  Plus,
  Info,
  Clock3,
  CalendarDays,
  History,
  Pencil,
  Trash2,
  Search,
  SlidersHorizontal,
  ChevronDown,
  ChevronRight,
  ArrowRight,
  Bookmark,
  Flag,
  X,
  Check,
  NotebookPen,
  Play,
  Pause,
} from "lucide-react";
import "@fontsource/noto-serif-kr/700.css";
import "@fontsource/noto-sans-kr/400.css";
import Home from "./Home";
import { AuthGate, AccountPanel, ObservationPanel } from "./Auth";

import { validDate } from "./calendar";
import "./style.css";
import "./home.css";
import "./lists.css";
import "./auth.css";
import { summary, kst } from "./metrics";

type RecordBase = {
  id: string;
  deleted_at?: string;
  created_at: string;
  revision: number;
};
export type Plan = RecordBase & {
  plan_id: string;
  version: number;
  title: string;
  start_date: string;
  end_date: string;
  priority: number;
  estimated_minutes: number;
  success_criteria: string;
  change_reason: string;
  source_review_id: string;
  applied_improvement: string;
};
type Log = RecordBase & {
  task_id: string;
  started_at: string;
  ended_at: string;
  actual_minutes: number;
  category: string;
  blocker_reason: string;
  source?: "manual" | "timer";
};
export type Row = RecordBase & {
  title: string;
  due_date: string;
  priority: number;
  tags: string[];
  estimated_minutes: number;
  logs: Log[];
  timer_started_at?: string | null;
  actual: number;
  done: boolean;
  blocked: boolean;
  late: boolean;
  completed: string;
  diff: number;
};
const labels = {
  count: "계획",
  done: "완료",
  late: "지연",
  blocked: "막힘",
  estimate: "예상 시간",
  actual: "실제 시간",
  diff: "차이",
};
type Metric = keyof typeof labels;
type Review = RecordBase & {
  plan_id: string;
  as_of_kst: string;
  period_from: string;
  period_to: string;
  metrics: Record<Metric, number>;
  evidence: Row[];
  reflection: string;
  improvement: string;
};
export type Data = {
  plans: Plan[];
  plan_versions: Plan[];
  reviews: Review[];
  today: string;
  id: string;
};
type Action = Record<string, unknown>;
export type Save = (body: Action, after?: (id: string) => void) => void;
const priorities = ["", "낮음", "보통", "높음"];
const stamp = (s: string) => kst(s).replace("T", " ");
function durationText(total: number) {
  const n = Math.abs(total);
  const parts = [
    Math.floor(n / 60) ? Math.floor(n / 60) + "시간" : "",
    n % 60 || !n ? (n % 60) + "분" : "",
  ];
  return (total < 0 ? "−" : "") + parts.filter(Boolean).join(" ");
}
const signed = (v: number) => (v > 0 ? "+" : "") + durationText(v);
const dateText = (s: string) => s.replaceAll("-", ".");
const fields = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const values = new FormData(e.currentTarget);
  if (values.has("hours")) {
    const total =
      Number(values.get("hours")) * 60 + Number(values.get("minutes"));
    values.set("estimated_minutes", String(total));
    values.delete("hours");
    values.delete("minutes");
  }
  return Object.fromEntries(
    [...values].map(([k, v]) => [
      k,
      ["priority", "estimated_minutes"].includes(k) ? Number(v) : String(v),
    ]),
  );
};
function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      className={title === "수정 이력" ? "historyDialog" : ""}
      ref={ref}
      aria-label={title}
      onCancel={close}
    >
      <div className="between">
        <h2>{title}</h2>
        <button aria-label="닫기" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function DurationInput({ value = 0 }: { value?: number }) {
  const [hours, setHours] = useState(String(Math.floor(value / 60)));
  const [minutes, setMinutes] = useState(String(value % 60));
  const total = Number(hours) * 60 + Number(minutes);
  return (
    <fieldset className="duration">
      <legend>예상 시간</legend>
      <div>
        <label>
          <input
            type="number"
            name="hours"
            aria-label="예상 시간의 시간"
            min={0}
            max={8760}
            value={hours}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setHours(e.target.value)}
          />
          시간
        </label>
        <label>
          <input
            type="number"
            name="minutes"
            aria-label="예상 시간의 분"
            min={total ? 0 : 1}
            required={!Number(hours)}
            max={Number(hours) === 8760 ? 0 : 59}
            value={minutes}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setMinutes(e.target.value)}
          />
          분
        </label>
      </div>
    </fieldset>
  );
}
function Comparison({ versions }: { versions: Plan[] }) {
  const [right, setRight] = useState(versions.length - 1);
  const [left, setLeft] = useState(0);
  const one = versions[left],
    two = versions[right];
  const [all, toggle] = useState(false);
  const rows = [
    ["title", "계획 이름"],
    ["start_date", "시작일"],
    ["end_date", "종료일"],
    ["priority", "우선순위"],
    ["success_criteria", "성공 기준"],
    ["estimated_minutes", "예상 시간"],
  ] as const;
  const changes = rows.filter(([key]) => one[key] !== two[key]);
  const showAll = all || !changes.length;
  const label = (i: number) =>
    "v" +
    (i + 1) +
    (i === 0 ? " · 최초" : i === versions.length - 1 ? " · 현재" : "");
  const value = (v: Plan, key: (typeof rows)[number][0]) =>
    key === "priority"
      ? priorities[v.priority]
      : key === "estimated_minutes"
        ? durationText(v.estimated_minutes)
        : v[key];
  if (versions.length === 1)
    return (
      <>
        <p>
          아직 수정한 내용이 없어요. 계획을 편집하면 바뀐 항목을 비교할 수
          있어요.
        </p>
        <h3>최초 계획 · {stamp(one.created_at)}</h3>
        {rows.map(([key, name]) => (
          <div className="between original" key={key}>
            <b>{name}</b>
            {value(one, key)}
          </div>
        ))}
      </>
    );
  return (
    <>
      <div className="comparePick">
        <label>
          이전 계획
          <select
            value={left}
            onChange={(e) => setLeft(Number(e.target.value))}
          >
            {versions.slice(0, right).map((_, i) => (
              <option key={i} value={i}>
                {label(i)}
              </option>
            ))}
          </select>
          <small>{stamp(one.created_at)}</small>
        </label>
        <ArrowRight />
        <label>
          비교할 계획
          <select
            value={right}
            onChange={(e) => {
              const v = Number(e.target.value);
              setRight(v);
              setLeft((i) => Math.min(i, v - 1));
            }}
          >
            {versions.map(
              (_, i) =>
                i > 0 && (
                  <option key={i} value={i}>
                    {label(i)}
                  </option>
                ),
            )}
          </select>
          <small>{stamp(two.created_at)}</small>
        </label>
      </div>
      <div className="between">
        <b>바뀐 항목 {changes.length}개</b>
        {changes.length > 0 && changes.length < rows.length && (
          <button onClick={() => toggle(!all)}>
            {all ? "변경만 보기" : "전체 항목 보기"}
          </button>
        )}
      </div>
      <div className="compareTable">
        {(showAll ? rows : changes).map(([key, name]) => (
          <div key={key} className={one[key] !== two[key] ? "changed" : ""}>
            <small>{name}</small>
            <span>{value(one, key)}</span>
            <ArrowRight />
            <span>{value(two, key)}</span>
          </div>
        ))}
      </div>
      {two.change_reason && (
        <p className="note">
          v{two.version} 변경 이유 · {two.change_reason}
        </p>
      )}
      {versions.length > 2 && (
        <>
          <h3>수정 내역</h3>
          {versions
            .slice(1)
            .reverse()
            .map((v) => (
              <button
                key={v.version}
                className="between revision"
                onClick={() => {
                  setLeft(v.version - 2);
                  setRight(v.version - 1);
                  document.querySelector(".historyDialog")?.scrollTo(0, 0);
                }}
              >
                <b>
                  v{v.version - 1} → v{v.version}
                </b>
                {v.change_reason || "수정 전후 비교"}
                <small>{stamp(v.created_at)}</small>
              </button>
            ))}
        </>
      )}
    </>
  );
}
function Editor({
  parents,
  defaultDate,
  plan,
  task,
  source,
  save,
  remove,
}: {
  parents?: Plan[];
  defaultDate?: string;
  plan?: Plan;
  task?: Row;
  source?: Review;
  save: Save;
  remove: () => void;
}) {
  const item = task || plan;
  return (
    <form
      onSubmit={(e) =>
        save({
          op: task ? "task" : "plan",
          id: item?.id,
          source: source?.id,
          revision: task ? task.revision : plan?.version,
          ...fields(e),
        })
      }
    >
      {!item?.id && (
        <small className="formHint">
          {task
            ? "선택한 계획 안에서 실제로 할 작업을 하나 적어 주세요."
            : "하루 또는 여러 날의 목표를 적어 주세요. 저장한 뒤 세부 할 일을 추가할 수 있어요."}
        </small>
      )}
      {parents && (
        <label>
          {" "}
          소속 계획
          <select
            name="plan_id"
            required
            defaultValue={parents.length === 1 ? parents[0].id : ""}
          >
            <option value="" disabled>
              계획을 선택하세요
            </option>
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} · {p.start_date}
              </option>
            ))}
          </select>
        </label>
      )}
      {source && <p className="note">지난 회고 · {source.improvement}</p>}
      <label>
        {task ? "할 일 이름" : "계획 이름"}
        <input
          placeholder={
            task
              ? "예) 보험계약법 기출 20문제 풀기"
              : "예) 이번 주 손해사정사 1차 공부"
          }
          autoFocus
          required
          name="title"
          maxLength={100}
          defaultValue={item?.title}
        />
      </label>
      {task ? (
        <>
          <label>
            마감일
            <input
              required
              name="due_date"
              type="date"
              defaultValue={task.due_date}
            />
          </label>
          <label>
            태그 (쉼표로 구분)
            <input
              maxLength={180}
              name="tags"
              defaultValue={task.tags?.join(", ")}
            />
          </label>
        </>
      ) : (
        <>
          <div className="pair">
            {["start_date", "end_date"].map((key, i) => (
              <label key={key}>
                {i ? "종료일" : "시작일"}
                <input
                  required
                  name={key}
                  type="date"
                  defaultValue={
                    (i ? plan?.end_date : plan?.start_date) ??
                    defaultDate ??
                    kst().slice(0, 10)
                  }
                />
              </label>
            ))}
          </div>
          <label>
            성공 기준
            <textarea
              required
              name="success_criteria"
              placeholder="예) 기출 100문제를 풀고 오답을 정리하기"
              maxLength={500}
              defaultValue={plan?.success_criteria ?? source?.improvement}
            />
          </label>
          {plan && (
            <label>
              변경 이유
              <input name="change_reason" maxLength={200} />
            </label>
          )}
        </>
      )}
      <div className="pair">
        <label>
          우선순위
          <select name="priority" defaultValue={item?.priority || 2}>
            {[3, 2, 1].map((i) => (
              <option key={i} value={i}>
                {priorities[i]}
              </option>
            ))}
          </select>
        </label>
        <DurationInput value={item?.estimated_minutes} />
      </div>
      <button className="primary">{task ? "할 일" : "계획"} 저장</button>
      {item?.id && (
        <button type="button" className="warn" onClick={remove}>
          <Trash2 /> {task ? "할 일" : "계획"} 삭제
        </button>
      )}
    </form>
  );
}
const inProgress = (row: Row) => !!row.timer_started_at || row.logs.length > 0;
const taskStatus = (row: Row) =>
  row.done
    ? "완료"
    : row.timer_started_at
      ? "실행 중"
      : row.logs.length
        ? "일시정지"
        : "미시작";
const clockText = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
function TimerPanel({ row, save }: { row: Row; save: Save }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    if (!row.timer_started_at || row.done) return;
    const interval = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(interval);
  }, [row.timer_started_at, row.done]);
  const running = !row.done && !!row.timer_started_at;
  const elapsed = running
    ? Math.max(0, Math.floor((now - Date.parse(row.timer_started_at!)) / 1000))
    : 0;
  const recorded = row.logs.reduce(
    (sum, l) =>
      sum +
      Math.max(
        0,
        Math.round((Date.parse(l.ended_at) - Date.parse(l.started_at)) / 1000),
      ),
    0,
  );
  return (
    <div className={"timerPanel " + (running ? "isRunning" : "")}>
      <div className="between">
        <span className="timerState">
          {running && <i className="timerDot" />} {taskStatus(row)}
        </span>
        <small>{running ? "이번 실행" : "누적 실행"}</small>
      </div>
      <strong className="timerClock" aria-label="실행 시간">
        {clockText(running ? elapsed : recorded)}
      </strong>
      {running && (
        <small>
          누적 {clockText(recorded + elapsed)} · 시작{" "}
          {stamp(row.timer_started_at!)}
        </small>
      )}
      <div className="timerActions">
        {!row.done && (
          <button
            className="primary"
            onClick={() =>
              save({
                op: running ? "pauseTimer" : "startTimer",
                task_id: row.id,
              })
            }
          >
            {running ? <Pause /> : <Play />}
            {running ? "일시정지" : inProgress(row) ? "이어하기" : "시작하기"}
          </button>
        )}
        <button
          className="outline"
          onClick={() =>
            save({ op: "complete", task_id: row.id, done: !row.done })
          }
        >
          {row.done ? "완료 취소" : "완료하기"}
        </button>
      </div>
      <small>
        {running
          ? "일시정지 또는 완료하면 실행 기록이 저장돼요. 새로고침해도 계속 측정됩니다."
          : "이전에 작업한 시간은 아래에서 직접 기록할 수 있어요."}
      </small>
    </div>
  );
}
function Logs({ row, save }: { row: Row; save?: Save }) {
  const [edit, setEdit] = useState<Log>();
  const [start, setStart] = useState(kst(Date.now() - 1800000));
  const [end, setEnd] = useState(kst());
  const duration =
    (Date.parse(end + "+09:00") - Date.parse(start + "+09:00")) / 60000;
  function choose(l?: Log) {
    setEdit(l);
    setStart(l ? kst(l.started_at) : kst(Date.now() - 1800000));
    setEnd(l ? kst(l.ended_at) : kst());
  }
  return (
    <section className="sheet">
      <h2>
        <Clock3 /> 실행 기록 <i />
      </h2>
      <h3>{row.title}</h3>
      {save && <TimerPanel row={row} save={save} />}
      {save && (
        <form
          key={edit?.id || "new"}
          onSubmit={(e) => {
            const form = e.currentTarget;
            save(
              {
                op: edit?.source === "timer" ? "logNote" : "log",
                task_id: row.id,
                id: edit?.id,
                revision: edit?.revision,
                ...fields(e),
              },
              () => {
                form.reset();
                choose();
              },
            );
          }}
        >
          <div className="manualLabel">
            {edit ? "저장된 기록 수정" : "지난 실행 직접 입력"}
          </div>
          <div className="dates">
            <label>
              시작 · 서울
              <input
                type="datetime-local"
                name="started_at"
                disabled={edit?.source === "timer"}
                required
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
            <label>
              종료 · 서울
              <input
                type="datetime-local"
                name="ended_at"
                disabled={edit?.source === "timer"}
                required
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>
          </div>
          <div className="between line">
            <span>예상 {durationText(row.estimated_minutes)}</span>
            {edit?.source === "timer" ? (
              <span>타이머 기록 · 막힘 사유만 수정</span>
            ) : duration > 0 ? (
              <>
                <span>이번 실행 {durationText(duration)}</span>
                <b className="tag">
                  저장 시{" "}
                  {signed(
                    row.actual -
                      (edit?.actual_minutes || 0) +
                      duration -
                      row.estimated_minutes,
                  )}
                </b>
              </>
            ) : (
              <span className="warn">종료 시각을 확인하세요</span>
            )}
          </div>
          <label>
            막힌 이유{" "}
            <textarea
              maxLength={500}
              name="blocker_reason"
              placeholder="없으면 비워 두세요"
              defaultValue={edit?.blocker_reason || ""}
            />
          </label>
          <label>
            막힘 분류
            <select name="category" defaultValue={edit?.category || ""}>
              <option value="">선택 안 함</option>
              {[
                "환경 설정",
                "기술적 오류",
                "요구사항 변경",
                "예상 시간 부족",
                "집중력 저하",
                "기타",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <button
            disabled={edit?.source !== "timer" && !(duration > 0)}
            className="primary"
          >
            {edit ? "기록 수정" : "실행 기록 저장"}
          </button>
          {edit && (
            <button type="button" onClick={() => choose()}>
              수정 취소
            </button>
          )}
        </form>
      )}
      <h4>
        저장된 실행 {row.logs.length}건 · {durationText(row.actual)}
      </h4>
      {row.logs
        .slice()
        .reverse()
        .map((l) => (
          <article key={l.id}>
            <b>{durationText(l.actual_minutes)}</b>
            {l.source === "timer" && (
              <small>
                {" "}
                · 타이머{" "}
                {clockText(
                  Math.max(
                    0,
                    Math.round(
                      (Date.parse(l.ended_at) - Date.parse(l.started_at)) /
                        1000,
                    ),
                  ),
                )}
              </small>
            )}{" "}
            · {stamp(l.started_at)} ~ {stamp(l.ended_at)}
            <p>
              {l.category} {l.blocker_reason}
            </p>
            {save && (
              <div className="tools">
                <button onClick={() => choose(l)}>
                  <Pencil />
                  수정
                </button>
                <button
                  onClick={() =>
                    confirm("이 실행 기록을 삭제할까요?") &&
                    save(
                      {
                        op: "deleteLog",
                        id: l.id,
                        revision: l.revision,
                        task_id: row.id,
                      },
                      () => choose(),
                    )
                  }
                >
                  <Trash2 />
                  삭제
                </button>
              </div>
            )}
          </article>
        ))}
    </section>
  );
}
function Tasks({
  focus,
  rows,
  plan,
  save,
  edit,
  doTab,
  go,
}: {
  focus?: string;
  rows: Row[];
  plan: Plan;
  save: Save;
  edit: (row: Row) => void;
  doTab: boolean;
  go: (tab: number) => void;
}) {
  const target =
    rows.find((t) => t.id === focus) ??
    (doTab ? rows.find((t) => !t.done && t.timer_started_at) : undefined);
  const [selected, select] = useState(target?.id || "");
  const lastTab = useRef(doTab);
  useEffect(() => {
    if (doTab !== lastTab.current) {
      lastTab.current = doTab;
      if (!doTab) {
        reset();
        setScope("new");
      } else {
        reset();
        const running = rows.find((r) => !r.done && r.timer_started_at);
        if (running) {
          select(running.id);
          setScope("active");
        }
      }
    }
  }, [doTab]);
  const [query, search] = useState(""),
    [filters, filter] = useState(false),
    [status, state] = useState(""),
    [priority, rank] = useState(""),
    [tag, setTag] = useState(""),
    [day, setDay] = useState(""),
    [sort, order] = useState("due");
  const [scope, setScope] = useState(
    target?.done ? "done" : target && inProgress(target) ? "active" : "new",
  );
  const [lastLogged, mark] = useState("");
  const lastCount = useRef(rows.length);
  useEffect(() => {
    if (rows.length > lastCount.current)
      switchView("new", rows[rows.length - 1].id);
    lastCount.current = rows.length;
  }, [rows.length]);
  const pending = rows.filter((t) => !t.done);
  const fresh = pending.filter((t) => !inProgress(t));
  const recent = pending.find((t) => t.id === lastLogged && t.logs.length);
  function reset() {
    mark("");
    search("");
    state("");
    rank("");
    setTag("");
    setDay("");
    filter(false);
  }
  function switchView(next: string, id = "") {
    reset();
    select(id);
    setScope(next);
  }
  function jump(id: string) {
    switchView(
      rows.some((t) => t.id === id && inProgress(t)) ? "active" : "new",
      id,
    );
    go(1);
    if (innerWidth < 820)
      requestAnimationFrame(() =>
        document
          .querySelector(".sheet")
          ?.scrollIntoView({ behavior: "smooth" }),
      );
  }
  const list = rows
    .filter(
      (t) =>
        !doTab ||
        (scope === "done"
          ? t.done
          : !t.done && (scope === "new" ? !inProgress(t) : inProgress(t))),
    )
    .filter(
      (t) =>
        (!status ||
          (status === "open"
            ? !t.done
            : t[status as "done" | "late" | "blocked"])) &&
        (!priority || t.priority === Number(priority)) &&
        (!tag || t.tags.includes(tag)) &&
        (!day || t.due_date === day) &&
        [t.title, ...t.tags]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase().trim()),
    )
    .sort(
      (a, b) =>
        (sort === "time"
          ? b.estimated_minutes - a.estimated_minutes
          : sort === "priority"
            ? b.priority - a.priority
            : 0) ||
        a.due_date.localeCompare(b.due_date) ||
        b.priority - a.priority ||
        a.created_at.localeCompare(b.created_at) ||
        a.id.localeCompare(b.id),
    );
  const row =
    list.find((t) => t.id === selected) ?? list.find((t) => !t.done) ?? list[0];
  return (
    <div className="grid">
      <section className="taskList">
        <div className="between">
          <h2>
            {doTab
              ? scope === "done"
                ? "완료한 일"
                : scope === "active"
                  ? "진행 중인 일"
                  : "시작할 일"
              : "이 계획의 할 일"}{" "}
            <small>
              {doTab
                ? list.length + "개"
                : rows.length - pending.length + " / " + rows.length + " 완료"}
            </small>
          </h2>
          <button
            className="primary"
            onClick={() => edit({ due_date: plan.end_date } as Row)}
          >
            <Plus />할 일 추가
          </button>
        </div>
        {doTab ? (
          <>
            <div className="scopes">
              {[
                ["new", "미시작", fresh.length],
                ["active", "진행 중", pending.length - fresh.length],
                ["done", "완료", rows.length - pending.length],
              ].map(([k, name, n]) => (
                <button
                  key={k}
                  aria-pressed={scope === k}
                  onClick={() => switchView(String(k))}
                >
                  {name} {n}
                </button>
              ))}
            </div>
            <p className="hint">
              {scope === "new"
                ? "시작하기를 누르면 타이머가 실행돼요. 직접 기록하거나 이미 끝낸 일도 체크할 수 있어요."
                : scope === "done"
                  ? "완료를 취소하면 실행 기록에 따라 일시정지 또는 미시작으로 돌아가요."
                  : "실행 중인 일은 타이머를 멈추거나 완료하고, 일시정지한 일은 이어서 시작하세요."}
            </p>
          </>
        ) : (
          <p className="hint">
            이 목표를 위해 할 일을 추가하세요. 할 일을 선택하면 실행 시간을
            기록할 수 있어요.
          </p>
        )}
        {doTab && scope === "new" && recent && (
          <div className="note between" role="status">
            <span>‘{recent.title}’ 기록을 저장했어요.</span>
            <div className="tools">
              <button onClick={() => switchView("active", recent.id)}>
                기록 확인
              </button>
              <button
                className="outline"
                onClick={() =>
                  save({ op: "complete", task_id: recent.id, done: true }, () =>
                    mark(""),
                  )
                }
              >
                <Check />
                완료 처리
              </button>
            </div>
          </div>
        )}
        <div className="tools line">
          <div className="search">
            <Search />
            <input
              type="search"
              placeholder="할 일 검색"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <button onClick={() => filter(!filters)} aria-expanded={filters}>
            <SlidersHorizontal />
            필터{(status || day || tag || priority) && " •"}
          </button>
          <select
            aria-label="정렬 기준"
            value={sort}
            onChange={(e) => order(e.target.value)}
          >
            <option value="due">마감일순</option>
            <option value="priority">우선순위순</option>
            <option value="time">예상 시간 긴 순</option>
          </select>
        </div>
        {filters && (
          <div className="tools filters">
            {!doTab && (
              <select
                aria-label="상태"
                value={status}
                onChange={(e) => state(e.target.value)}
              >
                <option value="">전체 상태</option>
                <option value="open">진행 중</option>
                <option value="done">완료</option>
                <option value="late">지연</option>
                <option value="blocked">막힘</option>
              </select>
            )}
            <select
              aria-label="우선순위"
              value={priority}
              onChange={(e) => rank(e.target.value)}
            >
              <option value="">모든 우선순위</option>
              {[3, 2, 1].map((i) => (
                <option key={i} value={i}>
                  {priorities[i]}
                </option>
              ))}
            </select>
            <select
              aria-label="태그"
              value={tag}
              onChange={(e) => setTag(e.target.value)}
            >
              <option value="">모든 태그</option>
              {[...new Set(rows.flatMap((t) => t.tags))].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <input
              type="date"
              aria-label="마감일"
              value={day}
              onChange={(e) => setDay(e.target.value)}
            />
            <button
              onClick={() => {
                state("");
                rank("");
                setTag("");
                setDay("");
                search("");
              }}
            >
              초기화
            </button>
          </div>
        )}
        {!list.length && (
          <p>
            {doTab && rows.length && scope !== "done" && !pending.length
              ? "모두 완료했어요. See에서 회고를 남겨 보세요."
              : doTab && rows.length && scope === "new" && !fresh.length
                ? "모두 시작했어요. 진행 중에서 이어서 기록하세요."
                : rows.length
                  ? "조건에 맞는 할 일이 없습니다."
                  : "첫 할 일을 추가해 보세요."}
          </p>
        )}
        {!!list.length && (
          <div className="taskHead" aria-hidden="true">
            <span />
            <div className="taskColumns">
              <span className="taskTitle">할 일</span>
              <span className="badges">{doTab ? "상태" : "태그"}</span>
              <span className="taskDue">마감일</span>
              <span className="taskEstimate">예상 시간</span>
              <span className="taskPriority">우선순위</span>
            </div>
            <span />
          </div>
        )}
        {list.map((t) => (
          <div
            className={
              "task " +
              (doTab ? "timerTask " : "") +
              (row === t ? "chosen" : "")
            }
            key={t.id}
          >
            <button
              className={"box " + (t.done ? "checked" : "")}
              role="checkbox"
              aria-checked={t.done}
              aria-label={t.title + " 완료"}
              onClick={() =>
                save({ op: "complete", task_id: t.id, done: !t.done })
              }
            >
              {t.done && <Check />}
            </button>
            <button
              className="pick taskColumns"
              onClick={() => {
                select(t.id);
                if (innerWidth < 820)
                  document
                    .querySelector(".sheet")
                    ?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              <span className={"taskTitle " + (t.done ? "strike" : "")}>
                {t.title}
              </span>
              <span className="badges">
                {doTab && (
                  <small className="tag timerStatus">
                    {!t.done && t.timer_started_at && (
                      <i className="timerDot" />
                    )}{" "}
                    {taskStatus(t)}
                  </small>
                )}
                {!doTab &&
                  t.tags.map((v) => (
                    <small className="tag" key={v}>
                      {v}
                    </small>
                  ))}
              </span>
              <small className={"taskDue " + (t.late ? "warn" : "")}>
                <span>{dateText(t.due_date)}</span>
                {t.late && <span className="dueNote">지연</span>}
              </small>
              <small className="taskEstimate">
                {durationText(t.estimated_minutes)}
              </small>
              <small className="taskPriority">{priorities[t.priority]}</small>
            </button>
            <div className="taskActions">
              {doTab && !t.done && (
                <button
                  className="timerQuick"
                  aria-label={
                    t.title +
                    (t.timer_started_at
                      ? " 일시정지"
                      : inProgress(t)
                        ? " 이어하기"
                        : " 시작하기")
                  }
                  onClick={() =>
                    save(
                      {
                        op: t.timer_started_at ? "pauseTimer" : "startTimer",
                        task_id: t.id,
                      },
                      () => switchView("active", t.id),
                    )
                  }
                >
                  {t.timer_started_at ? <Pause /> : <Play />}
                </button>
              )}
              <button
                className="taskEdit"
                aria-label={t.title + " 편집"}
                onClick={() => edit(t)}
              >
                <Pencil />
              </button>
            </div>
          </div>
        ))}
        {doTab && (
          <>
            <details className="space">
              <summary>
                지난 실행 기록 · {rows.reduce((n, t) => n + t.logs.length, 0)}건
              </summary>
              {rows.some((t) => t.logs.length) && (
                <div className="timeline historyHead" aria-hidden="true">
                  <span>실행 일시 · 서울</span>
                  <span>할 일</span>
                  <span>소요 시간</span>
                  <span />
                </div>
              )}
              {rows
                .flatMap((t) => t.logs.map((l) => ({ t, l })))
                .sort(
                  (a, b) =>
                    Date.parse(b.l.started_at) - Date.parse(a.l.started_at),
                )
                .map(({ t, l }) => (
                  <button
                    key={l.id}
                    className="timeline"
                    onClick={() => {
                      switchView(t.done ? "done" : "active", t.id);
                      requestAnimationFrame(() =>
                        document
                          .querySelector(".sheet")
                          ?.scrollIntoView({ behavior: "smooth" }),
                      );
                    }}
                  >
                    <span className="historyDate">
                      <span>{stamp(l.started_at)}</span>
                      <small>~ {stamp(l.ended_at)}</small>
                    </span>
                    <span className="historyTitle">{t.title}</span>
                    <span className="historyDuration">
                      {durationText(l.actual_minutes)}
                    </span>
                    <ChevronRight />
                  </button>
                ))}
            </details>
          </>
        )}
      </section>
      {!doTab ? (
        <section className="sheet overview">
          <h2>
            <NotebookPen />
            계획 한눈에 보기
          </h2>
          <div className="between">
            <span>계획 전체 예상</span>
            <b>{durationText(plan.estimated_minutes)}</b>
          </div>
          <div className="between">
            <span>할 일 예상 합계</span>
            <b>
              {durationText(
                rows.reduce((sum, t) => sum + t.estimated_minutes, 0),
              )}
            </b>
          </div>
          <div className="between">
            <span>실제 기록 합계</span>
            <b>{durationText(rows.reduce((sum, t) => sum + t.actual, 0))}</b>
          </div>
          {row ? (
            <div className="current">
              <small>{taskStatus(row)} · 선택한 할 일</small>
              <h3>{row.title}</h3>
              <p>
                예상 {durationText(row.estimated_minutes)} · 실제{" "}
                {durationText(row.actual)}
              </p>
              <button
                className="primary"
                onClick={() => {
                  if (row.done) {
                    switchView("done", row.id);
                    go(1);
                  } else jump(row.id);
                }}
              >
                {row.done
                  ? "완료 기록 보기"
                  : row.logs.length
                    ? "이어서 기록하기"
                    : "실행 기록하기"}
                <ArrowRight />
              </button>
            </div>
          ) : (
            <p>할 일을 추가하면 이곳에서 실행 기록을 시작할 수 있어요.</p>
          )}
          {rows.length > 0 && !pending.length && (
            <button onClick={() => go(2)}>
              회고 작성하기 <ArrowRight />
            </button>
          )}
        </section>
      ) : row ? (
        <Logs
          key={row.id}
          row={row}
          save={(values, after) =>
            save(values, (id) => {
              if (values.op === "startTimer" || values.op === "pauseTimer")
                switchView("active", row.id);
              if (values.op === "complete")
                switchView(
                  values.done ? "done" : inProgress(row) ? "active" : "new",
                  row.id,
                );
              if (scope === "new" && values.op === "log") mark(row.id);
              after?.(id);
            })
          }
        />
      ) : (
        <section className="sheet">
          <h2>
            <Clock3 />
            실행 기록
          </h2>
          {rows.length > 0 && pending.length === 0 ? (
            <button className="primary" onClick={() => go(2)}>
              회고 작성하기
              <ArrowRight />
            </button>
          ) : scope === "new" && !fresh.length && pending.length ? (
            <button className="primary" onClick={() => switchView("active")}>
              진행 중인 일 보기
              <ArrowRight />
            </button>
          ) : (
            <p>할 일을 선택하면 이곳에서 실제 작업 시간을 기록할 수 있어요.</p>
          )}
        </section>
      )}
    </div>
  );
}
function See({
  data,
  plan,
  save,
  next,
  history,
  move,
  initial,
}: {
  initial: string;
  data: Data;
  plan: Plan;
  save: Save;
  next: (r: Review) => void;
  history: () => void;
  move: (id: string) => void;
}) {
  const [from, a] = useState(""),
    [to, b] = useState(""),
    [selected, choose] = useState<Metric>("diff"),
    [detail, open] = useState<Row>(),
    [saved, view] = useState(initial);
  const reviews = data.reviews
    .filter((r) => !r.deleted_at && r.plan_id === plan.id)
    .reverse();
  const r = reviews.find((x) => x.id === saved);
  const { metrics, rows }: { metrics: Review["metrics"]; rows: Row[] } = r
    ? { metrics: r.metrics, rows: r.evidence }
    : summary(data, plan.id, from, to);
  const peak = rows.reduce(
    (v, t) => Math.max(v, t.actual, t.estimated_minutes),
    1,
  );
  const evidence = rows.filter((t) =>
    selected === "actual"
      ? t.logs.length
      : ["done", "blocked", "late"].includes(selected)
        ? t[selected as "late" | "done" | "blocked"]
        : true,
  );
  const reasons = new Map<string, Set<string>>();
  for (const t of rows)
    for (const l of t.logs)
      if (l.blocker_reason) {
        const key = l.category || l.blocker_reason;
        if (!reasons.has(key)) reasons.set(key, new Set());
        reasons.get(key)!.add(t.id);
      }
  const linked = data.plans.find(
    (p) => !p.deleted_at && p.source_review_id === r?.id && r,
  );
  const [reason, setReason] = useState("");
  const [draft, draftSet] = useState<Review>();
  const chooseValue = (k: Metric, reason = "") => {
    choose(k);
    setReason(reason);
    requestAnimationFrame(() => document.getElementById("evidence")?.focus());
  };
  function change(id: string) {
    view(id);
    setReason("");
    draftSet(undefined);
  }
  return (
    <>
      <div className="tools filters">
        <select
          aria-label="회고 선택"
          value={saved}
          onChange={(e) => change(e.target.value)}
        >
          <option value="">현재 집계</option>
          {reviews.map((v, i) => (
            <option key={v.id} value={v.id}>
              저장한 회고 {reviews.length - i} · {stamp(v.created_at)}
            </option>
          ))}
        </select>
        {r ? (
          <span>
            마감일 {r.period_from || "전체"} ~ {r.period_to || "전체"} ·{" "}
            {r.as_of_kst} 기준
          </span>
        ) : (
          <>
            마감일 기준
            <input
              aria-label="조회 시작일"
              type="date"
              value={from}
              onChange={(e) => {
                a(e.target.value);
                setReason("");
              }}
            />
            ~
            <input
              aria-label="조회 종료일"
              type="date"
              value={to}
              onChange={(e) => {
                b(e.target.value);
                setReason("");
              }}
            />
            <button
              onClick={() => {
                a("");
                b("");
                setReason("");
              }}
            >
              전체 기간
            </button>
          </>
        )}
      </div>
      {!r && from && to && from > to ? (
        <p className="warn">기간을 확인해 주세요.</p>
      ) : (
        <>
          <div className="stats">
            {(Object.keys(labels) as Metric[]).map((key, i) => (
              <button
                key={key}
                aria-pressed={key === selected}
                onClick={() => chooseValue(key)}
              >
                {labels[key]}
                <strong>
                  {key === "diff"
                    ? signed(metrics.diff)
                    : i < 4
                      ? metrics[key] + "개"
                      : durationText(metrics[key])}{" "}
                  <ChevronRight />
                </strong>
              </button>
            ))}
          </div>
          <div className="grid">
            <section id="evidence" tabIndex={-1}>
              <h2>{reason || labels[selected]} 근거</h2>
              <div className="ledger head">
                <span className="ledgerTitle">할 일</span>
                <span className="ledgerDate">마감일</span>
                <span>예상</span>
                <span>실제</span>
                <span>차이</span>
              </div>
              {evidence
                .filter((t) => !reason || reasons.get(reason)?.has(t.id))
                .map((t) => (
                  <button key={t.id} className="ledger" onClick={() => open(t)}>
                    <span className="ledgerTitle">
                      {t.title}
                      <small>
                        {taskStatus(t)}
                        {t.done && " · " + stamp(t.completed)}
                      </small>
                      {selected === "blocked" &&
                        t.logs.map(
                          (l) =>
                            l.blocker_reason && (
                              <small key={l.id}>{l.blocker_reason}</small>
                            ),
                        )}
                    </span>
                    <span className={"ledgerDate " + (t.late ? "warn" : "")}>
                      {dateText(t.due_date)}
                    </span>
                    <span>
                      {durationText(t.estimated_minutes)}
                      <span
                        className="bar estimated"
                        style={{
                          width: (t.estimated_minutes / peak) * 100 + "%",
                        }}
                      />
                    </span>
                    <span>
                      {durationText(t.actual)}
                      <span
                        className="bar"
                        style={{ width: (t.actual / peak) * 100 + "%" }}
                      />
                    </span>
                    <b className={t.diff > 0 ? "warn" : ""}>{signed(t.diff)}</b>
                    <ChevronRight />
                  </button>
                ))}
              {!evidence.length && <p>해당하는 기록이 없습니다.</p>}
              <button className="space" onClick={history}>
                <History />
                최초 계획과 비교하기 <ArrowRight />
              </button>
            </section>
            <section className="sheet">
              <h2>
                <Bookmark />
                막힌 이유
              </h2>
              {[...reasons]
                .sort((a, b) => b[1].size - a[1].size)
                .map(([key, ids]) => (
                  <button
                    className="between reason"
                    key={key}
                    onClick={() => chooseValue("blocked", key)}
                  >
                    {key}
                    <b>{ids.size}개 할 일 ›</b>
                  </button>
                ))}
              {!reasons.size && <p>기록된 막힘이 없어요.</p>}
              {r ? (
                <>
                  <h3>이번에 배운 점</h3>
                  <p>{r.reflection}</p>
                  <h3>다음 계획에 반영할 한 줄</h3>
                  <p>{r.improvement}</p>
                  {linked ? (
                    <button className="primary" onClick={() => move(linked.id)}>
                      연결된 계획 보기 <ArrowRight />
                    </button>
                  ) : (
                    <button className="primary" onClick={() => next(r)}>
                      다음 계획에 반영하기 <ArrowRight />
                    </button>
                  )}
                  <div className="tools space">
                    <button
                      onClick={() => {
                        a(r.period_from || "");
                        b(r.period_to || "");
                        change("");
                        draftSet(r);
                      }}
                    >
                      수정본 작성
                    </button>
                    {!linked && (
                      <button
                        onClick={() =>
                          confirm("저장한 회고를 삭제할까요?") &&
                          save({ op: "deleteReview", id: r.id }, () =>
                            change(""),
                          )
                        }
                      >
                        회고 삭제
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <form
                  key={draft?.id || "current"}
                  onSubmit={(e) =>
                    save({ op: "review", from, to, ...fields(e) }, change)
                  }
                >
                  <label>
                    이번에 배운 점
                    <textarea
                      required
                      maxLength={800}
                      name="reflection"
                      defaultValue={draft?.reflection}
                      placeholder="예상과 달랐던 이유를 적어 보세요."
                    />
                  </label>
                  <label>
                    다음 계획에 반영할 한 줄
                    <textarea
                      required
                      maxLength={200}
                      name="improvement"
                      defaultValue={draft?.improvement}
                      placeholder="다음에는 무엇을 바꿀까요?"
                    />
                  </label>
                  <button className="primary">
                    {draft ? "수정본을 새 회고로 저장" : "회고 저장"}{" "}
                    <ArrowRight />
                  </button>
                </form>
              )}
            </section>
          </div>
        </>
      )}
      {detail && (
        <Dialog title="근거 기록" close={() => open(undefined)}>
          <Logs row={detail} />
        </Dialog>
      )}
    </>
  );
}
const tabs = ["Plan  계획", "Do  실행", "See  회고"];
function Guide() {
  return (
    <ol className="intro">
      <li>
        <b>01　계획 세우기</b>
        <span>이번 주 자격증 공부</span>
        <small>기출 문제 풀기와 오답 정리를 할 일로 추가해요.</small>
      </li>
      <li>
        <b>02　실행 기록하기</b>
        <span>기출 문제 풀기 · 1시간 20분</span>
        <small>예상한 1시간보다 20분 더 걸린 이유를 적어요.</small>
      </li>
      <li>
        <b>03　회고하기</b>
        <span>다음엔 20분 더 잡기</span>
        <small>예상보다 오래 걸린 이유를 다음 계획에 반영해요.</small>
      </li>
    </ol>
  );
}
function App({
  user,
  signedOut,
}: {
  user: { id: string; username: string };
  signedOut: () => void;
}) {
  const [date, pickDate] = useState(
    new URLSearchParams(location.search).get("day"),
  );
  const [focus, setFocus] = useState<string>();
  const [pickTab, setPickTab] = useState(0);
  const [data, setData] = useState<Data>(),
    [tab, setTab] = useState(0),
    [modal, show] = useState(""),
    [task, edit] = useState<Row>(),
    [source, setSource] = useState<Review>();
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [message, say] = useState("");
  const [opened, setOpened] = useState("");
  const [chosen, select] = useState(
    new URLSearchParams(location.search).get("plan"),
  );
  const retry = useRef<{ body: Action; after?: (id: string) => void } | null>(
    null,
  );
  const lock = useRef(false);
  const plans =
    data?.plans
      .filter((x) => !x.deleted_at)
      .map((p) => ({
        ...p,
        ...data.plan_versions
          .filter((v) => v.plan_id === p.id)
          .sort((a, b) => b.version - a.version)[0],
      })) || [];
  const plan = plans.find((p) => p.id === chosen);
  const current = plan && data ? summary(data, plan.id) : undefined;
  const day =
    date && validDate(date) ? date : (data?.today ?? kst().slice(0, 10));
  function pick(v: string) {
    pickDate(v);
    window.history.replaceState(
      { calendarOpenedOn: data?.today },
      "",
      "?day=" + v,
    );
  }
  function navigate(id: string | null, section = 0, taskId?: string) {
    setOpened("");
    setFocus(taskId);
    select(id);
    setTab(section);
    close();
    const url = id ? "?plan=" + id : "?day=" + day;
    if (location.search !== url)
      window.history.pushState(
        id ? null : { calendarOpenedOn: data?.today },
        "",
        url,
      );
    window.scrollTo(0, 0);
  }
  function move(id: string) {
    navigate(id);
  }
  function chooseTab(i: number) {
    if (plan) {
      setTab(i);
      setFocus(undefined);
      setOpened("");
      return;
    }
    if (plans.length === 1) {
      navigate(plans[0].id, i);
      return;
    }
    setPickTab(i);
    show("계획 선택");
  }
  useEffect(() => {
    const onBack = () => {
      const params = new URLSearchParams(location.search);
      select(params.get("plan"));
      pickDate(params.get("day"));
      setOpened("");
      setFocus(undefined);
      setTab(0);
      close();
    };
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, []);
  function close() {
    retry.current = null;
    show("");
    edit(undefined);
    setSource(undefined);
    fail("");
  }
  async function request(body?: Action, after?: (id: string) => void) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    fail("");
    say("");
    try {
      const response = await fetch("/api/diary", {
        signal: AbortSignal.timeout(15000),
        ...(body
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            }
          : {}),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 401) {
          signedOut();
          return;
        }
        if (response.status >= 500) throw Error();
        retry.current = null;
        fail(result.error || "저장하지 못했습니다.");
        return;
      }
      if (!Array.isArray(result.plans)) throw Error();
      retry.current = null;
      // A fresh date link is intentional. A tab carried over from yesterday
      // should reopen on the new server-side Seoul day.
      if (!data && !body && !chosen) {
        const previous = history.state?.calendarOpenedOn;
        const stale = previous && previous !== result.today;
        const url = new URL(location.href);
        if (stale && url.searchParams.has("day")) {
          url.searchParams.set("day", result.today);
          pickDate(result.today);
        }
        history.replaceState(
          { ...history.state, calendarOpenedOn: result.today },
          "",
          url,
        );
      }
      setData(result);
      if (
        !body &&
        !data &&
        chosen &&
        result.tasks.some(
          (t: Row & { plan_id: string }) =>
            t.plan_id === chosen &&
            !t.deleted_at &&
            t.timer_started_at &&
            !result.task_completions.some(
              (c: { task_id: string; revoked_at: string | null }) =>
                c.task_id === t.id && !c.revoked_at,
            ),
        )
      )
        setTab(1);
      if (body) {
        close();
        if (body.op === "plan") move(result.id);
        if (body.op === "deletePlan") navigate(null);
        if (!plan && body.op === "task" && typeof body.due_date === "string")
          pick(body.due_date);
        after?.(result.id);
        say("저장했습니다.");
      }
    } catch {
      retry.current = { body: body || {}, after };
      fail(
        body
          ? "저장 여부를 확인하지 못했습니다."
          : "기록을 불러오지 못했습니다.",
      );
    } finally {
      wait(false);
      lock.current = false;
    }
  }
  useEffect(() => {
    request();
  }, []);
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => say(""), 2100);
      return () => clearTimeout(t);
    }
  }, [message, data]);
  const save: Save = (values, after) => {
    const input = { plan_id: plan?.id, ...values };
    const { key, ...old } = retry.current?.body || {};
    return request(
      {
        key:
          key && JSON.stringify(old) === JSON.stringify(input)
            ? key
            : crypto.randomUUID(),
        ...input,
      },
      after,
    );
  };
  async function download(format: "json" | "txt") {
    try {
      const r = await fetch(
        "/api/diary?export=" + (format === "json" ? "1" : "txt"),
        { cache: "no-store" },
      );
      if (r.status === 401) {
        signedOut();
        return;
      }
      if (!r.ok) throw Error();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await r.blob());
      a.download = "pds-export-" + data?.today + "." + format;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      close();
    } catch {
      fail("내보내기에 실패했습니다.");
    }
  }
  const alert = error && (
    <div className="alert" role="alert">
      {error}{" "}
      {retry.current && (
        <button
          type="button"
          onClick={() => {
            const prev = retry.current;
            request(prev?.body.key ? prev.body : undefined, prev?.after);
          }}
        >
          다시 시도
        </button>
      )}
    </div>
  );
  const versions =
    data?.plan_versions
      .filter((v) => v.plan_id === plan?.id)
      .sort((a, b) => a.version - b.version) || [];
  const origin = data?.reviews.find((r) => r.id === plan?.source_review_id);
  const editor = modal === "계획 수정" ? plan : undefined;
  return (
    <>
      <header>
        <div className="wrap nav">
          <button
            className="logo"
            aria-label="다음장 홈"
            onClick={() => navigate(null)}
          >
            <BookOpen />
            다음장
          </button>
          <nav>
            <button aria-pressed={!plan} onClick={() => navigate(null)}>
              Home 홈
            </button>
            {tabs.map((t, i) => (
              <button
                key={t}
                aria-pressed={!!plan && i === tab}
                disabled={!plans.length}
                onClick={() => chooseTab(i)}
              >
                {t}
              </button>
            ))}
          </nav>
          <div className="tools">
            <button
              className="accountTrigger"
              aria-label="계정"
              title={user.username}
              onClick={() => show("계정 설정")}
            >
              <span className="monogram">{user.username[0].toUpperCase()}</span>
              <span>{user.username}</span>
              <ChevronDown />
            </button>
            <button onClick={() => show("5일 관찰")}>5일 관찰</button>
            <button disabled={!data} onClick={() => show("내보내기")}>
              <Download />
              내보내기
            </button>
            <button
              disabled={!data}
              className="primary"
              onClick={() => show("새 계획")}
            >
              <Plus />
              계획 추가
            </button>
          </div>
        </div>
      </header>
      <aside>
        <div className="wrap">
          <Info />
          <span>
            {user.username}님의 비공개 다이어리 · 본인 계정의 기록만 표시합니다.
          </span>
        </div>
      </aside>
      <main className="wrap" aria-busy={busy}>
        {!modal && alert}
        {!data ? (
          !error && <p>기록을 불러오는 중…</p>
        ) : !plan ? (
          <>
            {chosen && (
              <p className="note">
                이 계획을 찾을 수 없어 전체 일정을 표시합니다.
              </p>
            )}
            <Home
              plans={plans}
              data={data}
              day={day}
              pick={pick}
              visit={navigate}
              add={() => show("새 계획")}
              addTask={() => {
                edit({ due_date: day } as Row);
                show("할 일 추가");
              }}
              save={save}
              format={durationText}
            />
            {!plans.length && <Guide />}
          </>
        ) : (
          <>
            <div className="detailTools between">
              <button onClick={() => navigate(null)}>← 전체 일정</button>
              <div className="tools">
                <button onClick={() => show("사용 방법")}>
                  <Info />
                  사용 방법
                </button>
                <button onClick={() => show("수정 이력")}>
                  <History />
                  수정 이력
                </button>
                <button onClick={() => show("계획 수정")}>
                  <Pencil />
                  편집
                </button>
              </div>
            </div>
            <section className="planHeading">
              <div>
                <button
                  className="switch"
                  aria-label="계획 선택"
                  aria-haspopup="dialog"
                  onClick={() => {
                    setPickTab(tab);
                    show("계획 선택");
                  }}
                >
                  계획 선택 · {plans.length}개
                  <ChevronDown />
                </button>
                <h1>{plan.title}</h1>
                <div className="meta">
                  <CalendarDays /> {dateText(plan.start_date)}
                  {plan.start_date !== plan.end_date
                    ? " – " + dateText(plan.end_date)
                    : ""}
                  {tab === 0 && (
                    <>
                      <Flag />
                      {priorities[plan.priority]}
                      <Clock3 />
                      예상 {durationText(plan.estimated_minutes)}
                    </>
                  )}
                </div>
                {tab === 0 && (
                  <p>
                    <b>성공 기준　</b>
                    {plan.success_criteria}
                  </p>
                )}
                {origin && tab === 0 && (
                  <button
                    className="note"
                    onClick={() => {
                      move(origin.plan_id);
                      setOpened(origin.id);
                      setTab(2);
                    }}
                  >
                    지난 회고 · {plan.applied_improvement} <ArrowRight />
                  </button>
                )}
              </div>
              {current && tab === 0 && (
                <div className="planProgress">
                  <div className="between">
                    <span>전체 진행률</span>
                    <strong>
                      {current.metrics.count
                        ? Math.round(
                            (current.metrics.done / current.metrics.count) *
                              100,
                          )
                        : 0}
                      %
                    </strong>
                  </div>
                  <progress
                    value={current.metrics.done}
                    max={current.metrics.count || 1}
                    aria-label="계획 진행률"
                  />
                  <small>
                    {current.metrics.done} / {current.metrics.count} 완료
                  </small>
                </div>
              )}
              {current && tab === 1 && (
                <div className="runningTime">
                  <span>
                    <Clock3 />
                    누적 실행 시간
                  </span>
                  <strong>{durationText(current.metrics.actual)}</strong>
                </div>
              )}
            </section>
            {tab === 2 && (
              <div className="between">
                <h2>계획 회고</h2>
                <small>
                  숫자를 눌러 근거를 확인하세요. · {data.today} 기준
                </small>
              </div>
            )}
            {tab === 2 ? (
              <See
                initial={opened}
                key={plan.id}
                plan={plan}
                data={data}
                save={save}
                history={() => show("수정 이력")}
                next={(r) => {
                  setSource(r);
                  show("다음 계획");
                }}
                move={move}
              />
            ) : (
              <Tasks
                focus={focus}
                key={plan.id}
                doTab={tab === 1}
                go={setTab}
                plan={plan}
                rows={current?.rows ?? []}
                save={save}
                edit={(t) => {
                  edit(t);
                  show(t.id ? "할 일 편집" : "할 일 추가");
                }}
              />
            )}
          </>
        )}
        <footer>
          내 계정의 변경 이력과 삭제된 기록도 내보내기에 포함됩니다. ·
          서울 시간 기준
        </footer>
      </main>
      {modal && (
        <Dialog title={modal} close={close}>
          {modal === "내보내기" ? (
            <div className="exportChoices">
              <button
                className="exportChoice"
                aria-label="TXT 내보내기"
                onClick={() => download("txt")}
              >
                <Download />
                <span>
                  <b>TXT 내보내기</b>
                  <small>메모장에서 읽기 좋은 다이어리 · 서울 시간 기준</small>
                </span>
                <ChevronRight />
              </button>
              <button
                className="exportChoice"
                aria-label="JSON 내보내기"
                onClick={() => download("json")}
              >
                <Download />
                <span>
                  <b>JSON 내보내기</b>
                  <small>원본 ID와 전체 데이터 · 검증 및 백업용</small>
                </span>
                <ChevronRight />
              </button>
            </div>
          ) : modal === "계정 설정" ? (
            <AccountPanel user={user} signedOut={signedOut} />
          ) : modal === "5일 관찰" ? (
            <ObservationPanel
              data={(data as any)?.observation}
              changed={() => request()}
              signedOut={signedOut}
            />
          ) : modal === "계획 선택" ? (
            <>
              <p>{tabs[pickTab]} 화면을 열 계획을 선택하세요.</p>
              <div className="planPicker">
                <div
                  className="planPickerHead planPickerColumns"
                  aria-hidden="true"
                >
                  <span>계획명</span>
                  <span>시작일</span>
                  <span />
                </div>
                {plans.map((p) => (
                  <button
                    key={p.id}
                    className="planPickerRow planPickerColumns"
                    aria-current={p.id === plan?.id ? "true" : undefined}
                    onClick={() => navigate(p.id, pickTab)}
                  >
                    <span className="planPickerTitle">{p.title}</span>
                    <small className="planPickerDate">
                      {dateText(p.start_date)}
                    </small>
                    {p.id === plan?.id ? <Check /> : <ChevronRight />}
                  </button>
                ))}
              </div>
            </>
          ) : modal === "사용 방법" ? (
            <>
              <p>
                계획은 여러 할 일을 담는 목표예요. 날짜가 같아도 여러 계획을
                만들 수 있어요.
              </p>
              <Guide />
              <p>
                Do에서는 시작하기로 타이머를 실행하거나 직접 시간을 저장할 수
                있어요. 일시정지하면 기록을 저장하고 완료하면 완료 목록으로
                옮겨져요.
              </p>
            </>
          ) : modal === "수정 이력" ? (
            <Comparison versions={versions} />
          ) : (
            <Editor
              defaultDate={!plan ? day : undefined}
              parents={!plan && task ? plans : undefined}
              source={source}
              task={task}
              plan={editor}
              save={save}
              remove={() =>
                confirm(
                  "“" +
                    (task?.title || plan?.title) +
                    "”을 삭제할까요? 연결 기록도 집계에서 제외됩니다.",
                ) &&
                save(
                  task
                    ? {
                        op: "deleteTask",
                        task_id: task.id,
                        revision: task.revision,
                      }
                    : { op: "deletePlan", revision: plan?.version },
                )
              }
            />
          )}
          {alert}
        </Dialog>
      )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <AuthGate>
    {(user, signedOut) => (
      <App key={user.id} user={user} signedOut={signedOut} />
    )}
  </AuthGate>,
);
