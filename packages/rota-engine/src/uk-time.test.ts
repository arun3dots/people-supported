import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addUkCalendarDaysToKey,
  calculateShiftDurationBreakdown,
  getFullDayLeaveBounds,
  getUkDayBounds,
  getUkWeekStartDateKey,
  isUkBstAtInstant,
  rangesIntersectInclusive,
  rangesOverlap,
  resolveShiftWindowUtc,
  resolveUkWallClockToUtc,
  toUkDateKey,
} from "./uk-time";

describe("uk-time DST and duration math", () => {
  it("computes exact 23-hour UK Spring Forward Sunday (2026-03-29)", () => {
    const bounds = getUkDayBounds("2026-03-29");
    assert.equal(bounds.ukDateKey, "2026-03-29");
    assert.equal(bounds.start.toISOString(), "2026-03-29T00:00:00.000Z");
    assert.equal(bounds.end.toISOString(), "2026-03-29T22:59:59.999Z");
    const dayHours = (bounds.end.getTime() - bounds.start.getTime() + 1) / 3_600_000;
    assert.equal(dayHours, 23);
    assert.equal(isUkBstAtInstant(bounds.start), false);
    assert.equal(isUkBstAtInstant(bounds.end), true);
  });

  it("computes exact 25-hour UK Fall Back Sunday (2026-10-25)", () => {
    const bounds = getUkDayBounds("2026-10-25");
    assert.equal(bounds.ukDateKey, "2026-10-25");
    assert.equal(bounds.start.toISOString(), "2026-10-24T23:00:00.000Z");
    assert.equal(bounds.end.toISOString(), "2026-10-25T23:59:59.999Z");
    const dayHours = (bounds.end.getTime() - bounds.start.getTime() + 1) / 3_600_000;
    assert.equal(dayHours, 25);
    assert.equal(isUkBstAtInstant(bounds.start), true);
    assert.equal(isUkBstAtInstant(bounds.end), false);
  });

  it("calculates exact overnight shift durations across Spring Forward (11h) and Fall Back (13h)", () => {
    const springNight = resolveShiftWindowUtc("2026-03-28", "20:00", "08:00");
    assert.equal(springNight.spansOvernight, true);
    assert.equal(springNight.startTime.toISOString(), "2026-03-28T20:00:00.000Z");
    assert.equal(springNight.endTime.toISOString(), "2026-03-29T07:00:00.000Z");
    assert.equal(
      (springNight.endTime.getTime() - springNight.startTime.getTime()) / 3_600_000,
      11,
    );

    const autumnNight = resolveShiftWindowUtc("2026-10-24", "20:00", "08:00");
    assert.equal(autumnNight.spansOvernight, true);
    assert.equal(autumnNight.startTime.toISOString(), "2026-10-24T19:00:00.000Z");
    assert.equal(autumnNight.endTime.toISOString(), "2026-10-25T08:00:00.000Z");
    assert.equal(
      (autumnNight.endTime.getTime() - autumnNight.startTime.getTime()) / 3_600_000,
      13,
    );
  });

  it("disambiguates Fall Back 01:30 and advances Spring Forward gap 01:30", () => {
    const fallEarlier = resolveUkWallClockToUtc("2026-10-25", "01:30", "earlier");
    const fallLater = resolveUkWallClockToUtc("2026-10-25", "01:30", "later");
    assert.equal(fallEarlier.toISOString(), "2026-10-25T00:30:00.000Z");
    assert.equal(fallLater.toISOString(), "2026-10-25T01:30:00.000Z");

    const springGap = resolveUkWallClockToUtc("2026-03-29", "01:30", "earlier");
    assert.equal(springGap.toISOString(), "2026-03-29T01:30:00.000Z");
    assert.equal(isUkBstAtInstant(springGap), true);
  });

  it("handles inclusive 1-day UK full-day leave bounds in BST without UTC midnight bug", () => {
    const leaveBounds = getFullDayLeaveBounds(
      new Date("2026-07-15T00:00:00.000Z"),
      new Date("2026-07-15T00:00:00.000Z"),
    );
    assert.equal(leaveBounds.start.toISOString(), "2026-07-14T23:00:00.000Z");
    assert.equal(leaveBounds.end.toISOString(), "2026-07-15T22:59:59.999Z");

    const morningShift = resolveShiftWindowUtc("2026-07-15", "07:00", "15:00");
    const nextDayShift = resolveShiftWindowUtc("2026-07-16", "07:00", "15:00");
    assert.equal(
      rangesOverlap(
        morningShift.startTime,
        morningShift.endTime,
        leaveBounds.start,
        leaveBounds.end,
      ),
      true,
    );
    assert.equal(
      rangesOverlap(
        nextDayShift.startTime,
        nextDayShift.endTime,
        leaveBounds.start,
        leaveBounds.end,
      ),
      false,
    );
  });

  it("computes UK Monday week start and overnight date-range intersection", () => {
    assert.equal(getUkWeekStartDateKey("2026-07-19"), "2026-07-13"); // Sunday -> Monday
    assert.equal(getUkWeekStartDateKey("2026-07-13"), "2026-07-13");
    assert.equal(addUkCalendarDaysToKey("2026-03-28", 2), "2026-03-30");
    assert.equal(toUkDateKey(new Date("2026-07-14T23:30:00.000Z")), "2026-07-15");

    const overnight = resolveShiftWindowUtc("2026-07-14", "20:00", "08:00");
    const july15 = getUkDayBounds("2026-07-15");
    assert.equal(
      rangesIntersectInclusive(
        overnight.startTime,
        overnight.endTime,
        july15.start,
        july15.end,
      ),
      true,
    );
  });

  it("separates Sleep-In flat nights from waking and disturbed sleep minutes", () => {
    const start = new Date("2026-07-14T21:00:00.000Z");
    const end = new Date("2026-07-15T06:00:00.000Z");

    const sleepIn = calculateShiftDurationBreakdown({
      startTime: start,
      endTime: end,
      isSleepIn: true,
      disturbedSleepMinutes: 90,
    });
    assert.equal(sleepIn.sleepInNights, 1);
    assert.equal(sleepIn.grossHours, 9);
    assert.equal(sleepIn.wakingHours, 1.5);
    assert.equal(sleepIn.disturbedSleepHours, 1.5);

    const dayShift = calculateShiftDurationBreakdown({
      startTime: new Date("2026-07-15T07:00:00.000Z"),
      endTime: new Date("2026-07-15T19:00:00.000Z"),
      breakDurationMinutes: 60,
      isBreakPaid: false,
      isSleepIn: false,
    });
    assert.equal(dayShift.grossHours, 12);
    assert.equal(dayShift.unpaidBreakMinutes, 60);
    assert.equal(dayShift.wakingHours, 11);
    assert.equal(dayShift.sleepInNights, 0);
  });

  it("rejects impossible calendar date keys like 2026-02-31", () => {
    assert.throws(() => getUkDayBounds("2026-02-31"));
    assert.throws(() => getUkDayBounds("2026-13-01"));
  });
});
