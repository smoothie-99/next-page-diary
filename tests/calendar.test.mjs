import { test } from "node:test";
import assert from "node:assert/strict";
import { daysInView, monthStep, validDate } from "../src/calendar.js";
test("월말·연말·윤년 달력 이동", () => {
  assert.equal(monthStep("2028-01-31", 1), "2028-02-29");
  assert.equal(monthStep("2026-03-31", -1), "2026-02-28");
  assert.equal(monthStep("2026-12-28", 1), "2027-01-28");
  assert.equal(validDate("2026-02-29"), false);
  assert.equal(validDate("2028-02-29"), true);
  for (let i = 1; i <= 12; i++) {
    const start = "2026-" + String(i).padStart(2, "0") + "-01";
    const cells = daysInView(start);
    assert.equal(new Date(cells[0]).getUTCDay(), 0);
    assert.equal(new Date(cells.at(-1)).getUTCDay(), 6);
    assert.equal(
      cells.filter((d) => d.startsWith(start.slice(0, 7))).length,
      new Date(Date.UTC(2026, i, 0)).getUTCDate(),
    );
  }
});
