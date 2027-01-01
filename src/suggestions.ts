import type { TimeEntry } from "../shared/types";
import { addDays } from "../shared/time";

/** Look back over this many of your most recent logged days. Days with nothing logged are days off and don't count. */
export const LOOKBACK_DAYS = 10;
/** With fewer logged days than this there isn't a usual day yet, so nothing is suggested. */
export const MIN_HISTORY = 4;
/** Each logged day further back counts this much less than the one after it. */
export const DECAY = 0.85;
/** A suggestion needs at least this share of the lookback, both by plain count and recency weighted. */
export const BAR = 0.5;
/** At most this much is added to the weighted share for showing up on the same weekday. */
export const WEEKDAY_BOOST = 0.1;
/** Never more than this many suggestions on one day; past that, the most frequent ones are kept. */
export const MAX_PER_DAY = 5;
/** Suggestions may go this far past your usual day total, and within this much of it nothing is suggested. */
export const SLACK = 30;
/** Something you last logged more than this many days before the day is no longer suggested. */
export const STALE_DAYS = 14;
/** A suggestion's time comes from this many of the most recent days you logged that same thing. */
export const RECENT_TIMES = 5;

export interface Suggestion {
  /**
   * Stable for the same project and task, so a dismiss can be remembered. When one task has two
   * repeats with their own notes (a stand-up and a research block, say), each gets its own key with
   * the note on the end.
   */
  key: string;
  projectId: number;
  taskId: number;
  /** Only when the same note shows up on at least half the days it was logged. */
  note: string | null;
  /** Your usual time for it: from the last few days you logged that same thing (and that note, if it has one). */
  minutes: number;
  /** How many of the last `days` logged days had it. */
  hits: number;
  /** How many logged days were looked at (LOOKBACK_DAYS, or fewer for a new account). */
  days: number;
  /** Recency weighted share of those days, plus the weekday boost. */
  score: number;
}

const normalize = (note: string | null) => (note ?? "").trim().replace(/\s+/g, " ").toLowerCase();
export const suggestionKey = (e: Pick<TimeEntry, "projectId" | "taskId">) => `${e.projectId}:${e.taskId}`;

const weekdayOf = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).getDay();
};

/** True when any of these logged days falls on `weekday` (0 is Sunday). */
const worksOn = (weekday: number, loggedDays: Iterable<string>) => {
  for (const d of loggedDays) if (weekdayOf(d) === weekday) return true;
  return false;
};

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** Rounds to 5 minutes under an hour and to 15 from an hour up, never below 5 minutes. */
export const roundMinutes = (minutes: number) => {
  const step = minutes < 60 ? 5 : 15;
  return Math.max(5, Math.round(minutes / step) * step);
};

/**
 * Your usual time from the day totals of one repeat, newest first. Only the last RECENT_TIMES count,
 * so a stand-up that got shorter is suggested at its new length. When one time shows up on most of
 * them, that exact time is used (a 20 minute stand-up stays 20 minutes); otherwise the middle one,
 * rounded by `roundMinutes`.
 */
export function usualMinutes(newestFirst: number[]): number {
  const recent = newestFirst.filter((m) => m > 0).slice(0, RECENT_TIMES);
  if (!recent.length) return 0;
  const counts = new Map<number, number>();
  for (const m of recent) counts.set(m, (counts.get(m) ?? 0) + 1);
  const [top, count] = [...counts.entries()].sort((a, b) => b[1] - a[1] || recent.indexOf(a[0]) - recent.indexOf(b[0]))[0];
  if (count * 2 > recent.length) return Math.max(5, top);
  return roundMinutes(median(recent));
}

/**
 * The repeats that clear the bar for `date`, strongest first: the same project and task on at least
 * half of your last LOOKBACK_DAYS logged days, by plain count and with recent days counting more
 * (plus a small boost for the same weekday). Also returns your usual day total. Anything you
 * haven't logged in the STALE_DAYS before `date` is left out, however often it came up before that: days
 * off aren't in the lookback, so a long break wouldn't push it out. Days of the week with
 * no logged time anywhere in `history` are days off and get nothing. Nothing is left out
 * for today's entries here; see `suggestionsFor`.
 */
