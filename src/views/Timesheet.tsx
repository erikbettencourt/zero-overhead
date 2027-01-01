import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type { Summary, TimeEntry } from "../../shared/types";
import { addDays, formatDollars, formatHm, parseDuration, startOfWeek, toIsoDate } from "../../shared/time";
import { api } from "../api";
import { useAction } from "../state";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import WeekGrid from "./Week";
import { DayBody, isShortcutTarget, nudgeHours, rememberPick, useChoices } from "./Day";

const MAX_MINUTES = 24 * 60;

export type Mode = "day" | "week";

export function toDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}
export const dayLabel = (iso: string, opts: Intl.DateTimeFormatOptions = { weekday: "long", month: "short", day: "numeric" }) =>
  toDate(iso).toLocaleDateString("en-US", opts);

function rangeLabel(start: string) {
  const a = toDate(start);
  const b = toDate(addDays(start, 6));
  const month = (d: Date) => d.toLocaleString("en-US", { month: "short" });
  return a.getMonth() === b.getMonth() ? `${month(a)} ${a.getDate()} to ${b.getDate()}` : `${month(a)} ${a.getDate()} to ${month(b)} ${b.getDate()}`;
}

/** One week of entries, shared by the Day and Week views so switching between them is instant. */
export default function Timesheet({ mode, date }: { mode: Mode; date: string }) {
  const today = toIsoDate(new Date());
  const weekStart = startOfWeek(date);
  const weekEnd = addDays(weekStart, 6);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const [entries, setEntries] = useState<TimeEntry[] | null>(null);
  // The six weeks before this one, for the Day view's suggestions.
  const [history, setHistory] = useState<TimeEntry[] | null>(null);
  const [dialog, setDialog] = useState<{ date: string; entry?: TimeEntry } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  // The last entry the New entry form added, so the Day view can select it.
  const [added, setAdded] = useState<number | null>(null);
  useEffect(() => setAdded(null), [mode, date]);
  const run = useAction();

  const load = useCallback(async () => {
    const list = await run(() => api.entries(weekStart, weekEnd));
    if (list) setEntries(list);
  }, [run, weekStart, weekEnd]);

  useEffect(() => {
    setEntries(null);
    void load();
  }, [load]);

  useEffect(() => {
    if (mode !== "day") return;
    let live = true;
    setHistory(null);
    void run(() => api.entries(addDays(weekStart, -42), addDays(weekStart, -1))).then((list) => live && list && setHistory(list));
    return () => {
      live = false;
    };
  }, [mode, weekStart, run]);

  const upsert = useCallback(
    (entry: TimeEntry) =>
      setEntries((es) => {
        const list = (es ?? []).filter((e) => e.id !== entry.id);
        return entry.date >= weekStart && entry.date <= weekEnd ? [...list, entry] : list;
      }),
    [weekStart, weekEnd],
  );
  const remove = useCallback((id: number) => setEntries((es) => (es ?? []).filter((e) => e.id !== id)), []);

  const step = mode === "day" ? 1 : 7;
  const isCurrent = mode === "day" ? date === today : weekStart === startOfWeek(today);
  const go = (d: string, m: Mode = mode) => (location.hash = `#/${m}/${d}`);
  const newEntryDate = mode === "day" ? date : today >= weekStart && today <= weekEnd ? today : weekStart;
  const weekTotal = (entries ?? []).reduce((s, e) => s + e.minutes, 0);
  const thisWeek = startOfWeek(today);
  const whichWeek = weekStart === thisWeek ? "this week" : weekStart === addDays(thisWeek, -7) ? "last week" : `week of ${dayLabel(weekStart, { month: "short", day: "numeric" })}`;

  // What the week is worth, at the same rates Reports and invoices use. Refreshed as entries change.
  const [money, setMoney] = useState<Summary | null>(null);
  useEffect(() => setMoney(null), [weekStart]);
  useEffect(() => {
    if (!entries) return;
    let live = true;
    const t = setTimeout(() => void run(() => api.summary(weekStart, weekEnd)).then((s) => live && s && setMoney(s)), 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [entries, weekStart, weekEnd, run]);
  const earned = money?.clients.reduce((s, c) => s + c.earnedCents, 0) ?? 0;
  const dayTotal = (entries ?? []).filter((e) => e.date === date).reduce((s, e) => s + e.minutes, 0);
  // Hours, then money. Anything that would read zero is left out.
  const subtext = entries
    ? [
        mode === "day" && dayTotal > 0 && `${formatHm(dayTotal)} ${date === today ? "today" : `on ${dayLabel(date, { weekday: "long" })}`}`,
        weekTotal > 0 && `${formatHm(weekTotal)} ${whichWeek}`,
        money && earned > 0 && `${formatDollars(earned)} billable`,
      ].filter(Boolean)
    : [];

  // Left and right change the week here; the Day view handles its own keys.
  useEffect(() => {
    if (mode !== "week") return;
    function onKey(e: globalThis.KeyboardEvent) {
      if (!isShortcutTarget(e)) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        location.hash = `#/week/${addDays(date, e.key === "ArrowLeft" ? -7 : 7)}`;
      } else if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        setDialog({ date: newEntryDate });
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, date, newEntryDate]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Timesheet</h1>
          <p className="num mt-0.5 min-h-5 text-sm text-subtle-foreground">
            {subtext.map((part, i) => (
              <span key={i}>
                {i > 0 && <span aria-hidden="true" className="mx-1.5">·</span>}
                {part}
              </span>
            ))}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isCurrent && (
            <Button variant="link" size="sm" onClick={() => go(today)}>
              {mode === "day" ? "Back to today" : "Back to this week"}
            </Button>
          )}
          <div className="flex">
            <Button variant="outline" size="icon" className="rounded-r-none" aria-label={mode === "day" ? "Previous day" : "Previous week"} onClick={() => go(addDays(date, -step))}>
              <ChevronLeftIcon />
            </Button>
            <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" className="-mx-px min-w-56 rounded-none" aria-label="Choose a date">
                  <CalendarIcon className="text-muted-foreground" />
                  {isCurrent && <span className="text-now">{mode === "day" ? "Today" : "This week"}</span>}
                  {mode === "day" ? dayLabel(date) : rangeLabel(weekStart)}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end">
                <Calendar
                  mode="single"
                  selected={toDate(date)}
                  defaultMonth={toDate(date)}
                  onSelect={(d) => {
                    if (!d) return;
                    setPickerOpen(false);
                    go(toIsoDate(d));
                  }}
                />
              </PopoverContent>
            </Popover>
            <Button variant="outline" size="icon" className="rounded-l-none" aria-label={mode === "day" ? "Next day" : "Next week"} onClick={() => go(addDays(date, step))}>
              <ChevronRightIcon />
            </Button>
          </div>
          <Tabs value={mode} onValueChange={(m) => go(date, m as Mode)}>
            <TabsList>
              <TabsTrigger value="day">Day</TabsTrigger>
              <TabsTrigger value="week">Week</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>

      {mode === "day" ? (
        <DayBody
          date={date}
          today={today}
          days={days}
          entries={entries}
          history={history}
          added={added}
          onStep={(n) => go(addDays(date, n))}
          onUpsert={upsert}
          onRemove={remove}
          onNew={() => setDialog({ date })}
          onFullForm={(entry) => setDialog({ date: entry.date, entry })}
        />
      ) : (
        <WeekGrid days={days} today={today} entries={entries} onUpsert={upsert} reload={load} />
      )}

      <Dialog open={!!dialog} onOpenChange={(o) => !o && setDialog(null)}>
        {dialog && (
          <EntryDialog
            key={dialog.entry?.id ?? `new-${dialog.date}`}
            date={dialog.date}
            entry={dialog.entry}
            onClose={() => setDialog(null)}
            onSaved={(e) => {
              upsert(e);
              if (!dialog.entry && mode === "day") setAdded(e.id);
              setDialog(null);
            }}
            onDeleted={(id) => {
              remove(id);
              setDialog(null);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

function EntryDialog({
  date,
  entry,
  onClose,
  onSaved,
  onDeleted,
}: {
  date: string;
  entry?: TimeEntry;
  onClose: () => void;
  onSaved: (e: TimeEntry) => void;
  onDeleted: (id: number) => void;
}) {
  const run = useAction();
  const { projects, tasksFor, defaultPick } = useChoices(entry);
  const [projectId, setProjectId] = useState<number>(() => entry?.projectId ?? defaultPick()[0]);
  const [taskId, setTaskId] = useState<number>(() => entry?.taskId ?? defaultPick()[1]);
  const [note, setNote] = useState(entry?.note ?? "");
  const [hours, setHours] = useState(entry ? formatHm(entry.minutes) : "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const added = useRef(false);
  const tasks = tasksFor(projectId);

  function pickProject(id: number) {
    setProjectId(id);
    const next = tasksFor(id);
    if (!next.some((t) => t.id === taskId)) setTaskId(next[0]?.id ?? 0);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!projectId || !taskId) return setError("Choose a project and task.");
    const minutes = parseDuration(hours || "0");
    if (minutes === null || minutes > MAX_MINUTES) return setError("Enter the time like 1h 30m, 1:30 or 1.5.");
    if (!entry && minutes === 0) {
      document.getElementById("entry-hours")?.focus();
      return setError("Enter how long it took.");
    }
    setError(null);
    setSaving(true);
    const body = { projectId, taskId, minutes, note: note.trim() || null };
    const saved = await run(() => (entry ? api.updateEntry(entry.id, body) : api.createEntry({ ...body, date })));
    setSaving(false);
    if (!saved) return;
    rememberPick(projectId, taskId);
    added.current = !entry;
    onSaved(saved);
  }

  async function del() {
    if (!entry) return;
    const ok = await run(async () => {
      await api.deleteEntry(entry.id);
      return true;
    });
    if (ok) onDeleted(entry.id);
  }

  // Enter saves from anywhere in the form, Shift+Enter starts a new line in Notes. Lists and buttons keep their own Enter.
  const enterSaves = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || (e.target as HTMLElement).closest("[role=listbox], [role=combobox], button")) return;
    e.preventDefault();
    if (!saving) e.currentTarget.requestSubmit();
  };

  // After adding an entry on the Day view, the keyboard goes to the list, where it's selected, not back to the button.
  const toList = (e: Event) => {
    const list = added.current && document.querySelector<HTMLElement>("[data-day-card]");
    if (!list) return;
    e.preventDefault();
    list.focus({ preventScroll: true });
  };

  return (
    <DialogContent onCloseAutoFocus={toList}>
      <DialogHeader>
        <DialogTitle>{entry ? "Edit entry" : "New entry"}</DialogTitle>
        <DialogDescription>{dayLabel(date, { weekday: "long", month: "long", day: "numeric" })}</DialogDescription>
      </DialogHeader>
      <form onSubmit={(e) => void save(e)} onKeyDown={enterSaves} className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="entry-project">Project</Label>
          <Select value={String(projectId)} onValueChange={(v) => pickProject(Number(v))}>
            <SelectTrigger id="entry-project" className="h-auto min-h-12">
              <SelectValue placeholder="Choose a project">
                {(() => {
                  const hit = projects.flatMap(([client, list]) => list.map((p) => [client, p] as const)).find(([, p]) => p.id === projectId);
                  return hit ? (
                    <span className="flex flex-col">
                      <span className="text-xs text-muted-foreground">{hit[0]}</span>
                      <span className="font-semibold">{hit[1].name}</span>
                    </span>
                  ) : null;
                })()}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {projects.map(([client, list]) => (
                <SelectGroup key={client}>
                  <SelectLabel>{client}</SelectLabel>
                  {list.map((p) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="entry-task">Task</Label>
          <Select value={taskId ? String(taskId) : ""} onValueChange={(v) => setTaskId(Number(v))}>
            <SelectTrigger id="entry-task">
              <SelectValue placeholder="Choose a task" />
            </SelectTrigger>
            <SelectContent>
              {tasks.map((t) => (
                <SelectItem key={t.id} value={String(t.id)}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-[1fr_8rem] gap-3">
          <div className="grid gap-2">
            <Label htmlFor="entry-note">Notes</Label>
            <Textarea
              id="entry-note"
              autoFocus
              className="min-h-24 resize-y"
              placeholder="What was this time for?"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <div className="grid content-start gap-2">
            <Label htmlFor="entry-hours">Hours</Label>
            <Input
              id="entry-hours"
              inputMode="decimal"
              className="num h-24 text-right text-3xl font-bold md:text-3xl"
              placeholder="0h"
              value={hours}
              aria-invalid={!!error}
              aria-describedby={error ? "entry-error" : undefined}
              onChange={(e) => setHours(e.target.value)}
              onKeyDown={(e) => nudgeHours(e, hours, setHours)}
            />
          </div>
        </div>
        {error && <p id="entry-error" className="-mt-2 text-sm text-destructive">{error}</p>}
        <DialogFooter className="mt-1">
          {entry && (
            <Button type="button" variant="ghost" className="mr-auto text-muted-foreground hover:text-destructive" onClick={() => void del()}>
              Delete
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {entry ? "Save entry" : "Add entry"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
