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
} from "lucide-react";
import "@fontsource/noto-serif-kr/700.css";
import "@fontsource/noto-sans-kr/400.css";
import "./style.css";
import { summary, kst } from "./metrics";

type RecordBase = {
  id: string;
  deleted_at?: string;
  created_at: string;
  revision: number;
};
type Plan = RecordBase & {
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
};
type Row = RecordBase & {
  title: string;
  due_date: string;
  priority: number;
  tags: string[];
  estimated_minutes: number;
  logs: Log[];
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
type Data = {
  plans: Plan[];
  plan_versions: Plan[];
  reviews: Review[];
  today: string;
  id: string;
};
type Action = Record<string, unknown>;
type Save = (body: Action, after?: (id: string) => void) => void;
const priorities = ["", "낮음", "보통", "높음"];
const stamp = (s: string) => kst(s).replace("T", " ");
const signed = (v: number) => (v > 0 ? "+" : "") + v + "분";
const dateText = (s: string) => s.replaceAll("-", ".");
const fields = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(
    [...new FormData(e.currentTarget)].map(([k, v]) => [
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
    <dialog ref={ref} aria-label={title} onCancel={close}>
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
function Editor({
  plan,
  task,
  source,
  save,
  remove,
}: {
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
      {source && <p className="note">지난 회고 · {source.improvement}</p>}
      <label>
        제목
        <input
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
        <label>
          예상 시간 (분)
          <input
            type="number"
            required
            name="estimated_minutes"
            min={1}
            max={525600}
            defaultValue={item?.estimated_minutes}
          />
        </label>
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
      {save && (
        <form
          key={edit?.id || "new"}
          onSubmit={(e) => {
            const form = e.currentTarget;
            save(
              {
                op: "log",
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
          <div className="dates">
            <label>
              시작 · 서울
              <input
                type="datetime-local"
                name="started_at"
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
                required
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>
          </div>
          <div className="between line">
            <span>예상 {row.estimated_minutes}분</span>
            {duration > 0 ? (
              <>
                <span>이번 실행 {duration}분</span>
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
          <button disabled={!(duration > 0)} className="primary">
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
        저장된 실행 {row.logs.length}건 · {row.actual}분
      </h4>
      {row.logs
        .slice()
        .reverse()
        .map((l) => (
          <article key={l.id}>
            <b>{l.actual_minutes}분</b> · {stamp(l.started_at)} ~{" "}
            {stamp(l.ended_at)}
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
  rows,
  plan,
  save,
  edit,
  doTab,
}: {
  rows: Row[];
  plan: Plan;
  save: Save;
  edit: (row: Row) => void;
  doTab: boolean;
}) {
  const [selected, select] = useState("");
  const [query, search] = useState(""),
    [filters, filter] = useState(false),
    [status, state] = useState(""),
    [priority, rank] = useState(""),
    [tag, setTag] = useState(""),
    [day, setDay] = useState(""),
    [sort, order] = useState("due");
  const list = rows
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
      <section>
        <div className="between">
          <h2>
            {doTab ? "실행할 일" : "할 일"}{" "}
            <small>
              {rows.filter((t) => t.done).length} / {rows.length}
            </small>
          </h2>
          <button
            className="primary"
            onClick={() => edit({ due_date: plan.end_date } as Row)}
          >
            <Plus />할 일 추가
          </button>
        </div>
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
            {rows.length
              ? "조건에 맞는 할 일이 없습니다."
              : "첫 할 일을 추가해 보세요."}
          </p>
        )}
        {list.map((t) => (
          <div className={"task " + (row === t ? "chosen" : "")} key={t.id}>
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
              className="pick"
              onClick={() => {
                select(t.id);
                if (innerWidth < 820)
                  document
                    .querySelector(".sheet")
                    ?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              <span className={t.done ? "strike" : ""}>{t.title}</span>
              <span className="badges">
                {t.tags.map((v) => (
                  <small className="tag" key={v}>
                    {v}
                  </small>
                ))}
              </span>
              <small className={t.late ? "warn" : ""}>
                {t.late ? "지연 · " : ""}
                {dateText(t.due_date).slice(5)}
              </small>
              <small>{t.estimated_minutes}분</small>
              <small>{priorities[t.priority]}</small>
            </button>
            <button aria-label={t.title + " 편집"} onClick={() => edit(t)}>
              <Pencil />
            </button>
          </div>
        ))}
        {doTab && (
          <>
            <h2 className="space">실행 타임라인</h2>
            {list
              .flatMap((t) => t.logs.map((l) => ({ t, l })))
              .sort(
                (a, b) =>
                  Date.parse(b.l.started_at) - Date.parse(a.l.started_at),
              )
              .map(({ t, l }) => (
                <button
                  key={l.id}
                  className="timeline"
                  onClick={() => select(t.id)}
                >
                  {stamp(l.started_at)} · {t.title} · {l.actual_minutes}분{" "}
                  <ChevronRight />
                </button>
              ))}
          </>
        )}
      </section>
      {row ? (
        <Logs key={row.id} row={row} save={save} />
      ) : (
        <section className="sheet">
          <h2>
            <Clock3 />
            실행 기록
          </h2>
          <p>할 일을 선택하면 이곳에서 실제 작업 시간을 기록할 수 있어요.</p>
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
                    : metrics[key] + (i < 4 ? "개" : "분")}{" "}
                  <ChevronRight />
                </strong>
              </button>
            ))}
          </div>
          <div className="grid">
            <section id="evidence" tabIndex={-1}>
              <h2>{reason || labels[selected]} 근거</h2>
              <div className="ledger head">
                <span>할 일</span>
                <span>예상</span>
                <span>실제</span>
                <span>차이</span>
              </div>
              {evidence
                .filter((t) => !reason || reasons.get(reason)?.has(t.id))
                .map((t) => (
                  <button key={t.id} className="ledger" onClick={() => open(t)}>
                    <span>
                      {t.title}
                      <small>
                        {t.due_date} ·{" "}
                        {t.done
                          ? "완료 " + stamp(t.completed)
                          : t.late
                            ? "지연"
                            : "진행 중"}
                      </small>
                      {selected === "blocked" &&
                        t.logs.map(
                          (l) =>
                            l.blocker_reason && (
                              <small key={l.id}>{l.blocker_reason}</small>
                            ),
                        )}
                    </span>
                    <span>
                      {t.estimated_minutes}분
                      <span
                        className="bar estimated"
                        style={{
                          width: (t.estimated_minutes / peak) * 100 + "%",
                        }}
                      />
                    </span>
                    <span>
                      {t.actual}분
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
function App() {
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
  const plan = plans.find((p) => p.id === chosen) || plans[0];
  useEffect(() => {
    if (plan && plan.id !== chosen) {
      select(plan.id);
      window.history.replaceState(null, "", "?plan=" + plan.id);
    }
  }, [plan?.id, chosen]);
  function move(id: string) {
    setOpened("");
    select(id);
    window.history.replaceState(null, "", "?plan=" + id);
    setTab(0);
    close();
  }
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
        if (response.status >= 500) throw Error();
        retry.current = null;
        fail(result.error || "저장하지 못했습니다.");
        return;
      }
      if (!Array.isArray(result.plans)) throw Error();
      retry.current = null;
      setData(result);
      if (body) {
        close();
        if (body.op === "plan") move(result.id);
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
          <div className="logo">
            <BookOpen />
            다음장
          </div>
          <nav>
            {tabs.map((t, i) => (
              <button
                key={t}
                aria-pressed={i === tab}
                onClick={() => setTab(i)}
              >
                {t}
              </button>
            ))}
          </nav>
          <div className="tools">
            <button
              disabled={!data}
              onClick={async () => {
                try {
                  const r = await fetch("/api/diary?export=1");
                  if (!r.ok) throw Error();
                  const a = document.createElement("a");
                  a.href = URL.createObjectURL(await r.blob());
                  a.download = "pds-export-" + data?.today + ".json";
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
                } catch {
                  fail("내보내기에 실패했습니다.");
                }
              }}
            >
              <Download />
              내보내기
            </button>
            <button
              disabled={!data}
              className="outline"
              onClick={() => show("새 계획")}
            >
              <Plus />새 계획
            </button>
          </div>
        </div>
      </header>
      <aside>
        <div className="wrap">
          <Info />
          <span>
            지금은 로그인이 없어 링크를 아는 사람은 누구나 볼 수 있습니다. 남이
            봐도 괜찮은 내용만 넣으세요
          </span>
        </div>
      </aside>
      <main className="wrap" aria-busy={busy}>
        {!modal && alert}
        {!data ? (
          !error && <p>기록을 불러오는 중…</p>
        ) : !plan ? (
          <section className="empty">
            <img src="/plan.webp" alt="" />
            <h1>
              오늘의 기록이
              <br />
              내일의 계획이 되도록.
            </h1>
            <p>아직 기록이 없습니다. 첫 계획을 적어 보세요.</p>
            <button className="primary" onClick={() => show("새 계획")}>
              <NotebookPen />첫 계획 만들기
            </button>
          </section>
        ) : (
          <>
            <div className="hero">
              <div>
                <label className="switch">
                  {tab === 2
                    ? "회고할 계획"
                    : dateText(plan.start_date) +
                      " – " +
                      dateText(plan.end_date)}{" "}
                  <ChevronDown />
                  <select
                    aria-label="계획 선택"
                    value={plan.id}
                    onChange={(e) => {
                      const old = tab;
                      move(e.target.value);
                      setTab(old);
                    }}
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} · {p.start_date}
                      </option>
                    ))}
                  </select>
                </label>
                <h1>{tab === 2 ? "계획 회고" : plan.title}</h1>
                <div className="meta">
                  {tab === 2 ? (
                    <b>{plan.title}</b>
                  ) : (
                    <>
                      <Flag />
                      {priorities[plan.priority]}
                      <Clock3 />
                      예상 {plan.estimated_minutes}분
                    </>
                  )}
                  <CalendarDays />
                  {data.today} 기준
                </div>
                <p>
                  <b>성공 기준　</b>
                  {plan.success_criteria}
                </p>
                {origin && (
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
              <img alt="" src={tab === 2 ? "/review.webp" : "/plan.webp"} />
              <div className="tools">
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
                key={plan.id}
                doTab={tab === 1}
                plan={plan}
                rows={summary(data, plan.id).rows}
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
          누구나 수정·삭제하고 변경 이력과 삭제된 기록을 내보낼 수 있습니다. ·
          서울 시간 기준
        </footer>
      </main>
      {modal && (
        <Dialog title={modal} close={close}>
          {modal === "수정 이력" ? (
            versions.map((v, i) => (
              <article key={v.version}>
                <h3>
                  {i === 0 ? "최초 " : ""}v{v.version}{" "}
                  {i === versions.length - 1 ? "· 현재" : ""}
                </h3>
                <small>
                  {stamp(v.created_at)} {v.change_reason}
                </small>
                {(
                  [
                    "title",
                    "start_date",
                    "end_date",
                    "priority",
                    "success_criteria",
                    "estimated_minutes",
                  ] as const
                ).map((k, j) => (
                  <p className={v[k] !== versions[0][k] ? "warn" : ""} key={k}>
                    {
                      [
                        "제목",
                        "시작",
                        "종료",
                        "우선순위",
                        "성공 기준",
                        "예상 시간",
                      ][j]
                    }
                    　{k === "priority" ? priorities[v.priority] : v[k]}
                    {j === 5 ? "분" : ""}
                  </p>
                ))}
              </article>
            ))
          ) : (
            <Editor
              source={source}
              task={task}
              plan={editor}
              save={save}
              remove={() =>
                confirm(
                  "“" +
                    (task?.title || plan.title) +
                    "”을 삭제할까요? 연결 기록도 집계에서 제외됩니다.",
                ) &&
                save(
                  task
                    ? {
                        op: "deleteTask",
                        task_id: task.id,
                        revision: task.revision,
                      }
                    : { op: "deletePlan", revision: plan.version },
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
createRoot(document.getElementById("root")!).render(<App />);
