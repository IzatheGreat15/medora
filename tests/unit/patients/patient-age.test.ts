import { describe, expect, it } from "vitest";

import {
  calculateAge,
  formatAge,
  formatPlainDate,
  getManilaToday,
  isValidIsoDate,
} from "@/lib/patients/age";

describe("patient age helpers", () => {
  it.each([
    { birthday: "1990-05-20", today: "2026-12-28", expected: "36 years old" },
    { birthday: "1990-12-28", today: "2026-12-28", expected: "36 years old" },
    { birthday: "1990-12-29", today: "2026-12-28", expected: "35 years old" },
    { birthday: "2025-12-28", today: "2026-12-28", expected: "1 year old" },
    { birthday: "2026-06-28", today: "2026-12-28", expected: "6 months old" },
    { birthday: "2026-11-28", today: "2026-12-28", expected: "1 month old" },
    { birthday: "2026-12-28", today: "2026-12-28", expected: "0 months old" },
    { birthday: "2000-02-29", today: "2026-02-28", expected: "25 years old" },
  ])(
    "S10.1.1:T1 [OK] formats the age for $birthday on $today as $expected",
    ({ birthday, today, expected }) => {
      expect(formatAge(birthday, today)).toBe(expected);
    },
  );

  it.each([
    { variant: "future birthday", birthday: "2027-01-01" },
    { variant: "malformed date", birthday: "20/05/1990" },
    { variant: "impossible date", birthday: "2026-02-31" },
    { variant: "empty value", birthday: "" },
  ])(
    "S10.1.1:T2 [NG] returns no age for a $variant",
    ({ birthday }) => {
      expect(calculateAge(birthday, "2026-12-28")).toBeNull();
      expect(formatAge(birthday, "2026-12-28")).toBe("");
    },
  );

  it("S10.1.1:T3 [OK] uses the Asia/Manila business date rather than UTC", () => {
    // 2026-12-27 17:30 UTC is already 2026-12-28 01:30 in Manila.
    expect(getManilaToday(new Date("2026-12-27T17:30:00Z"))).toBe("2026-12-28");
    expect(isValidIsoDate("2026-12-28")).toBe(true);
    expect(formatPlainDate("2030-01-03")).toBe("January 3, 2030");
  });
});
