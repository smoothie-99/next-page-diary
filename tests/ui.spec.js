import { test, expect } from "@playwright/test";
test("다음장 • 계획에서 회고와 다음 계획까지", async ({ page: p, request }) => {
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
  await p.goto("/");
  await expect(p.locator(".intro li")).toHaveCount(3);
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
  await p.screenshot({ path: "test-results/do.png", fullPage: true });
  await click("완료 4");
  await expect(p.locator(".task")).toHaveCount(4);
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
  await p.screenshot({ path: "test-results/mobile.png", fullPage: true });
  await click("다음 계획에 반영하기");
  await fill("title", "후속 계획");
  await estimate(90);
  await click("계획 저장");
  await expect(p.locator(".note")).toContainText("API 응답 예시");
  const [download] = await Promise.all([
    p.waitForEvent("download"),
    click("내보내기"),
  ]);
  const file = JSON.parse(
    await (
      await import("node:fs/promises")
    ).readFile(await download.path(), "utf8"),
  );
  expect(file).toEqual(await read());
  expect(file.reviews.at(-1).metrics.actual).toBe(320);
  await p.getByLabel("계획 선택").selectOption(plan_id);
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
    page.getByRole("button", { name: "새 계획", exact: true }),
  ).toBeEnabled();
});
