import { describe, expect, it } from "vitest";
import { addDays, addMinutes, diffDays, isValidDate, slotsForDay, weekdayOf } from "@/lib/time";

describe("time helpers", () => {
  it("adds minutes across midnight, month and year ends", () => {
    expect(addMinutes("2026-03-10 23:50", 20)).toBe("2026-03-11 00:10");
    expect(addMinutes("2026-12-31 23:40", 30)).toBe("2027-01-01 00:10");
  });

  it("is not affected by DST: wall-clock arithmetic only", () => {
    // Egypt moves clocks on the last Friday of April.
    expect(addMinutes("2026-04-24 23:30", 60)).toBe("2026-04-25 00:30");
  });

  it("adds and diffs days", () => {
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(diffDays("2026-03-01", "2026-03-31")).toBe(30);
    expect(diffDays("2026-03-01 23:00", "2026-03-02")).toBe(1);
  });

  it("validates real calendar dates only", () => {
    expect(isValidDate("2026-02-28")).toBe(true);
    expect(isValidDate("2026-02-30")).toBe(false);
    expect(isValidDate("2026-2-3")).toBe(false);
  });

  it("knows the weekday (0 = Sunday)", () => {
    expect(weekdayOf("2026-12-17")).toBe(4);
  });

  it("lists slots inside working hours", () => {
    expect(slotsForDay({ "1": { start: "10:00", end: "11:00" } }, 1, 20)).toEqual(["10:00", "10:20", "10:40"]);
    expect(slotsForDay({ "1": { start: "10:00", end: "11:00" } }, 2, 20)).toEqual([]);
  });
});
