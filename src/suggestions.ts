import type { TimeEntry } from "../shared/types";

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

export interface Suggestion {
  /** Stable for the same project and task, so a dismiss can be remembered. */
  key: string;
  projectId: number;
  taskId: number;
  /** Only when the same note shows up on at least half the days it was logged. */
  note: string | null;
  /** Your typical time for it on a day you log it. */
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

/** Typical time, on the 15 minute grid most entries use, never zero. */
const typical = (values: number[]) => Math.max(15, Math.round(median(values) / 15) * 15);

/**
 * The repeats that clear the bar for `date`, strongest first: the same project and task on at least
 * half of your last LOOKBACK_DAYS logged days, by plain count and with recent days counting more
 * (plus a small boost for the same weekday). Also returns your usual day total. Days of the week with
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

  type Seen = { projectId: number; taskId: number; perDay: number[]; notes: Map<string, { note: string; count: number }>; weight: number; sameWeekday: number };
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
      const f: Seen = found.get(k) ?? { projectId: entry.projectId, taskId: entry.taskId, perDay: [], notes: new Map(), weight: 0, sameWeekday: 0 };
      f.perDay.push(minutes);
      f.weight += weights[i];
      if (weekdayOf(day) === weekday) f.sameWeekday++;
      // Days are walked newest first, so the most recent wording of a note is the one kept.
      for (const note of notes) {
        const n = f.notes.get(normalize(note));
        f.notes.set(normalize(note), { note: n?.note ?? note, count: (n?.count ?? 0) + 1 });
      }
      found.set(k, f);
    }
  });

  const candidates: Suggestion[] = [];
  for (const [key, f] of found) {
    const hits = f.perDay.length;
    const boost = sameWeekday ? WEEKDAY_BOOST * (f.sameWeekday / sameWeekday) : 0;
    const score = f.weight / totalWeight + boost;
    if (hits < days.length * BAR || score < BAR) continue;
    const common = [...f.notes.values()].sort((a, b) => b.count - a.count)[0];
    candidates.push({
      key,
      projectId: f.projectId,
      taskId: f.taskId,
      note: common && common.count >= hits * BAR ? common.note : null,
      minutes: typical(f.perDay),
      hits,
      days: days.length,
      score,
    });
  }
  candidates.sort((a, b) => b.score - a.score || b.hits - a.hits || b.minutes - a.minutes || a.key.localeCompare(b.key));
  return { candidates, usualMinutes: median(days.map((d) => byDay.get(d)!.reduce((s, e) => s + e.minutes, 0))) };
}

/**
 * Suggestions for `date` under "Your usual day": the `usualDay` repeats, prefilled with the typical
 * time, leaving out anything already logged that day, dismissed, or no longer loggable. Only what's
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
  const tracked = new Set(dayEntries.map(suggestionKey));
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
