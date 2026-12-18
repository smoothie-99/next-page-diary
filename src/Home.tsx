import {
  Check,
  ChevronRight,
  ChevronLeft,
  Plus,
  CalendarDays,
  ArrowRight,
  Clock3,
  X,
  Layers3,
} from "lucide-react";
import { useState, useRef } from "react";
import type { Plan, Row, Data, Save } from "./main";
import { summary } from "./metrics";
import Landscape from "./Landscape";
import { daysInView, monthStep } from "./calendar";
const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
const dateLabel = (v: string) =>
  Number(v.slice(5, 7)) + "월 " + Number(v.slice(8)) + "일";
const shortDate = (s: string) => s.slice(5).replace("-", ".");
const colors = [
  "#28765c",
  "#bf623a",
  "#6262a0",
  "#ad8130",
  "#35788f",
  "#aa5273",
];
type Props = {
  plans: Plan[];
  data: Data;
  day: string;
  pick: (day: string) => void;
  visit: (id: string, tab: number, task?: string) => void;
  add: () => void;
  addTask: () => void;
  save: Save;
  format: (n: number) => string;
};
export default function Home({
  plans,
  data,
  day,
  pick,
  visit,
  add,
  addTask,
  save,
  format,
}: Props) {
  const month = day.slice(0, 7);
  const groups = plans.map((plan, i) => {
    const { rows, metrics } = summary(data, plan.id);
    return {
      plan,
      rows: rows as Row[],
      metrics,
      color: colors[i % colors.length],
    };
  });
  const due = new Map<string, { task: Row; plan: Plan; color: string }[]>();
  for (const { plan, rows, color } of groups)
    for (const task of rows) {
      const items = due.get(task.due_date) ?? [];
      items.push({ task, plan, color });
      due.set(task.due_date, items);
    }
  const agenda = (due.get(day) ?? []).sort(
    (a, b) =>
      Number(a.task.done) - Number(b.task.done) ||
      b.task.priority - a.task.priority,
  );
  const today = data.today === day;
  const done = agenda.filter((x) => x.task.done).length;
  const week = weekdays[new Date(day).getUTCDay()];
  const active = groups.filter(({ metrics: m }) => m.count > m.done);
  const dueToday = due.get(data.today) ?? [];
  const pending = dueToday.filter(({ task }) => !task.done);
  const completed = dueToday.filter(({ task }) => task.done);
  const minutes = pending.reduce(
    (n, { task }) => n + task.estimated_minutes,
    0,
  );
  const [detail, setDetail] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const details = [
    { name: "진행 중인 계획", value: active.length + "개", items: [] },
    { name: "오늘의 할 일", value: dueToday.length + "개", items: dueToday },
    { name: "오늘 완료", value: completed.length + "개", items: completed },
    { name: "남은 예상 시간", value: format(minutes), items: pending },
  ];
  const label = new Date(data.today).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return (
    <>
      {plans.length ? (
        <>
          <section className="daily" aria-label="오늘 요약">
            <div className="dateHeading">
              <span className="eyebrow">Next Page　 /　 {label}</span>
              <h1>
                {dateLabel(data.today)},{" "}
                {weekdays[new Date(data.today).getUTCDay()]}요일
              </h1>
              <p>
                {!dueToday.length ? (
                  "오늘 마감인 할 일이 없어요."
                ) : !pending.length ? (
                  "오늘 할 일을 모두 마쳤어요."
                ) : (
                  <>
                    오늘은 <b>{pending.length}개</b>의 할 일이 남아 있어요.
                  </>
                )}
              </p>
            </div>
            <div className="dailyStats">
              {details.map(({ name, value }, i) => (
                <button
                  key={name}
                  onClick={() => {
                    setDetail(i);
                    dialog.current?.showModal();
                  }}
                >
                  <span>
                    {name} <ChevronRight />
                  </span>
                  <strong>{value}</strong>
                </button>
              ))}
            </div>
          </section>
          <dialog
            ref={dialog}
            aria-label={details[detail].name}
            className="dayDetail"
          >
            <div className="between">
              <h2>{details[detail].name}</h2>
              <button aria-label="닫기" onClick={() => dialog.current?.close()}>
                <X />
              </button>
            </div>
            <p className="hint">
              {
                [
                  "미완료 할 일이 있는 계획이에요.",
                  "오늘 마감인 모든 할 일이에요.",
                  "오늘 마감인 일 중 현재 완료한 항목이에요.",
                  "오늘 마감인 미완료 항목의 예상 시간 합계예요. 이미 기록한 시간은 빼지 않아요.",
                ][detail]
              }
            </p>
            {detail === 0
              ? active.map(({ plan, metrics: m }) => (
                  <button
                    className="revision between"
                    key={plan.id}
                    onClick={() => visit(plan.id, 0)}
                  >
                    {plan.title}
                    <b>{m.count - m.done}개 남음</b>
                  </button>
                ))
              : details[detail].items.map(({ task, plan }) => (
                  <button
                    className="revision between"
                    key={task.id}
                    onClick={() => visit(plan.id, 1, task.id)}
                  >
                    <span>
                      <small>{plan.title}</small>
                      {!task.done && task.timer_started_at && (
                        <i className="timerDot" aria-label="실행 중" />
                      )}
                      {task.title}
                    </span>
                    <b>{format(task.estimated_minutes)}</b>
                  </button>
                ))}
            {!(detail === 0 ? active : details[detail].items).length && (
              <p>해당하는 기록이 없습니다.</p>
            )}
          </dialog>
        </>
      ) : (
        <section className="welcome">
          <div>
            <span className="eyebrow">Next Page　 /　 Plan · Do · See</span>
            <h1>첫 계획을 펼쳐 볼까요?</h1>
            <p>목표를 정하고 할 일을 추가하면 달력에 마감일이 표시돼요.</p>
            <button className="primary" onClick={add}>
              <Plus />첫 계획 만들기
            </button>
          </div>
          <Landscape />
        </section>
      )}
      <div className="monthly">
        <section className="calendar paper">
          <div className="between">
            <div className="tools">
              <h2>
                {month.slice(0, 4)}년 {Number(month.slice(5))}월
              </h2>
              <div className="monthArrows">
                <button
                  aria-label="이전 달"
                  disabled={month === "1000-01"}
                  onClick={() => pick(monthStep(day, -1))}
                >
                  <ChevronLeft />
                </button>
                <button
                  aria-label="다음 달"
                  disabled={month === "9999-12"}
                  onClick={() => pick(monthStep(day, 1))}
                >
                  <ChevronRight />
                </button>
              </div>
            </div>
            <button className="outline" onClick={() => pick(data.today)}>
              오늘
            </button>
          </div>
          <div className="datesGrid">
            {weekdays.map((w) => (
              <span key={w}>{w}</span>
            ))}
            {daysInView(day).map((d) => {
              const tasks = due.get(d) || [];
              const outside = !d.startsWith(month);
              return (
                <button
                  key={d}
                  disabled={d.length !== 10 || d < "1000-01-01"}
                  className={
                    (outside ? "outside " : "") +
                    (d === data.today ? "today" : "")
                  }
                  aria-pressed={day === d}
                  aria-label={d + " 마감 " + tasks.length + "건"}
                  onClick={() => pick(d)}
                >
                  <span>{Number(d.slice(8))}</span>
                  <div className="markers">
                    {tasks.slice(0, 3).map(({ task, color }) => (
                      <i
                        key={task.id}
                        style={{
                          background: task.done ? "transparent" : color,
                          borderColor: color,
                        }}
                      />
                    ))}
                    {tasks.length > 3 && <small>+{tasks.length - 3}</small>}
                  </div>
                </button>
              );
            })}
          </div>
          <small className="legend">
            <i />할 일 마감일 <i />
            완료 <span>계획별 색상으로 표시해요.</span>
          </small>
        </section>
        <section className="agenda paper" aria-live="polite">
          <div className="between">
            <h2>
              {dateLabel(day)} <small>{week}요일</small>
            </h2>
            {today && <b className="todayLabel">오늘</b>}
          </div>
          <div className="between agendaTitle">
            <b>
              {today ? "오늘의 할 일" : "이날의 할 일"}{" "}
              <span>
                {done}/{agenda.length} 완료
              </span>
            </b>
            {plans.length > 0 && (
              <button onClick={addTask}>
                <Plus />할 일 추가
              </button>
            )}
          </div>
          <div className="agendaItems">
            {!agenda.length && (
              <div className="quiet">
                <CalendarDays />
                <h3>마감인 할 일이 없어요.</h3>
                <p>
                  {plans.length
                    ? "다른 날짜를 선택하거나 이 날짜에 할 일을 추가하세요."
                    : "계획을 만들고 할 일을 추가하면 마감일에 표시돼요."}
                </p>
              </div>
            )}
            {agenda.map(({ plan, task, color }) => (
              <div className="agendaItem" key={task.id}>
                <button
                  role="checkbox"
                  className={"box " + (task.done ? "checked" : "")}
                  aria-checked={task.done}
                  aria-label={task.title + " 완료"}
                  onClick={() =>
                    save({
                      op: "complete",
                      plan_id: plan.id,
                      task_id: task.id,
                      done: !task.done,
                    })
                  }
                >
                  {task.done && <Check />}
                </button>
                <button
                  className="agendaLink"
                  title="이 할 일의 실행 기록 열기"
                  onClick={() => visit(plan.id, 1, task.id)}
                >
                  <span>
                    <small>
                      <i style={{ background: color }} />
                      {plan.title}
                    </small>
                    <span className={task.done ? "strike" : ""}>
                      {!task.done && task.timer_started_at && (
                        <i className="timerDot" aria-label="실행 중" />
                      )}
                      {task.title}
                    </span>
                  </span>
                  <small>{format(task.estimated_minutes)}</small>
                  <ChevronRight />
                </button>
              </div>
            ))}
          </div>
          {agenda.length > 0 && (
            <div className="agendaFoot">
              <Clock3 />
              예상 합계{" "}
              <b>
                {format(
                  agenda.reduce((s, a) => s + a.task.estimated_minutes, 0),
                )}
              </b>
            </div>
          )}
        </section>
      </div>
      {plans.length > 0 && (
        <section className="collection" tabIndex={-1}>
          <div className="between">
            <h2>
              <Layers3 />
              나의 계획 <small>{plans.length}</small>
            </h2>
            <button onClick={add}>
              <Plus />
              계획 추가
            </button>
          </div>
          <div className="planCards">
            {groups.map(({ plan, metrics: m, color }) => {
              const percent = m.count
                ? Math.round((100 * m.done) / m.count)
                : 0;
              return (
                <div
                  className="planCard paper"
                  key={plan.id}
                  style={{ borderColor: color }}
                >
                  <button
                    className="cardTitle"
                    onClick={() => visit(plan.id, 0)}
                  >
                    <span>
                      <small>
                        <i style={{ background: color }} />
                        {shortDate(plan.start_date)} –{" "}
                        {shortDate(plan.end_date)}
                      </small>
                      {plan.title}
                    </span>
                    <ArrowRight />
                  </button>
                  <div className="between">
                    <small>
                      {m.count
                        ? m.done + " / " + m.count + " 완료"
                        : "할 일을 추가해 보세요"}
                    </small>
                    <b>{percent}%</b>
                  </div>
                  <progress
                    aria-label={plan.title + " 진행률"}
                    value={m.done}
                    max={m.count || 1}
                    style={{ accentColor: color }}
                  />
                  <div className="jump">
                    {["Plan 계획", "Do 실행", "See 회고"].map((name, i) => (
                      <button
                        key={name}
                        aria-label={plan.title + " " + name}
                        onClick={() => visit(plan.id, i)}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
