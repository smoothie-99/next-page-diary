import { test, expect } from "@playwright/test";
test("로그인 화면, 가입, 로그인, 새로고침, 로그아웃", async ({ page }) => {
  const name = "ui_" + crypto.randomUUID().replaceAll("-", "").slice(0, 20);
  const password = crypto.randomUUID();
  await page.goto("/?plan=" + crypto.randomUUID());
  await expect(
    page.getByRole("heading", { name: "로그인", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "계정이 없나요? 회원가입" }).click();
  await page.getByLabel("아이디").fill(name);
  await page.getByLabel("비밀번호").fill(password);
  await page.getByRole("button", { name: "가입하기" }).click();
  await expect(page.getByRole("status")).toContainText("가입이 완료");
  await page.getByLabel("아이디").fill(name);
  await page.getByLabel("비밀번호").fill(password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByText(name + "님의 비공개 다이어리", { exact: false }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "계정", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "계정", exact: true }).click();
  await expect(
    page.getByRole("dialog").getByText(name, { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "비밀번호 변경" }).click();
  await expect(page.getByLabel("새 비밀번호")).toBeVisible();
  await page.getByRole("button", { name: "계정 삭제", exact: true }).click();
  await expect(page.getByLabel("새 비밀번호")).toHaveCount(0);
  await expect(page.getByText("영구 삭제에 동의합니다.")).toBeVisible();
  await page.getByRole("button", { name: "로그아웃", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "로그인", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "로그인", exact: true }),
  ).toBeVisible();
});
