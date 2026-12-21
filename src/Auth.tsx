import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  BookOpen,
  LockKeyhole,
  LogOut,
  Trash2,
  ChevronDown,
  ArrowRight,
  KeyRound,
} from "lucide-react";
import Landscape from "./Landscape";
type User = { id: string; username: string };
async function post(op: string, values: Record<string, unknown> = {}) {
  const r = await fetch("/api/diary", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ op, ...values }),
    cache: "no-store",
  });
  const data = await r.json();
  if (!r.ok)
    throw Object.assign(new Error(data.error || "요청에 실패했습니다."), {
      status: r.status,
    });
  return data;
}
export function AuthGate({
  children,
}: {
  children: (user: User, signedOut: () => void) => ReactNode;
}) {
  const [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true),
    [signup, setSignup] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const signedOut = () => {
    setUser(null);
    setError("");
    setNotice("로그인해 주세요.");
  };
  useEffect(() => {
    fetch("/api/diary?auth=1", { cache: "no-store" })
      .then(async (r) => {
        if (r.ok) setUser((await r.json()).user);
        else if (r.status !== 401) setError("서버 연결을 확인해 주세요.");
      })
      .catch(() => setError("서버 연결을 확인해 주세요."))
      .finally(() => setLoading(false));
  }, []);
  // Prevent stale private content from the back-forward cache.
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const f = new FormData(form);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = await post(signup ? "signup" : "login", {
        username: f.get("username"),
        password: f.get("password"),
      });
      form.reset();
      if (signup) {
        setSignup(false);
        setNotice("가입이 완료됐어요. 로그인해 주세요.");
      } else {
        setUser(data.user);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (loading)
    return (
      <main className="authShell">
        <p>로그인 상태를 확인하는 중…</p>
      </main>
    );
  if (user) return children(user, signedOut);
  return (
    <main className="authShell">
      <section className="authIntro">
        <div className="authBrand">
          <BookOpen /> 다음장
        </div>
        <div className="coverCopy">
          <p className="authEyebrow">PLAN · DO · SEE</p>
          <h1>
            오늘을 기록하고
            <br />
            내일을 그려요.
          </h1>
        </div>
        <Landscape />
      </section>
      <section className="authForm">
        <h2>{signup ? "회원가입" : "로그인"}</h2>
        <p>
          {signup
            ? "새로운 다이어리를 시작하세요."
            : "내 다이어리에서 오늘의 계획을 이어가세요."}
        </p>
        <form onSubmit={submit} key={String(signup)}>
          <label>
            아이디
            <input
              name="username"
              autoComplete="username"
              required
              minLength={3}
              maxLength={32}
              placeholder={
                signup ? "영문, 숫자, 밑줄 3~32자" : "아이디를 입력하세요"
              }
            />
          </label>
          <label>
            비밀번호
            <input
              name="password"
              type="password"
              autoComplete={signup ? "new-password" : "current-password"}
              required
              minLength={signup ? 12 : undefined}
              maxLength={256}
              placeholder={signup ? "12자 이상" : "비밀번호를 입력하세요"}
            />
          </label>
          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}
          {notice && <p role="status">{notice}</p>}
          <button className="primary" disabled={busy}>
            {busy ? "처리 중…" : signup ? "가입하기" : "로그인"}{" "}
            <ArrowRight aria-hidden="true" />
          </button>
        </form>
        <button
          className="authToggle"
          disabled={busy}
          onClick={() => {
            setSignup(!signup);
            setError("");
            setNotice("");
          }}
        >
          {signup ? "이미 계정이 있나요? 로그인" : "계정이 없나요? 회원가입"}
        </button>
        <div className="authFoot">
          <LockKeyhole /> 내 기록은 로그인 후 나만 볼 수 있어요.
        </div>
      </section>
    </main>
  );
}
export function AccountPanel({
  user,
  signedOut,
}: {
  user: User;
  signedOut: () => void;
}) {
  const [mode, setMode] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function action(op: string, values: Record<string, unknown> = {}) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await post(op, values);
      signedOut();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="accountPanel">
      <div className="profileCard">
        <span className="monogram" aria-hidden="true">
          {user.username[0].toUpperCase()}
        </span>
        <div>
          <small>로그인한 아이디</small>
          <strong>{user.username}</strong>
        </div>
        <button disabled={busy} onClick={() => action("logout")}>
          <LogOut />
          로그아웃
        </button>
      </div>
      {["password", "deleteAccount"].map((id) => {
        const remove = id === "deleteAccount";
        return (
          <div
            key={id}
            className={remove ? "accountItem danger" : "accountItem"}
          >
            <button
              disabled={busy}
              aria-expanded={mode === id}
              onClick={() => {
                setMode(mode === id ? "" : id);
                setError("");
              }}
            >
              {remove ? <Trash2 /> : <KeyRound />}
              {remove ? "계정 삭제" : "비밀번호 변경"}
              <ChevronDown />
            </button>
            {mode === id && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  action(mode, {
                    password: f.get("password"),
                    newPassword: f.get("newPassword"),
                  });
                }}
              >
                <p>
                  {mode === "password"
                    ? "변경하면 모든 세션이 종료됩니다."
                    : "계정 삭제 시 계획·실행·회고·관찰 기록도 함께 영구 삭제됩니다. 먼저 내보내기를 권장합니다."}
                </p>
                <label>
                  현재 비밀번호
                  <input
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    required
                  />
                </label>
                {mode === "password" && (
                  <label>
                    새 비밀번호
                    <input
                      name="newPassword"
                      type="password"
                      autoComplete="new-password"
                      placeholder="12자 이상"
                      minLength={12}
                      required
                    />
                  </label>
                )}
                {mode === "deleteAccount" && (
                  <label>
                    <input type="checkbox" required /> 영구 삭제에 동의합니다.
                  </label>
                )}
                <button className="primary" disabled={busy}>
                  {mode === "password"
                    ? "변경 후 로그아웃"
                    : "내 계정 영구 삭제"}
                </button>
              </form>
            )}
          </div>
        );
      })}
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
    </div>
  );
}
export function ObservationPanel({
  data,
  changed,
  signedOut,
}: {
  data: any;
  changed: () => void;
  signedOut: () => void;
}) {
  const [state, setState] = useState(data),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [note, setNote] = useState("");
  async function run(op: string) {
    setBusy(true);
    setError("");
    try {
      const r = await post(op, { note, reason: note });
      setState(r.observation);
      setNote("");
      changed();
    } catch (e) {
      if ((e as any).status === 401) signedOut();
      else setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const days = state?.days || [],
    change = days.length === 2 && !state?.change;
  const group = (phase: string) => {
    const list = days.filter((d: any) => d.phase === phase);
    return {
      sum: list.reduce((n: number, d: any) => n + d.count, 0),
      n: list.length,
    };
  };
  return (
    <div className="observationPanel">
      <p>
        매일 기록을 완료한 뒤 하루 한 번 저장하세요. 날짜는 서버의 서울 시간으로
        기록됩니다. ALEPH 플랫폼에도 별도로 과정 기록을 남겨야 합니다.
      </p>
      {!state ? (
        <>
          <h3>관찰 질문</h3>
          <p>
            하루에 계획하는 할 일의 수를 제한하면 실제 완료 과제 수가
            증가하는가?
          </p>
          <p>
            지표: 완료 과제 수(개) · 변경 전: 제한 없음 · 변경 후: 하루 새 할 일
            최대 3개
          </p>
          <button
            className="primary"
            disabled={busy}
            onClick={() => run("observeStart")}
          >
            5일 관찰 시작
          </button>
        </>
      ) : (
        <>
          <h3>{days.length}/5일 기록</h3>
          <p>{state.protocol.question}</p>
          <p>{state.protocol.calculation}</p>
          <p>
            {state.change
              ? "변경 후: " + state.change.after
              : "변경 전: " + state.protocol.before}
          </p>
          <table>
            <thead>
              <tr>
                <th>날짜</th>
                <th>완료(개)</th>
                <th>기록</th>
              </tr>
            </thead>
            <tbody>
              {days.map((d: any) => (
                <tr key={d.date}>
                  <td>{d.date}</td>
                  <td>{d.count}</td>
                  <td>{d.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {state.change && (
            <p>
              규칙 변경:{" "}
              {new Date(state.change.at).toLocaleString("ko-KR", {
                timeZone: "Asia/Seoul",
              })}{" "}
              · {state.change.reason}
            </p>
          )}
          <div className="obsStats">
            {["before", "after"].map((phase) => {
              const g = group(phase);
              return (
                <section key={phase}>
                  <small>
                    {phase === "before" ? "변경 전" : "변경 후"} ({g.n}일)
                  </small>
                  <strong>합계 {g.sum}개</strong>
                  <span>평균 {g.n ? (g.sum / g.n).toFixed(1) : "—"}개</span>
                </section>
              );
            })}
          </div>
          {days.length < 5 && (
            <>
              <label>
                {change ? "규칙 변경 이유" : "오늘 관찰 내용"}
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={500}
                />
              </label>
              <button
                className="primary"
                disabled={busy || !note.trim()}
                onClick={() => run(change ? "observeChange" : "observeDay")}
              >
                {change ? "규칙 1회 변경" : days.length + 1 + "일차 저장"}
              </button>
            </>
          )}
          <details>
            <summary>계산 규칙</summary>
            {Object.entries(state.protocol).map(([k, v]) => (
              <p key={k}>{String(v)}</p>
            ))}
          </details>
        </>
      )}
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
    </div>
  );
}
