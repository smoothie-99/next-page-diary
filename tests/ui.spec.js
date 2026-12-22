import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  const username = "ui_" + crypto.randomUUID().replaceAll("-", "").slice(0, 20);
  const password = crypto.randomUUID();
  expect(
    (
      await page.request.post("/api/diary", {
        data: { op: "signup", username, password },
      })
    ).status(),
  ).toBe(201);
  expect(
    (
      await page.request.post("/api/diary", {
        data: { op: "login", username, password },
      })
    ).status(),
  ).toBe(200);
});
test("여러 계획의 달력 · 마감일 선택, 완료, 실행 및 회고 분리", async ({
  page: p,
  request: _request,
}) => {
  const request = p.request;
  const post = async (values) => {
    const res = await request.post("/api/diary", {
      data: { key: crypto.randomUUID(), ...values },
    });
    expect(res.status()).toBe(200);
    return (await res.json()).id;
  };
  const ids = [];
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).click({ timeout: 4500 });
  const day = "2026-12-18";
  const groups = [
    [
      "손해사정사 시험 준비",
      [
        "보험업법 기출 20문제 풀기",
        "보험계약법 오답 정리",
        "모의고사 풀기",
        "판례 복습",
        "보험계약법 공부",
        "손해사정이론 요약",
      ],
    ],
    [
      "ALEPH 과제 수행",
      [
        "회고 집계 검증하기",
        "화면 설계하기",
        "실행 기록 저장하기",
        "데이터베이스 설계",
        "배포 확인",
      ],
    ],
    [
      "운동 습관 만들기",
      ["저녁 산책", "스트레칭", "주말 러닝", "근력 운동", "공원 걷기"],
    ],
  ];
  for (const [i, [title, names]] of groups.entries()) {
    const plan_id = await post({
      op: "plan",
      title,
      start_date: "2026-12-01",
      end_date: "2026-12-31",
      priority: 2,
      estimated_minutes: 300,
      success_criteria: "검증용 계획",
    });
    ids.push(plan_id);
    for (const [j, title] of names.entries()) {
      const due_date =
        "2026-12-" +
        [
          [18, 18, 22, 10, 6, 24],
          [18, 4, 16, 10, 21],
          [18, 8, 26, 11, 29],
        ][i][j]
          .toString()
          .padStart(2, "0");
      const task_id = await post({
        op: "task",
        plan_id,
        title,
        due_date,
        estimated_minutes: [60, 45, 30][i],
        priority: 3 - i,
        tags: "",
      });
      if (due_date < day || (i === 0 && j === 1))
        await post({ op: "complete", plan_id, task_id, done: true });
    }
  }
  let serverToday = day;
  // Freeze only the calendar date so these assertions hold on any test day.
  await p.route("**/api/diary", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), today: serverToday },
    });
  });
  await p.goto("/?day=" + day);
  await expect(p.locator(".planCard")).toHaveCount(3);
  await expect(p.locator(".agendaItem")).toHaveCount(4);
  await expect(p.locator(".landscape")).toHaveCount(0);
  await expect(p.locator(".dateHeading h1")).toHaveText("12월 18일, 금요일");
  const overview = p.locator(".dailyStats strong");
  await expect(overview).toHaveText(["3개", "4개", "1개", "2시간 15분"]);
  for (const [key, count] of [3, 4, 1, 3].entries()) {
    await p.locator(".dailyStats button").nth(key).click();
    await expect(p.locator(".dayDetail .revision")).toHaveCount(count);
    await click("닫기");
  }
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: "test-results/home.png", fullPage: true });
  await p.setViewportSize({ width: 390, height: 844 });
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await p.screenshot({ path: "test-results/home-mobile.png", fullPage: true });
  await p.setViewportSize({ width: 1280, height: 800 });
  await click("다음 달");
  await expect(p.locator(".calendar h2")).toHaveText("2027년 1월");
  await expect(overview).toHaveText(["3개", "4개", "1개", "2시간 15분"]);
  await click("이전 달");
  await click("2026-12-10 마감 2건");
  await expect(p.locator(".agendaItem")).toHaveCount(2);
  await click("할 일 추가");
  await expect(p.locator("[name=due_date]")).toHaveValue("2026-12-10");
  await p.locator("[name=plan_id]").selectOption(ids[1]);
  await p.locator("[name=title]").fill("연동 확인");
  await p.locator("[name=hours]").fill("2");
  await click("할 일 저장");
  await expect(p.locator(".agendaItem")).toHaveCount(3);
  await p.reload();
  await expect(p.locator(".agendaItem")).toHaveCount(3);
  serverToday = "2026-12-19";
  await p.reload();
  await expect(
    p.locator('.datesGrid .today[aria-pressed="true"]'),
  ).toHaveAttribute("aria-label", /^2026-12-19 /);
  await expect(p).toHaveURL(/day=2026-12-19/);
  serverToday = day;
  await p.goto("/?day=2026-12-10");
  await expect(p.locator(".agendaItem")).toHaveCount(3);
  await click("2026-12-18 마감 4건");
  await p
    .locator(".agendaLink")
    .filter({ hasText: "회고 집계 검증하기" })
    .click();
  await expect(p.locator("h1")).toHaveText("ALEPH 과제 수행");
  await expect(p.locator(".sheet h3")).toHaveText("회고 집계 검증하기");
  await click("Home 홈");
  await p.getByRole("checkbox", { name: "저녁 산책 완료" }).click();
  await expect(
    p.getByRole("checkbox", { name: "저녁 산책 완료" }),
  ).toBeChecked();
  await expect(overview).toHaveText(["3개", "4개", "2개", "1시간 45분"]);
  await click("운동 습관 만들기 See 회고");
  await expect(p.locator(".stats button").nth(1)).toContainText("3개");
  await click("Home 홈");
  await click("손해사정사 시험 준비 Plan 계획");
  await expect(p.locator(".task")).toHaveCount(6);
  await expect(p.locator(".task").filter({ hasText: "연동 확인" })).toHaveCount(
    0,
  );
  await click("Home 홈");
  await click("See 회고");
  const assertPickerColumns = async () => {
    const rows = await p
      .locator(".planPickerColumns")
      .evaluateAll((elements) =>
        elements.map((row) =>
          Array.from(row.children).map((cell) =>
            Math.round(cell.getBoundingClientRect().left),
          ),
        ),
      );
    expect(rows).toHaveLength(4);
    expect(rows.every((row) => row.every((x, col) => x === rows[0][col]))).toBe(
      true,
    );
    expect(
      await p
        .locator(".planPicker")
        .evaluate((e) => e.scrollWidth <= e.clientWidth),
    ).toBe(true);
  };
  await assertPickerColumns();
  await p.setViewportSize({ width: 390, height: 844 });
  await assertPickerColumns();
  await p.getByRole("dialog").getByText("ALEPH 과제 수행").click();
  await expect(p.locator(".stats button").nth(0)).toContainText("6개");
  await expect(p.locator(".stats button").nth(1)).toContainText("3개");
  // The plan-heading control uses the same aligned picker, retaining the tab.
  await click("계획 선택");
  await assertPickerColumns();
  await expect(p.locator(".planPickerRow[aria-current=true]")).toContainText(
    "ALEPH 과제 수행",
  );
  await p.getByRole("dialog").getByText("운동 습관 만들기").click();
  await expect(p.locator("h1")).toHaveText("운동 습관 만들기");
  await expect(p.locator(".stats button").nth(1)).toContainText("3개");
  for (const plan_id of ids)
    await post({ op: "deletePlan", plan_id, revision: 1 });
});
test("다음장 • 계획에서 회고와 다음 계획까지", async ({ page: p }) => {
  const request = p.request;
  const errors = [];
  const leaked = /DATABASE_URL|sb_secret_|postgres(ql)?:\/\//i;
  p.on("console", (e) => {
    if (leaked.test(e.text())) errors.push("unexpected console data");
  });
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text());
  });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).click({ timeout: 4000 });
  const fill = (name, v) =>
    p.locator('[name="' + name + '"]').fill(v, { timeout: 4000 });
  const estimate = async (n) => {
    await fill("hours", String(Math.floor(n / 60)));
    await fill("minutes", String(n % 60));
  };
  const read = async () => await (await request.get("/api/diary")).json();
  const aligned = async (selector) => {
    const xs = await p
      .locator(selector)
      .evaluateAll((items) => items.map((e) => e.getBoundingClientRect().x));
    expect(xs.length).toBeGreaterThan(1);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(1);
    return xs[0];
  };
  await p.goto("/");
  await expect(p.locator(".intro li")).toHaveCount(3);
  await expect(p.locator(".welcome .landscape")).toHaveCount(1);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: "test-results/welcome.png", fullPage: true });
  await click("첫 계획 만들기");
  await fill("title", "다이어리 개발하기");
  await fill("success_criteria", "계획부터 회고까지 직접 기록하고 배포하기");
  await fill("start_date", "2026-12-14");
  await fill("end_date", "2026-12-20");
  await estimate(300);
  await click("계획 저장");
  await click("사용 방법");
  await expect(p.locator("dialog .intro li")).toHaveCount(3);
  await click("닫기");
  await click("편집");
  await estimate(330);
  await click("계획 저장");
  await click("수정 이력");
  await expect(p.locator(".compareTable .changed")).toHaveCount(1);
  await expect(p.locator(".compareTable")).toContainText("5시간 30분");
  await click("전체 항목 보기");
  await expect(p.locator(".compareTable>div")).toHaveCount(6);
  await click("닫기");
  await click("편집");
  await expect(p.locator("[name=hours]")).toHaveValue("5");
  await expect(p.locator("[name=minutes]")).toHaveValue("30");
  await fill("end_date", "2026-12-21");
  await fill(
    "change_reason",
    "주말에 최종 검증할 시간을 확보하기 위해 하루 연장",
  );
  await click("계획 저장");
  await click("수정 이력");
  await expect(p.locator(".compareTable .changed")).toHaveCount(2);
  await p.locator(".toast").waitFor({ state: "hidden" });
  await p.screenshot({ path: "test-results/history.png", fullPage: true });
  await p.getByRole("button", { name: /v2 → v3/ }).click();
  await expect(p.locator(".compareTable .changed")).toHaveCount(1);
  await p.setViewportSize({ width: 390, height: 844 });
  expect(
    await p
      .locator("dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await p.setViewportSize({ width: 1280, height: 800 });
  await click("닫기");
  const plan_id = new URL(p.url()).searchParams.get("plan");
  const titles = [
    "데이터베이스 설계",
    "계획 화면 만들기",
    "실행 기록 연결하기",
    "회고 집계 검증하기",
    "배포 및 최종 점검",
  ];
  for (const [i, title] of titles.entries()) {
    await click("할 일 추가");
    await fill("title", title);
    await fill("due_date", "2026-12-" + [14, 15, 16, 18, 20][i]);
    await fill("tags", ["DB", "UI", "API", "검증", "배포"][i]);
    await estimate([60, 75, 60, 60, 45][i]);
    await click("할 일 저장");
    await expect(p.locator(".task")).toHaveCount(i + 1);
  }
  await p.getByPlaceholder("할 일 검색").fill("검증");
  await expect(p.locator(".task")).toHaveCount(1);
  await p.getByPlaceholder("할 일 검색").clear();
  await click("필터");
  await p.getByLabel("태그", { exact: true }).selectOption("DB");
  await expect(p.locator(".task")).toHaveCount(1);
  await click("초기화");
  await click("필터");
  await p.getByLabel("정렬 기준").selectOption("time");
  await expect(p.locator(".task").first()).toContainText("1시간 15분");
  await p.getByLabel("정렬 기준").selectOption("due");
  const title = titles[0];
  await p.getByRole("checkbox").first().click();
  await expect(p.getByRole("checkbox").first()).toBeChecked();
  await p.getByRole("checkbox").first().click();
  await expect(p.getByRole("checkbox").first()).not.toBeChecked();
  await click(title + " 편집");
  await fill("tags", "DB, 설계");
  await click("할 일 저장");
  await expect(p.locator(".task").first()).toContainText("DB설계");
  await click("실행 기록하기");
  await expect(p.getByRole("button", { name: "Do 실행" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await p.locator(".toast").waitFor({ state: "hidden" });
  const doDateX = await aligned(".task .taskDue");
  await p.screenshot({ path: "test-results/start.png", fullPage: true });
  const marker = '<script type="text/plain">diary text</script>';
  for (let i = 0; i < 5; i++) {
    await p.locator(".pick").first().click();
    await fill("started_at", "2026-12-1" + (4 + i) + "T10:00");
    await fill(
      "ended_at",
      "2026-12-1" +
        (4 + i) +
        "T" +
        ["11:15", "11:05", "11:10", "11:20", "10:30"][i],
    );
    if (i === 2 || i === 3) {
      await fill("blocker_reason", i === 3 ? marker : "API 응답 형식 확인");
      await p.locator("[name=category]").selectOption("기술적 오류");
    }
    await click("실행 기록 저장");
    await expect(p.locator(".task")).toHaveCount(4 - i);
    await expect(p.locator(".note")).toContainText(titles[i]);
    await expect(p.locator(".scopes")).toContainText("진행 중 1");
    if (i < 4) {
      await click("완료 처리");
      await expect(p.locator(".scopes")).toContainText("완료 " + (i + 1));
      await expect(p.locator(".task")).not.toContainText([titles[i]]);
    }
  }
  await click("미시작 0");
  await expect(p.locator(".task")).toHaveCount(0);
  await click("진행 중 1");
  await expect(p.locator("h4")).toContainText("1건");
  await expect(p.locator(".task")).toHaveCount(1);
  await p.locator(".toast").waitFor({ state: "hidden" });
  await expect(p.locator(".runningTime strong")).toHaveText("5시간 20분");
  await p.screenshot({ path: "test-results/do.png", fullPage: true });
  await click("완료 4");
  await expect(p.locator(".task")).toHaveCount(4);
  expect(await aligned(".task .taskDue")).toBeCloseTo(doDateX);
  await p.locator("details.space summary").click();
  for (const c of ["historyDate", "historyTitle", "historyDuration"])
    await aligned("button.timeline ." + c);
  await p.screenshot({
    path: "test-results/aligned-history.png",
    fullPage: true,
  });
  await click("Plan 계획");
  await expect(p.locator(".task")).toHaveCount(5);
  await click("Do 실행");
  await expect(p.locator(".task")).toHaveCount(0);
  await expect(p.getByRole("button", { name: "미시작 0" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await click("진행 중인 일 보기");
  await expect(p.locator(".task")).toHaveCount(1);
  const original = await read();
  expect(JSON.stringify(original)).not.toMatch(leaked);
  await p.reload();
  await expect(p.locator(".task")).toHaveCount(5);
  expect(await read()).toEqual(original);
  await p.locator(".pick").nth(3).click();
  await click("완료 기록 보기");
  await expect(p.locator("article")).toContainText(marker);
  expect(await p.locator("article script").count()).toBe(0);
  await click("Plan 계획");
  await p.locator(".pick").nth(4).click();
  await p.evaluate(() => document.fonts.ready);
  await expect(p.locator(".landscape")).toHaveCount(0);
  await expect(p.locator(".planProgress strong")).toHaveText("80%");
  expect(await aligned(".task .taskDue")).toBeCloseTo(doDateX);
  await p.screenshot({ path: "test-results/plan.png", fullPage: true });
  await click("See 회고");
  await expect(p.locator(".stats")).toContainText("+20분");
  for (const [i, count] of [
    5,
    4,
    Number(original.today > "2026-12-20"),
    2,
    5,
    5,
    5,
  ].entries()) {
    await p.locator(".stats button").nth(i).click();
    await expect(p.locator("button.ledger")).toHaveCount(count);
  }
  await aligned("button.ledger .ledgerDate");
  await p.locator("button.ledger").first().click();
  await expect(p.getByRole("dialog")).toContainText("1시간 15분");
  await click("닫기");
  await fill("reflection", "응답 형식을 뒤늦게 확인해 연결과 검증이 늦어졌다.");
  await fill("improvement", "개발 전에 API 응답 예시를 먼저 정리하기");
  await click("회고 저장");
  await expect(p.getByText("다음 계획에 반영하기")).toBeVisible();
  await p.locator(".toast").waitFor({ state: "hidden" });
  await p.screenshot({ path: "test-results/review.png", fullPage: true });
  await p.setViewportSize({ width: 390, height: 844 });
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await aligned("button.ledger .ledgerDate");
  await p.screenshot({ path: "test-results/mobile.png", fullPage: true });
  await click("다음 계획에 반영하기");
  await fill("title", "후속 계획");
  await estimate(90);
  await click("계획 저장");
  await expect(p.locator(".note")).toContainText("API 응답 예시");
  await click("내보내기");
  const [download] = await Promise.all([
    p.waitForEvent("download"),
    click("JSON 내보내기"),
  ]);
  const file = JSON.parse(
    await (
      await import("node:fs/promises")
    ).readFile(await download.path(), "utf8"),
  );
  expect(file).toEqual(await read());
  expect(file.reviews.at(-1).metrics.actual).toBe(320);
  await click("내보내기");
  const [txt] = await Promise.all([
    p.waitForEvent("download"),
    click("TXT 내보내기"),
  ]);
  expect(txt.suggestedFilename()).toMatch(/\.txt$/);
  const txtContent = await (
    await import("node:fs/promises")
  ).readFile(await txt.path(), "utf8");
  expect(txtContent).toContain("PLAN · 계획 수정 이력");
  expect(txtContent).toContain("DO · 실행 기록");
  expect(txtContent).toContain("SEE · 회고 및 다음 계획");
  expect(txtContent).toContain("320분");
  expect(txtContent).toContain(plan_id);
  expect(txtContent).toContain(marker);
  const txtResponse = await request.get("/api/diary?export=txt");
  expect(txtResponse.headers()["content-type"]).toContain("text/plain");
  expect(txtResponse.headers()["x-content-type-options"]).toBe("nosniff");
  await click("계획 선택");
  await p
    .getByRole("dialog")
    .getByText("다이어리 개발하기", { exact: true })
    .click();
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await click(title + " 편집");
  p.once("dialog", (d) => d.accept());
  await click("할 일 삭제");
  await expect(p.locator(".task")).toHaveCount(4);
  expect(errors).toEqual([]);
});

test("조회 오류 후 재시도", async ({ page }) => {
  await page.route(
    "**/api/diary",
    (route) => route.fulfill({ status: 503, json: { error: "unavailable" } }),
    { times: 1 },
  );
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText(
    "기록을 불러오지 못했습니다.",
  );
  await page.getByText("다시 시도").click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(
    page
      .getByRole("banner")
      .getByRole("button", { name: "계획 추가", exact: true }),
  ).toBeEnabled();
});

test("타이머 시작·새로고침 복원·일시정지·재시작·완료", async ({
  page: p,
  request: _request,
}) => {
  const request = p.request;
  const post = async (values) => {
    const resp = await request.post("/api/diary", {
      data: { key: crypto.randomUUID(), ...values },
    });
    expect(resp.ok()).toBeTruthy();
    return (await resp.json()).id;
  };
  const plan_id = await post({
    op: "plan",
    title: "타이머 UI 검증",
    start_date: "2026-12-19",
    end_date: "2026-12-20",
    priority: 2,
    estimated_minutes: 30,
    success_criteria: "실행 복원",
  });
  const task_id = await post({
    op: "task",
    plan_id,
    title: "타이머 기록",
    due_date: "2026-12-19",
    priority: 2,
    estimated_minutes: 30,
    tags: "검증",
  });
  await p.goto("/?plan=" + plan_id);
  await p.getByRole("button", { name: "Do 실행", exact: true }).click();
  await p.getByRole("button", { name: "시작하기", exact: true }).click();
  await expect(p.locator(".timerPanel")).toHaveClass(/isRunning/);
  await expect(p.locator(".task .timerDot")).toHaveCount(1);
  await expect(p.locator(".scopes")).toContainText("진행 중 1");
  const read = async () => await (await request.get("/api/diary")).json();
  const started = (await read()).tasks.find(
    (t) => t.id === task_id,
  ).timer_started_at;
  expect(started).toBeTruthy();
  await p.reload();
  await expect(p.locator(".timerPanel")).toHaveClass(/isRunning/);
  await expect(p.locator(".timerClock")).not.toHaveText("00:00:00");
  expect(
    (await read()).tasks.find((t) => t.id === task_id).timer_started_at,
  ).toBe(started);
  await p.screenshot({ path: "test-results/timer.png", fullPage: true });
  await p.setViewportSize({ width: 390, height: 844 });
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await p.screenshot({ path: "test-results/timer-mobile.png", fullPage: true });
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.getByRole("button", { name: "일시정지", exact: true }).click();
  await expect(p.locator(".timerPanel .timerState")).toContainText("일시정지");
  await expect(p.locator(".sheet h4")).toContainText("1건");
  await p.getByRole("button", { name: "이어하기", exact: true }).click();
  await expect(p.locator(".timerPanel")).toHaveClass(/isRunning/);
  await p.getByRole("button", { name: "완료하기", exact: true }).click();
  await expect(p.locator(".timerPanel .timerState")).toContainText("완료");
  await expect(p.locator(".sheet h4")).toContainText("2건");
  const d = await read();
  expect(d.tasks.find((t) => t.id === task_id).timer_started_at).toBe(null);
  expect(
    d.execution_logs.filter(
      (l) => l.task_id === task_id && l.source === "timer",
    ),
  ).toHaveLength(2);
  expect(
    d.task_completions.filter((c) => c.task_id === task_id && !c.revoked_at),
  ).toHaveLength(1);
  await post({ op: "deletePlan", plan_id, revision: 1 });
});
