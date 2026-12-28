import { describe, expect, it } from "vitest";

import { weekdayOf } from "@/lib/patients/doctor-services";

describe("history entry weekday", () => {
  it.each([
    { date: "2026-12-06", weekday: 0 },
    { date: "2026-12-07", weekday: 1 },
    { date: "2026-12-10", weekday: 4 },
    { date: "2026-12-12", weekday: 6 },
    { date: "2024-02-29", weekday: 4 },
  ])("S10.1.5:T25 [OK] maps $date to day of week $weekday", ({ date, weekday }) => {
    expect(weekdayOf(date)).toBe(weekday);
  });
});