export function usualDay(date: string, history: TimeEntry[]): { candidates: Suggestion[]; usualMinutes: number } {
  // Group earlier entries by day; a day with no time is a day off.
  const byDay = new Map<string, TimeEntry[]>();
  for (const e of history) {
    if (e.date >= date || e.minutes <= 0) continue;
    byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);
  }
  const days = [...byDay.keys()].sort().reverse().slice(0, LOOKBACK_DAYS);
  if (days.length < MIN_HISTORY) return { candidates: [], usualMinutes: 0 };

  // A weekday you have never logged time on in the history you have (like Saturdays) is a day off,
  // so it gets no usual day and no suggestions.
  const weekday = weekdayOf(date);
  if (!worksOn(weekday, byDay.keys())) return { candidates: [], usualMinutes: 0 };
  const weights = days.map((_, i) => DECAY ** i);
  const totalWeight = weights.reduce((s, w) => s + w, 0);
  const sameWeekday = days.filter((d) => weekdayOf(d) === weekday).length;

  type Seen = { projectId: number; taskId: number; perDay: number[]; notes: Map<string, { note: string; count: number; last: string }>; last: string; weight: number; sameWeekday: number };
  const found = new Map<string, Seen>();
  days.forEach((day, i) => {
    const totals = new Map<string, { entry: TimeEntry; minutes: number; notes: Set<string> }>();
    for (const e of byDay.get(day)!) {
      const k = suggestionKey(e);
      const t = totals.get(k) ?? { entry: e, minutes: 0, notes: new Set<string>() };
      t.minutes += e.minutes;
      if (normalize(e.note)) t.notes.add(e.note!.trim());
      totals.set(k, t);
    }
    for (const [k, { entry, minutes, notes }] of totals) {
      const f: Seen = found.get(k) ?? { projectId: entry.projectId, taskId: entry.taskId, perDay: [], notes: new Map(), last: day, weight: 0, sameWeekday: 0 };
      f.perDay.push(minutes);
      f.weight += weights[i];
      if (weekdayOf(day) === weekday) f.sameWeekday++;
      // Days are walked newest first, so the most recent wording of a note, and the last day it was logged, are the ones kept.
      for (const note of notes) {
        const n = f.notes.get(normalize(note));
        f.notes.set(normalize(note), { note: n?.note ?? note, count: (n?.count ?? 0) + 1, last: n?.last ?? day });
      }
      found.set(k, f);
    }
  });

  // The usual time looks past the lookback, at every earlier day in `history`, newest first.
  const allDays = [...byDay.keys()].sort().reverse();
  /** Day totals for one project and task, counting only entries with `note` when there is one. */
  const timesFor = (key: string, note: string | null) =>
    allDays
      .map((d) => byDay.get(d)!.reduce((s, e) => (suggestionKey(e) === key && (note === null || normalize(e.note) === normalize(note)) ? s + e.minutes : s), 0))
      .filter((m) => m > 0);

  const oldest = addDays(date, -STALE_DAYS);
  const candidates: Suggestion[] = [];
  for (const [key, f] of found) {
    if (f.last < oldest) continue;
    const hits = f.perDay.length;
    const boost = sameWeekday ? WEEKDAY_BOOST * (f.sameWeekday / sameWeekday) : 0;
    const score = f.weight / totalWeight + boost;
    if (hits < days.length * BAR || score < BAR) continue;
    const base = { projectId: f.projectId, taskId: f.taskId, days: days.length, score };
    // Notes on at least half the days it was logged, most often first. One that stopped is left out, even if the task goes on.
    const repeats = [...f.notes.values()].filter((n) => n.count >= hits * BAR && n.last >= oldest).sort((a, b) => b.count - a.count);
    // Two or more notes that each clear the bar by themselves (a stand-up and research on the same
    // task) are separate repeats, each with its own time. Otherwise it's one suggestion, as before.
    const own = repeats.filter((n) => n.count >= days.length * BAR);
    if (own.length >= 2) {
      for (const n of own) candidates.push({ ...base, key: `${key}:${normalize(n.note)}`, note: n.note, minutes: usualMinutes(timesFor(key, n.note)), hits: n.count });
    } else {
      const note = repeats[0]?.note ?? null;
      candidates.push({ ...base, key, note, minutes: usualMinutes(timesFor(key, note)), hits });
    }
  }
  candidates.sort((a, b) => b.score - a.score || b.hits - a.hits || b.minutes - a.minutes || a.key.localeCompare(b.key));
  return { candidates, usualMinutes: median(days.map((d) => byDay.get(d)!.reduce((s, e) => s + e.minutes, 0))) };
}

/**
 * Suggestions for `date` under "Your usual day": the `usualDay` repeats, prefilled with your usual
 * time for each, leaving out anything already logged that day, dismissed, or no longer loggable. Only what's
 * left of a usual day total is filled, so fewer show as the day fills up and none within SLACK of it.
 * At most MAX_PER_DAY show, most frequent first (most logged days in the lookback), then strongest.
 * Returns an empty list when nothing clears the bar.
 */
export function suggestionsFor(
  date: string,
  history: TimeEntry[],
  dayEntries: TimeEntry[],
  { skip = new Set<string>(), canLog = () => true }: { skip?: Set<string>; canLog?: (projectId: number, taskId: number) => boolean } = {},
): Suggestion[] {
  const { candidates, usualMinutes } = usualDay(date, history);
  const left = usualMinutes - dayEntries.reduce((s, e) => s + e.minutes, 0);
  if (!candidates.length || left <= SLACK) return [];
  // A task's suggestion counts as logged by any entry on that task; one of a task's separate repeats only by an entry with its note.
  const tracked = new Set(dayEntries.flatMap((e) => [suggestionKey(e), `${suggestionKey(e)}:${normalize(e.note)}`]));
  const out: Suggestion[] = [];
  let planned = 0;
  // Most frequent first, so when there are more than MAX_PER_DAY the ones you log most often are kept.
  const byFrequency = [...candidates].sort((a, b) => b.hits - a.hits || b.score - a.score);
  for (const s of byFrequency) {
    if (out.length >= MAX_PER_DAY) break;
    if (tracked.has(s.key) || skip.has(s.key) || !canLog(s.projectId, s.taskId)) continue;
    if (planned + s.minutes > left + SLACK) continue;
    out.push(s);
    planned += s.minutes;
  }
  return out;
}
