import {
  Check,
  ChevronRight,
  ChevronLeft,
  Plus,
  CalendarDays,
  ArrowRight,
  Clock3,
  ChevronDown,
  Layers3,
} from "lucide-react";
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
  const currentCount = groups.filter(
    ({ metrics }) => metrics.count > metrics.done,
  ).length;
  const total = groups.reduce(
    (sum, g) => sum + g.metrics.count - g.metrics.done,
    0,
  );
  return (
    <>
      <section className="mast">
        <Landscape />
        <div className="mastText">
          <span className="eyebrow">NEXT PAGE　 /　 MONTHLY</span>
          <h1>{plans.length ? "나의 다이어리" : "첫 계획을 펼쳐 볼까요?"}</h1>
          {plans.length ? (
            <>
              <p>
                진행 중인 계획 <b>{currentCount}개</b>
                <span>·</span>남은 할 일 <b>{total}개</b>
              </p>
              <button
                className="jumpPlans"
                onClick={() =>
                  document.querySelector<HTMLElement>(".collection")?.focus()
                }
              >
                전체 계획 보기 <ChevronDown />
              </button>
            </>
          ) : (
            <button className="primary" onClick={add}>
              <Plus />첫 계획 만들기
            </button>
          )}
        </div>
      </section>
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
                <div className="planCard paper" key={plan.id}>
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
