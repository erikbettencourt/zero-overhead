import { describe, expect, it } from "vitest";
import type { TimeEntry } from "../shared/types";
import { addDays } from "../shared/time";
import { roundMinutes, STALE_DAYS, suggestionKey, suggestionsFor, usualDay, usualMinutes, WEEKDAY_BOOST } from "./suggestions";

// A Friday. Weekdays before it: 1 = Thursday, 2 = Wednesday, ..., 7 = last Friday.
const TODAY = "2026-11-20";
let id = 1;
const entry = (daysAgo: number, projectId: number, taskId: number, minutes: number, note: string | null = null): TimeEntry => ({
  id: id++,
  projectId,
  taskId,
  date: addDays(TODAY, -daysAgo),
  minutes,
  note,
  locked: false,
});

/** The last `n` weekdays before TODAY, newest first, as days ago. Weekends are days off. */
const workdays = (n: number) => {
  const out: number[] = [];
  for (let d = 1; out.length < n; d++) {
    const wd = new Date(`${addDays(TODAY, -d)}T12:00:00`).getDay();
    if (wd !== 0 && wd !== 6) out.push(d);
  }
  return out;
};
const TEN = workdays(10);
/** A filler entry so a day counts as logged without matching anything else. */
const filler = (daysAgo: number, minutes = 240) => entry(daysAgo, 9, 9, minutes);
/** Ten logged days of filler, so the threshold is 5 of 10. */
const base = () => TEN.map((d, i) => filler(d, 200 + i));

