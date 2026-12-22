import { vi } from "vitest";
import { getShiftClockInEligibility } from "./shift-timing";

describe("getShiftClockInEligibility", () => {
  it("returns canClockIn: false when shift is null or missing startTime", () => {
    expect(getShiftClockInEligibility(null).canClockIn).toBe(false);
    expect(getShiftClockInEligibility({}).canClockIn).toBe(false);
  });

  it("returns canClockIn: false when shift is Draft", () => {
    const today = new Date();
    const result = getShiftClockInEligibility({
      startTime: today.toISOString(),
      status: "Draft",
    });
    expect(result.canClockIn).toBe(false);
    expect(result.isDraft).toBe(true);
  });

  it("returns canClockIn: false when shift is scheduled for tomorrow", () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(8, 0, 0, 0);

    const result = getShiftClockInEligibility({
      startTime: tomorrow.toISOString(),
      status: "Published",
    });
    expect(result.canClockIn).toBe(false);
    expect(result.isToday).toBe(false);
  });

  it("returns canClockIn: false when shift is today but start time has not arrived yet", () => {
    const futureToday = new Date();
    futureToday.setHours(futureToday.getHours() + 2);

    const result = getShiftClockInEligibility({
      startTime: futureToday.toISOString(),
      status: "Published",
    });
    expect(result.canClockIn).toBe(false);
    expect(result.isToday).toBe(true);
    expect(result.isTimeReached).toBe(false);
  });

  it("returns canClockIn: true when shift is today, published, and start time has passed", () => {
    const pastToday = new Date();
    pastToday.setHours(pastToday.getHours() - 1);
    const endToday = new Date();
    endToday.setHours(endToday.getHours() + 8);

    const result = getShiftClockInEligibility({
      startTime: pastToday.toISOString(),
      endTime: endToday.toISOString(),
      status: "Published",
      isStarted: false,
    });
    expect(result.canClockIn).toBe(true);
    expect(result.isToday).toBe(true);
    expect(result.isTimeReached).toBe(true);
  });

  it("returns canClockIn: false when shift has already started", () => {
    const pastToday = new Date();
    pastToday.setHours(pastToday.getHours() - 1);

    const result = getShiftClockInEligibility({
      startTime: pastToday.toISOString(),
      status: "Published",
      isStarted: true,
    });
    expect(result.canClockIn).toBe(false);
    expect(result.isStarted).toBe(true);
  });

  it("permits clock-in within the Branch early clock-in window and blocks before it", () => {
    const in10Mins = new Date(Date.now() + 10 * 60 * 1000);
    const endsLater = new Date(Date.now() + 8 * 60 * 60 * 1000);

    const allowedWith15m = getShiftClockInEligibility(
      {
        startTime: in10Mins.toISOString(),
        endTime: endsLater.toISOString(),
        status: "Published",
        isStarted: false,
      },
      15,
    );
    expect(allowedWith15m.canClockIn).toBe(true);
    expect(allowedWith15m.isTimeReached).toBe(true);

    const blockedWith5m = getShiftClockInEligibility(
      {
        startTime: in10Mins.toISOString(),
        endTime: endsLater.toISOString(),
        status: "Published",
        isStarted: false,
      },
      5,
    );
    expect(blockedWith5m.canClockIn).toBe(false);
    expect(blockedWith5m.isTimeReached).toBe(false);
  });

  it("permits clock-in after midnight for an ongoing overnight shift started yesterday", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-07-11T01:30:00.000Z"));
      const result = getShiftClockInEligibility({
        startTime: "2026-07-10T21:00:00.000Z",
        endTime: "2026-07-11T07:00:00.000Z",
        status: "Published",
        isStarted: false,
      });

      expect(result.isToday).toBe(false);
      expect(result.isEnded).toBe(false);
      expect(result.canClockIn).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