describe("suggestionsFor", () => {
  it("suggests what shows up on at least half of the last 10 logged days, with the typical time", () => {
    const history = [...base(), ...TEN.slice(0, 6).map((d, i) => entry(d, 1, 1, [60, 60, 90, 60, 45, 60][i], "Standup"))];
    const s = suggestionsFor(TODAY, history, []).find((r) => r.projectId === 1)!;
    expect(s).toMatchObject({ key: "1:1", projectId: 1, taskId: 1, note: "Standup", minutes: 60, hits: 6, days: 10 });
  });

  it("needs at least half: 4 of 10 is not enough", () => {
    const history = [...base(), ...TEN.slice(0, 4).map((d) => entry(d, 1, 1, 60))];
    expect(suggestionsFor(TODAY, history, []).some((s) => s.projectId === 1)).toBe(false);
  });

  it("skips days off: weekends and empty days don't count toward the 10", () => {
    // Logged on the 5 most recent workdays only, nothing on the weekends in between, then 5 older days of other work.
    const history = [...TEN.slice(0, 5).map((d) => entry(d, 1, 1, 120)), ...TEN.slice(5).map((d) => filler(d))];
    // An empty entry is not a logged day either.
    history.push({ ...entry(2, 7, 7, 0), date: addDays(TODAY, -6) });
    const [s] = suggestionsFor(TODAY, history, []);
    expect(s).toMatchObject({ projectId: 1, hits: 5, days: 10 });
  });

  it("weights recent days more: the same count clears the bar when recent, not when it has faded", () => {
    const recent = [...base(), ...TEN.slice(0, 5).map((d) => entry(d, 1, 1, 60))];
    const faded = [...base(), ...TEN.slice(5).map((d) => entry(d, 1, 1, 60))];
    expect(usualDay(TODAY, recent).candidates.some((s) => s.projectId === 1)).toBe(true);
    expect(usualDay(TODAY, faded).candidates.some((s) => s.projectId === 1)).toBe(false);
  });

  it("gives the same weekday only a small boost", () => {
    // Half the days, but the older half: below the bar on its own...
    const older = TEN.slice(4, 9);
    const plain = [...base(), ...older.map((d) => entry(d, 1, 1, 60))];
    expect(suggestionsFor(TODAY, plain, []).some((s) => s.projectId === 1)).toBe(false);
    // ...and two Fridays (7 and 14 days ago) are not enough to rescue something far below half.
    const fridays = [...base(), entry(7, 2, 2, 60), entry(14, 2, 2, 60)];
    expect(suggestionsFor(TODAY, fridays, []).some((s) => s.projectId === 2)).toBe(false);
    // Between two near equal candidates, the one also logged last-but-one Friday (14 days ago) ranks first,
    // though the other was logged a day more recently.
    const tie = [...base(), ...[1, 2, 3, 4, 11].map((d) => entry(d, 3, 3, 60)), ...[1, 2, 3, 4, 14].map((d) => entry(d, 4, 4, 60))];
    const { candidates } = usualDay(TODAY, tie);
    const p3 = candidates.find((s) => s.projectId === 3)!;
    const p4 = candidates.find((s) => s.projectId === 4)!;
    expect(candidates.indexOf(p4)).toBeLessThan(candidates.indexOf(p3));
    expect(p4.score - p3.score).toBeLessThan(WEEKDAY_BOOST);
  });

  it("leaves out what's already logged today, dismissed, or can't be logged", () => {
    const history = [...base(), ...TEN.slice(0, 6).flatMap((d) => [entry(d, 1, 1, 30, "A"), entry(d, 2, 2, 30, "B"), entry(d, 3, 3, 30, "C")])];
    // Logged today with a different note still counts as logged.
    const today = [entry(0, 1, 1, 15, "something else")];
    const skip = new Set([suggestionKey({ projectId: 2, taskId: 2 })]);
    const out = suggestionsFor(TODAY, history, today, { skip, canLog: (p) => p !== 3 });
    expect(out.map((s) => s.projectId)).toEqual([9]);
  });

  it("suggests less once the day is near your usual total, and nothing when it's there", () => {
    // A usual day of 6h: project 1 for 2h, project 2 for 1h, the rest filler.
    const history = TEN.flatMap((d) => [entry(d, 1, 1, 120), entry(d, 2, 2, 60), entry(d, 9, 9, 180)]);
    expect(suggestionsFor(TODAY, history, []).map((s) => s.projectId)).toEqual([9, 1, 2]);
    // 4h already logged on something else: only room for 2h more.
    expect(suggestionsFor(TODAY, history, [entry(0, 5, 5, 240)]).map((s) => s.projectId)).toEqual([1]);
    // 5h45m logged: within 30 minutes of the usual day, so nothing.
    expect(suggestionsFor(TODAY, history, [entry(0, 5, 5, 345)])).toEqual([]);
  });

  it("shows nothing when nothing clears the bar, or there isn't enough history", () => {
    // Every day different: nothing repeats on half the days.
    const varied = TEN.map((d, i) => entry(d, i + 1, 1, 240));
    expect(suggestionsFor(TODAY, varied, [])).toEqual([]);
    // Three logged days is too little to have a usual day.
    expect(suggestionsFor(TODAY, TEN.slice(0, 3).map((d) => entry(d, 1, 1, 60)), [])).toEqual([]);
    expect(suggestionsFor(TODAY, [], [])).toEqual([]);
  });

  it("keeps a note only when it repeats, and ignores today and later in history", () => {
    const notes = ["Build table views", "Filters and search", "QA fixes", "Build table views", "Polish", "Docs"];
    const history = [...base(), ...TEN.slice(0, 6).map((d, i) => entry(d, 1, 1, 60, notes[i])), entry(0, 1, 1, 600), entry(-1, 1, 1, 600)];
    const s = suggestionsFor(TODAY, history, []).find((r) => r.projectId === 1);
    expect(s).toMatchObject({ projectId: 1, note: null, minutes: 60 });
  });

  it("shows nothing on a day of the week with no logged time, like Saturday", () => {
    const history = [...base(), ...TEN.slice(0, 6).map((d) => entry(d, 1, 1, 60))];
    const saturday = addDays(TODAY, 1);
    const sunday = addDays(TODAY, 2);
    expect(suggestionsFor(TODAY, history, []).some((s) => s.projectId === 1)).toBe(true);
    expect(suggestionsFor(saturday, history, [])).toEqual([]);
    expect(suggestionsFor(sunday, history, [])).toEqual([]);
    expect(usualDay(saturday, history)).toEqual({ candidates: [], usualMinutes: 0 });
  });

  it("shows suggestions again once that day of the week has some logged time", () => {
    // One Saturday three weeks back, outside the last 10 logged days, is enough history.
    const history = [...base(), ...TEN.slice(0, 6).map((d) => entry(d, 1, 1, 60)), entry(20, 9, 9, 120)];
    expect(new Date(`${addDays(TODAY, -20)}T12:00:00`).getDay()).toBe(6);
    expect(suggestionsFor(addDays(TODAY, 1), history, []).some((s) => s.projectId === 1)).toBe(true);
  });

  it("treats a weekday you never work as a day off too", () => {
    // Four day weeks, never a Friday: nothing on Friday, suggestions on Thursday.
    const fourDays = workdays(14).filter((d) => new Date(`${addDays(TODAY, -d)}T12:00:00`).getDay() !== 5);
    const history = fourDays.map((d) => entry(d, 1, 1, 240));
    expect(suggestionsFor(TODAY, history, [])).toEqual([]);
    expect(suggestionsFor(addDays(TODAY, -1), history.filter((e) => e.date < addDays(TODAY, -1)), []).map((s) => s.projectId)).toEqual([1]);
  });

  it("keeps a time you always log exactly, and shows five at most", () => {
    const history = TEN.flatMap((d) => [1, 2, 3, 4, 5, 6, 7].map((p) => entry(d, p, 1, 50)));
    const out = suggestionsFor(TODAY, history, []);
    expect(out).toHaveLength(5);
    expect(out[0].minutes).toBe(50);
  });

  it("keeps the most frequent five when more clear the bar", () => {
    // Project 6 is on the 6 most recent days, so it scores higher, but projects 1 to 5 are on 8 days.
    const history = [
      ...TEN.slice(0, 6).map((d) => entry(d, 6, 1, 50)),
      ...TEN.slice(2).flatMap((d) => [1, 2, 3, 4, 5].map((p) => entry(d, p, 1, 50))),
    ];
    const { candidates } = usualDay(TODAY, history);
    expect(candidates[0].projectId).toBe(6);
    const out = suggestionsFor(TODAY, history, []);
    expect(out.map((s) => s.projectId).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(out.every((s) => s.hits === 8)).toBe(true);
  });
});

describe("entries you stopped logging", () => {
  // Little logged lately: three days in the last two weeks, so the last 10 logged days reach back well past them.
  const LATELY = [1, 7, 9];
  const before = (n: number) => workdays(30).filter((d) => d > STALE_DAYS).slice(0, n);

  it("shows nothing after a break longer than two weeks, however often it was logged before", () => {
    const history = workdays(40)
      .filter((d) => d > 21)
      .slice(0, 10)
      .map((d) => entry(d, 1, 1, 60, "Standup"));
    // Three weeks earlier, right after those ten days, it was suggested.
    expect(suggestionsFor(addDays(TODAY, -21), history, []).map((s) => s.projectId)).toEqual([1]);
    expect(suggestionsFor(TODAY, history, [])).toEqual([]);
  });

  it("drops an entry that stopped while others kept going", () => {
    const going = [...LATELY, ...before(7)].map((d) => entry(d, 1, 1, 60));
    const stopped = before(7).map((d) => entry(d, 2, 2, 60));
    expect(suggestionsFor(TODAY, [...going, ...stopped], []).map((s) => s.projectId)).toEqual([1]);
  });

  it("keeps an entry last logged exactly two weeks ago", () => {
    const days = [STALE_DAYS, ...before(6)];
    const going = [...LATELY, ...days].map((d) => entry(d, 1, 1, 60));
    const older = days.map((d) => entry(d, 2, 2, 60));
    expect(suggestionsFor(TODAY, [...going, ...older], []).map((s) => s.projectId)).toEqual([1, 2]);
  });

  it("drops one note on a task when only that note stopped", () => {
    const history = [...[...LATELY, ...before(7)].map((d) => entry(d, 1, 1, 15, "Standup")), ...before(7).map((d) => entry(d, 1, 1, 120, "Research"))];
    expect(suggestionsFor(TODAY, history, []).map((s) => [s.note, s.minutes])).toEqual([["Standup", 15]]);
  });
});

describe("usual time for a repeat", () => {
  it("uses the time that shows up on most of the recent days, exactly", () => {
    expect(usualMinutes([20, 20, 25, 20, 30])).toBe(20);
    expect(usualMinutes([15, 15])).toBe(15);
  });

  it("otherwise takes the middle of the recent days, rounded to 5 minutes under an hour and 15 above", () => {
    expect(usualMinutes([17, 22, 38])).toBe(20);
    expect(usualMinutes([25, 35])).toBe(30);
    expect(usualMinutes([60, 75, 100, 70, 65])).toBe(75);
    expect(roundMinutes(2)).toBe(5);
    expect(roundMinutes(52)).toBe(50);
    expect(roundMinutes(128)).toBe(135);
  });

  it("only looks at the last five days you logged it", () => {
    // Newest first: the stand-up got shorter a week ago.
    expect(usualMinutes([15, 15, 15, 15, 15, 30, 30, 30, 30, 30, 30])).toBe(15);
    expect(usualMinutes([])).toBe(0);
  });

  it("carries over a stand-up's own time, not the whole task's day", () => {
    // A 15 minute stand-up every day, and on four days a long review on the same task.
    const history = [
      ...base(),
      ...TEN.map((d) => entry(d, 1, 1, 15, "Standup")),
      ...TEN.slice(0, 4).map((d) => entry(d, 1, 1, 120, "Design review")),
    ];
    const s = suggestionsFor(TODAY, history, []).find((r) => r.projectId === 1)!;
    expect(s).toMatchObject({ key: "1:1", note: "Standup", minutes: 15, hits: 10 });
  });

  it("follows a change in length", () => {
    const older = workdays(20).slice(10);
    const history = [...base(), ...older.map((d) => entry(d, 1, 1, 60, "Standup")), ...TEN.slice(0, 6).map((d) => entry(d, 1, 1, 30, "Standup"))];
    expect(suggestionsFor(TODAY, history, []).find((r) => r.projectId === 1)!.minutes).toBe(30);
  });

  it("looks past the last ten days for a note's time when it's on only a few of them", () => {
    // The task is on 6 of the last 10 days, the stand-up note on 3 of those, and on 2 older days.
    const older = workdays(20).slice(10, 12);
    const history = [
      ...base(),
      ...TEN.slice(0, 3).map((d, i) => entry(d, 1, 1, [25, 40, 55][i], "Standup")),
      ...TEN.slice(3, 6).map((d) => entry(d, 1, 1, 60)),
      ...older.map((d) => entry(d, 1, 1, 25, "Standup")),
    ];
    expect(suggestionsFor(TODAY, history, []).find((r) => r.projectId === 1)).toMatchObject({ note: "Standup", minutes: 25 });
  });

  it("splits two repeats on the same task into two suggestions, each with its own time", () => {
    const history = [
      ...base(),
      ...TEN.map((d) => entry(d, 1, 1, 15, "Standup")),
      ...TEN.slice(0, 6).map((d, i) => entry(d, 1, 1, [120, 120, 90, 120, 150, 120][i], "Research")),
    ];
    const out = suggestionsFor(TODAY, history, []).filter((r) => r.projectId === 1);
    expect(out.map((s) => [s.key, s.note, s.minutes, s.hits])).toEqual([
      ["1:1:standup", "Standup", 15, 10],
      ["1:1:research", "Research", 120, 6],
    ]);
    // Logging the stand-up today leaves research suggested, and the other way round.
    const afterStandup = suggestionsFor(TODAY, history, [entry(0, 1, 1, 15, "standup")]).filter((r) => r.projectId === 1);
    expect(afterStandup.map((s) => s.note)).toEqual(["Research"]);
    // Dismissing one keeps the other.
    const skip = new Set(["1:1:research"]);
    expect(suggestionsFor(TODAY, history, [], { skip }).filter((r) => r.projectId === 1).map((s) => s.note)).toEqual(["Standup"]);
  });
});
