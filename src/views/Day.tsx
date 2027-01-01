import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { EllipsisIcon, KeyboardIcon, LockIcon, PencilIcon, PlusIcon, SparklesIcon, Trash2Icon, XIcon } from "lucide-react";
import type { TimeEntry } from "../../shared/types";
import { formatHm, parseDuration } from "../../shared/time";
import { api } from "../api";
import { useAction, useData } from "../state";
import { suggestionsFor, type Suggestion } from "../suggestions";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { dayLabel } from "./Timesheet";

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MAX_MINUTES = 24 * 60;
const NUDGE = 30;
export const LAST_PICK = "zo.lastProjectTask";
const SKIPPED = "zo.skippedSuggestions";
const SHORTCUTS_HIDDEN = "zo.shortcutsHidden";

/* Choosing a project and task, shared by the inline rows here and the entry form. */

export function readLastPick(): [number, number] {
  try {
    const [p, t] = (localStorage.getItem(LAST_PICK) ?? "").split(":").map(Number);
    return [p || 0, t || 0];
  } catch {
    return [0, 0];
  }
}

export function rememberPick(projectId: number, taskId: number) {
  try {
    localStorage.setItem(LAST_PICK, `${projectId}:${taskId}`);
  } catch {
    // Remembering the last pick is a convenience only.
  }
}

/** Projects you can log to, grouped by client, and each one's tasks. An entry's own project and task stay listed even if archived since. */
export function useChoices(entry?: Pick<TimeEntry, "projectId" | "taskId">) {
  const { data, clientById, taskById } = useData();
  const projects = useMemo(() => {
    const ok = data.projects.filter((p) => {
      const c = clientById.get(p.clientId);
      const live = !p.archived && c && !c.archived && data.projectTasks.some((pt) => pt.projectId === p.id && !taskById.get(pt.taskId)?.archived);
      return live || p.id === entry?.projectId;
    });
    const groups = new Map<string, typeof ok>();
    for (const p of ok) {
      const client = clientById.get(p.clientId)?.name ?? "";
      groups.set(client, [...(groups.get(client) ?? []), p]);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([client, list]) => [client, list.sort((a, b) => a.name.localeCompare(b.name))] as const);
  }, [data.projects, data.projectTasks, clientById, taskById, entry?.projectId]);

  const tasksFor = useCallback(
    (projectId: number) =>
      data.projectTasks
        .filter((pt) => pt.projectId === projectId)
        .map((pt) => taskById.get(pt.taskId)!)
        .filter((t) => t && (!t.archived || (entry && t.id === entry.taskId && projectId === entry.projectId)))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [data.projectTasks, taskById, entry],
  );

  /** The last project and task you used, if you still can, or else the first one. */
  const defaultPick = useCallback((): [number, number] => {
    const [p, t] = readLastPick();
    const all = projects.flatMap(([, l]) => l);
    const projectId = all.some((x) => x.id === p) ? p : (all[0]?.id ?? 0);
    const tasks = tasksFor(projectId);
    return [projectId, p === projectId && tasks.some((x) => x.id === t) ? t : (tasks[0]?.id ?? 0)];
  }, [projects, tasksFor]);

  return { projects, tasksFor, defaultPick };
}

/* Dismissed suggestions are remembered per day, on this device. */

function readSkipped(): Record<string, string[]> {
  try {
    return JSON.parse(localStorage.getItem(SKIPPED) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

function useSkipped(date: string) {
  const [all, setAll] = useState(readSkipped);
  const skip = useCallback(
    (key: string) =>
      setAll((prev) => {
        const next = { ...prev, [date]: [...(prev[date] ?? []), key] };
        // Only recent days matter; keep the last month or so.
        for (const d of Object.keys(next).sort().slice(0, -31)) delete next[d];
        try {
          localStorage.setItem(SKIPPED, JSON.stringify(next));
        } catch {
          // Skips only last for this visit then.
        }
        return next;
      }),
    [date],
  );
  return { skipped: useMemo(() => new Set(all[date] ?? []), [all, date]), skip };
}

/* The shortcuts bar shows until you close it, on this device. ? or the keyboard icon brings it back. */

function useShortcutsBar() {
  const [shown, setShown] = useState(() => {
    try {
      return localStorage.getItem(SHORTCUTS_HIDDEN) !== "1";
    } catch {
      return true;
    }
  });
  const set = useCallback((next: boolean) => {
    setShown(next);
    try {
      if (next) localStorage.removeItem(SHORTCUTS_HIDDEN);
      else localStorage.setItem(SHORTCUTS_HIDDEN, "1");
    } catch {
      // Then it only stays closed for this visit.
    }
  }, []);
  return [shown, set] as const;
}

/** Up and down in an Hours field add or take off 30 minutes. Anything typed is kept exactly. */
export function nudgeHours(e: ReactKeyboardEvent<HTMLInputElement>, value: string, onChange: (v: string) => void) {
  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
  e.preventDefault();
  const now = parseDuration(value);
  if (now === null) return;
  onChange(formatHm(Math.min(MAX_MINUTES, Math.max(0, now + (e.key === "ArrowUp" ? NUDGE : -NUDGE)))) || "0h");
}

/** Keys typed into a field, a menu or a dialog are theirs, not shortcuts. */
export function isShortcutTarget(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return false;
  const t = e.target as HTMLElement | null;
  if (t?.closest?.("input, textarea, select, [contenteditable=true], [role=combobox], [role=menu], [role=listbox], [role=dialog], [role=tablist]")) return false;
  // Enter and Tab on a focused button or link are that control's own.
  if ((e.key === "Enter" || e.key === "Tab" || e.key === " ") && t?.closest?.("button, a")) return false;
  return !document.querySelector("[role=dialog], [role=menu], [role=listbox]");
}

/** The entry line a click away from an open row landed on, to open next. */
type Next = { id: number; focus: "note" | "hours" };

/**
 * Calls `onAway` when you click anywhere outside `ref`, so an open row can save and close. A click on
 * another entry line passes that line along so it opens next, and the click itself goes no further.
 * Clicks in an open task list, menu or dialog are theirs, as are clicks while one is open. A mouse
 * counts on press; a finger only on a tap, so scrolling the page leaves the row open. A press on a button
 * or link waits for its click, because closing the row first would move the button out from under the mouse.
 */
function useClickAway(ref: { current: HTMLElement | null }, onAway: (next?: Next) => void) {
  const handler = useRef(onAway);
  useEffect(() => {
    handler.current = onAway;
  });
  useEffect(() => {
    let mouse = false;
    function away(ev: MouseEvent) {
      const t = ev.target as HTMLElement | null;
      if (!t || ev.button !== 0 || ref.current?.contains(t)) return;
      if (t.closest?.("[role=listbox], [role=menu], [role=dialog], [data-radix-popper-content-wrapper]") || document.querySelector("[role=listbox], [role=menu], [role=dialog]")) return;
      const line = t.closest?.<HTMLElement>("[data-entry-line]");
      const next: Next | undefined = line && !t.closest("button, a, input, select, textarea") ? { id: Number(line.dataset.entryLine), focus: t.closest("[data-hours]") ? "hours" : "note" } : undefined;
      // Keeps the click from also landing on the line underneath while the row saves.
      if (next) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      handler.current(next);
    }
    function onPointerDown(ev: PointerEvent) {
      // Menus and tabs already act on press, so the row has to save then too.
      const waits = (ev.target as HTMLElement | null)?.closest?.("button:not([aria-haspopup], [role=tab]), a");
      mouse = ev.pointerType === "mouse" && !waits;
      if (mouse) away(ev);
    }
    function onClick(ev: MouseEvent) {
      // A click from the keyboard has no press before it, so it has a detail of 0.
      if (!mouse || ev.detail === 0) away(ev);
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("click", onClick, true);
    };
  }, [ref]);
}

type Selected = { kind: "entry"; id: number } | { kind: "suggestion"; key: string };
type Mode = { kind: "view" } | { kind: "edit"; id: number; focus: "note" | "hours" } | { kind: "confirm"; id: number };

export function DayBody({
  date,
  today,
  days,
  entries,
  history,
  added,
  onStep,
  onUpsert,
  onRemove,
  onNew,
  onFullForm,
}: {
  date: string;
  today: string;
  days: string[];
  entries: TimeEntry[] | null;
  /** The six weeks before this one, for suggestions. */
  history: TimeEntry[] | null;
  /** The entry the New entry form just added, to select it. */
  added: number | null;
  onStep: (days: number) => void;
  onUpsert: (e: TimeEntry) => void;
  onRemove: (id: number) => void;
  /** Opens the New entry form for this day. */
  onNew: () => void;
  onFullForm: (entry: TimeEntry) => void;
}) {
  const run = useAction();
  const { data, projectById, clientById, taskById } = useData();
  const [selected, setSelected] = useState<Selected | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: "view" });
  const { skipped, skip } = useSkipped(date);
  const [shortcutsShown, setShortcutsShown] = useShortcutsBar();

  useEffect(() => {
    setSelected(null);
    setMode({ kind: "view" });
  }, [date]);

  // Select what the New entry form just added, so the keyboard picks up from there.
  useEffect(() => {
    if (added !== null) setSelected({ kind: "entry", id: added });
  }, [added]);

  const dayTotal = (d: string) => (entries ?? []).filter((e) => e.date === d).reduce((s, e) => s + e.minutes, 0);
  const list = useMemo(() => (entries ?? []).filter((e) => e.date === date).sort((a, b) => a.id - b.id), [entries, date]);
  const total = list.reduce((s, e) => s + e.minutes, 0);

  const canLog = useCallback(
    (projectId: number, taskId: number) => {
      const p = projectById.get(projectId);
      const c = p && clientById.get(p.clientId);
      const t = taskById.get(taskId);
      return !!(p && !p.archived && c && !c.archived && t && !t.archived && data.projectTasks.some((pt) => pt.projectId === projectId && pt.taskId === taskId));
    },
    [projectById, clientById, taskById, data.projectTasks],
  );
  // Suggestions only for days that have happened, once the history is in.
  const suggestions = useMemo(
    () =>
      entries && history && date <= today
        ? suggestionsFor(date, [...history, ...entries.filter((e) => e.date < date)], list, { skip: skipped, canLog })
        : [],
    [entries, history, date, today, list, skipped, canLog],
  );

  // Everything the arrow keys move through, top to bottom.
  const order: Selected[] = useMemo(
    () => [...list.map((e) => ({ kind: "entry", id: e.id }) as const), ...suggestions.map((s) => ({ kind: "suggestion", key: s.key }) as const)],
    [list, suggestions],
  );
  const same = (a: Selected | null, b: Selected) => !!a && a.kind === b.kind && (a.kind === "entry" ? a.id === (b as { id: number }).id : a.key === (b as { key: string }).key);
  const isSelected = (s: Selected) => same(selected, s);

  // Once an action finishes, hand the keyboard back to the list.
  const focusList = () => requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-day-card]")?.focus({ preventScroll: true }));

  /**
   * After an open row closes: open the line you clicked on next, if any. A click elsewhere on the page
   * leaves the keyboard where you clicked, and doesn't undo anything you started meanwhile (like deleting another entry).
   */
  const closeRow = (closing: Mode, select: number | null, next: Next | undefined, away: boolean) => {
    const target = next && list.find((x) => x.id === next.id);
    if (target) {
      setSelected({ kind: "entry", id: target.id });
      setMode(target.locked ? { kind: "view" } : { kind: "edit", id: target.id, focus: next.focus });
      return;
    }
    setMode((m) => (m === closing ? { kind: "view" } : m));
    if (away) return;
    if (select !== null) setSelected({ kind: "entry", id: select });
    focusList();
  };

  useEffect(() => {
    if (!selected) return;
    const id = selected.kind === "entry" ? `entry-${selected.id}` : `suggestion-${selected.key}`;
    document.getElementById(id)?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const addSuggestion = useCallback(
    async (s: Suggestion) => {
      const created = await run(() => api.createEntry({ projectId: s.projectId, taskId: s.taskId, date, minutes: s.minutes, note: s.note }));
      if (created) {
        onUpsert(created);
        setSelected({ kind: "entry", id: created.id });
      }
    },
    [run, date, onUpsert],
  );

  // One at a time, so a failure stops the rest and nothing is added twice.
  const addAll = useCallback(async () => {
    for (const s of suggestions) {
      const created = await run(() => api.createEntry({ projectId: s.projectId, taskId: s.taskId, date, minutes: s.minutes, note: s.note }));
      if (!created) return;
      onUpsert(created);
      setSelected({ kind: "entry", id: created.id });
    }
  }, [run, date, onUpsert, suggestions]);

  const del = useCallback(
    async (id: number) => {
      const ok = await run(async () => {
        await api.deleteEntry(id);
        return true;
      });
      setMode({ kind: "view" });
      if (!ok) return;
      const i = order.findIndex((o) => o.kind === "entry" && o.id === id);
      const rest = order.filter((o) => !(o.kind === "entry" && o.id === id));
      setSelected(rest[Math.min(i, rest.length - 1)] ?? null);
      onRemove(id);
      focusList();
    },
    [run, order, onRemove],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (mode.kind === "confirm") {
        // The confirm row owns Enter and Esc, except in an open form or menu. A focused button keeps its own Enter.
        if (e.defaultPrevented || document.querySelector("[role=dialog], [role=menu], [role=listbox]")) return;
        if (e.key === "Enter" && (e.target as HTMLElement | null)?.closest?.("button, a")) return;
        if (e.key === "Enter") {
          e.preventDefault();
          void del(mode.id);
        } else if (e.key === "Escape") {
          e.preventDefault();
          setMode({ kind: "view" });
          focusList();
        }
        return;
      }
      if (mode.kind !== "view" || !isShortcutTarget(e)) return;
      const at = selected ? order.findIndex((o) => same(selected, o)) : -1;
      const entry = selected?.kind === "entry" ? list.find((x) => x.id === selected.id) : undefined;
      const suggestion = selected?.kind === "suggestion" ? suggestions.find((x) => x.key === selected.key) : undefined;

      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        onStep(e.key === "ArrowLeft" ? -1 : 1);
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (order.length === 0) return;
        e.preventDefault();
        const next = at === -1 ? (e.key === "ArrowDown" ? 0 : order.length - 1) : Math.max(0, Math.min(order.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)));
        setSelected(order[next]);
      } else if ((e.key === "Tab" || e.key === "Enter") && entry && !e.shiftKey) {
        e.preventDefault();
        if (!entry.locked) setMode({ kind: "edit", id: entry.id, focus: "note" });
      } else if (e.key === "Enter" && suggestion) {
        e.preventDefault();
        void addSuggestion(suggestion);
      } else if ((e.key === "s" || e.key === "S") && suggestion) {
        e.preventDefault();
        setSelected(order[at + 1] ?? order[at - 1] ?? null);
        skip(suggestion.key);
      } else if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        onNew();
      } else if (e.key === "?") {
        e.preventDefault();
        setShortcutsShown(!shortcutsShown);
      } else if (e.key === "Escape" && selected) {
        setSelected(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const weekday = dayLabel(date, { weekday: "long" });
  const busy = mode.kind !== "view";
  const empty = list.length === 0 && suggestions.length === 0;

  return (
    <>
      <nav className="mt-5 grid grid-cols-7 gap-1" aria-label="Days this week">
        {days.map((d, i) => {
          const isCurrent = d === date;
          const isToday = d === today;
          return (
            <a
              key={d}
              href={`#/day/${d}`}
              aria-current={isCurrent ? "date" : undefined}
              className={cn("min-w-0 rounded-md px-1.5 py-2 text-sm transition-colors sm:px-3", isCurrent ? "bg-primary text-primary-foreground shadow-xs" : "hover:bg-accent")}
            >
              <span className={cn("flex items-center gap-1.5 font-semibold", !isCurrent && (isToday ? "text-now" : "text-muted-foreground"))}>
                {DAY_NAMES[i]}{" "}
                <span className="num hidden font-normal sm:inline">
                  {Number(d.slice(5, 7))}/{Number(d.slice(8, 10))}
                </span>
                {isToday && <span className={cn("size-1.5 rounded-full", isCurrent ? "bg-primary-foreground" : "bg-now")} aria-label="Today" />}
              </span>
              <span className={cn("num block min-h-5 text-xs whitespace-nowrap sm:text-sm", !isCurrent && !dayTotal(d) && "text-muted-foreground")}>
                {entries ? formatHm(dayTotal(d)) || "0h" : ""}
              </span>
            </a>
          );
        })}
      </nav>

      <Card className="mt-4 overflow-hidden outline-none" tabIndex={-1} data-day-card aria-label={`Entries for ${weekday}`}>
        {entries === null ? (
          <p className="px-5 py-14 text-center text-muted-foreground">Loading…</p>
        ) : empty ? (
          <div className="px-5 py-14 text-center">
            <p className="font-semibold">Nothing tracked on {weekday}</p>
            <p className="mt-1 text-sm text-muted-foreground">Add an entry for each meeting or block of work, with a note for each.</p>
            <AddEntryButton className="mt-4" onClick={onNew} />
          </div>
        ) : (
          <>
            <ul className="divide-y" aria-label="Entries">
              {list.map((e) =>
                mode.kind === "edit" && mode.id === e.id ? (
                  <EditRow
                    key={e.id}
                    entry={e}
                    focus={mode.focus}
                    onDone={(saved, { next, away } = { away: false }) => {
                      if (saved) onUpsert(saved);
                      closeRow(mode, e.id, next, away);
                    }}
                  />
                ) : mode.kind === "confirm" && mode.id === e.id ? (
                  <ConfirmDeleteRow key={e.id} entry={e} onDelete={() => void del(e.id)} onKeep={() => (setMode({ kind: "view" }), focusList())} />
                ) : (
                  <EntryLine
                    key={e.id}
                    entry={e}
                    selected={isSelected({ kind: "entry", id: e.id })}
                    onOpen={(focus) => {
                      if (busy) return;
                      setSelected({ kind: "entry", id: e.id });
                      if (!e.locked) setMode({ kind: "edit", id: e.id, focus });
                    }}
                    onFullForm={() => {
                      // Close an open delete question, so Enter in the form can't answer it.
                      setMode((m) => (m.kind === "confirm" ? { kind: "view" } : m));
                      onFullForm(e);
                    }}
                    onDelete={() => {
                      setSelected({ kind: "entry", id: e.id });
                      setMode({ kind: "confirm", id: e.id });
                    }}
                  />
                ),
              )}
              {suggestions.length > 0 && (
                <li className="px-3 pb-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-2 pt-2.5 pb-2 text-sm">
                    <span className="flex items-center gap-2">
                      <SparklesIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                      <span className="font-semibold" id="suggestions-label">
                        Suggestions
                      </span>
                    </span>
                    <span className="ml-auto flex items-center gap-0.5">
                      <SmallButton onClick={() => void addAll()}>Add all</SmallButton>
                      <SmallButton title="Dismiss all for today" onClick={() => suggestions.forEach((s) => skip(s.key))}>
                        Dismiss all
                      </SmallButton>
                    </span>
                  </div>
                  <ul className="grid gap-2" aria-labelledby="suggestions-label">
                    {suggestions.map((s) => (
                      <SuggestionLine
                        key={s.key}
                        suggestion={s}
                        selected={isSelected({ kind: "suggestion", key: s.key })}
                        onAdd={() => void addSuggestion(s)}
                        onDismiss={() => skip(s.key)}
                      />
                    ))}
                  </ul>
                </li>
              )}
            </ul>
            <div className="flex items-center gap-4 border-t bg-muted/50 px-5 py-3">
              <AddEntryButton onClick={onNew} disabled={mode.kind === "confirm"} />
              <span className="ml-auto text-sm text-muted-foreground">Total</span>
              <span className="num min-w-16 text-right text-xl font-bold">{formatHm(total)}</span>
              <span className="w-8" />
            </div>
          </>
        )}
      </Card>

      <ShortcutsBar shown={shortcutsShown} onShow={setShortcutsShown} />
    </>
  );
}

/** The one way to add an entry by hand. It opens the New entry form. */
function AddEntryButton({ onClick, disabled, className }: { onClick: () => void; disabled?: boolean; className?: string }) {
  return (
    <Button className={className} onClick={onClick} disabled={disabled}>
      <PlusIcon />
      Add entry
      <Kbd className="hidden border-transparent bg-primary-foreground/90 text-primary md:inline-flex">N</Kbd>
    </Button>
  );
}

function ShortcutsBar({ shown, onShow }: { shown: boolean; onShow: (shown: boolean) => void }) {
  if (!shown) {
    return (
      <div className="mt-2 hidden justify-end md:flex">
        <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Show keyboard shortcuts" title="Keyboard shortcuts (?)" onClick={() => onShow(true)}>
          <KeyboardIcon />
        </Button>
      </div>
    );
  }
  return (
    <div className="mt-3 hidden items-start gap-3 rounded-md border bg-card px-4 py-2.5 text-xs text-muted-foreground md:flex" role="region" aria-label="Keyboard shortcuts">
      <p className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-1.5">
        <span>
          <Kbd>←</Kbd> <Kbd>→</Kbd> days
        </span>
        <span>
          <Kbd>↑</Kbd> <Kbd>↓</Kbd> entries
        </span>
        <span>
          <Kbd>N</Kbd> new entry
        </span>
        <span>
          <Kbd>Tab</Kbd> edit
        </span>
        <span>
          <Kbd>Enter</Kbd> saves, or adds a suggestion
        </span>
        <span>
          <Kbd>S</Kbd> dismisses a suggestion
        </span>
        <span>
          <Kbd>Esc</Kbd> cancels
        </span>
        <span>
          <Kbd>↑</Kbd> <Kbd>↓</Kbd> in Hours, 30m steps
        </span>
        <span>
          <Kbd>?</Kbd> hide
        </span>
      </p>
      <Button variant="ghost" size="icon-sm" className="-my-1 -mr-2 size-7" aria-label="Hide keyboard shortcuts" title="Hide. Press ? to bring it back." onClick={() => onShow(false)}>
        <XIcon />
      </Button>
    </div>
  );
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return <kbd className={cn("num inline-flex h-5 min-w-5 items-center justify-center rounded border border-input bg-card px-1 font-sans text-[11px] leading-none font-semibold text-muted-foreground shadow-xs", className)}>{children}</kbd>;
}

function Names({ projectId, faded }: { projectId: number; faded?: boolean }) {
  const { projectById, clientById } = useData();
  const project = projectById.get(projectId);
  const client = project && clientById.get(project.clientId);
  return (
    <>
      <span className={cn("font-bold", faded && "text-muted-foreground")}>{project?.name ?? "Unknown project"}</span>
      <Badge variant="outline">{client?.name ?? "Unknown client"}</Badge>
    </>
  );
}

const rowFrame = (selected: boolean) => cn("relative scroll-my-16 px-5 py-4", selected && "bg-accent/60 before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-now");

function EntryLine({
  entry,
  selected,
  onOpen,
  onFullForm,
  onDelete,
}: {
  entry: TimeEntry;
  selected: boolean;
  onOpen: (focus: "note" | "hours") => void;
  onFullForm: () => void;
  onDelete: () => void;
}) {
  const { taskById } = useData();
  return (
    <li
      id={`entry-${entry.id}`}
      data-entry-line={entry.id}
      className={cn(rowFrame(selected), "flex items-start gap-4", !entry.locked && "cursor-pointer hover:bg-accent/40")}
      onClick={(ev) => onOpen((ev.target as HTMLElement).closest("[data-hours]") ? "hours" : "note")}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Names projectId={entry.projectId} />
          {entry.locked && <Badge variant="success">Invoiced</Badge>}
        </div>
        <div className="mt-0.5 text-sm text-muted-foreground">{taskById.get(entry.taskId)?.name ?? "Unknown task"}</div>
        {entry.note && <p className="mt-1.5 whitespace-pre-line">{entry.note}</p>}
      </div>
      <div className="num min-w-16 text-right text-xl font-bold" data-hours>
        {formatHm(entry.minutes)}
      </div>
      {entry.locked ? (
        <span className="flex size-8 items-center justify-center text-muted-foreground" title="Invoiced, so it can't be changed">
          <LockIcon className="size-4" />
        </span>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="More for this entry" onClick={(ev) => ev.stopPropagation()}>
              <EllipsisIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent onClick={(ev) => ev.stopPropagation()}>
            <DropdownMenuItem onSelect={onFullForm}>
              <PencilIcon />
              <span>
                <span className="block font-semibold">Edit all fields</span>
                <span className="block text-xs text-muted-foreground">To change the project or day</span>
              </span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onDelete}>
              <Trash2Icon />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  );
}

function SuggestionLine({ suggestion: s, selected, onAdd, onDismiss }: { suggestion: Suggestion; selected: boolean; onAdd: () => void; onDismiss: () => void }) {
  const { taskById, projectById } = useData();
  const what = `${projectById.get(s.projectId)?.name ?? "Unknown project"}, ${taskById.get(s.taskId)?.name ?? "Unknown task"}`;
  return (
    <li id={`suggestion-${s.key}`} className={cn(rowFrame(selected), "flex items-start gap-4 overflow-hidden rounded-[10px] py-3 pr-3 pl-4")} aria-label={`Suggestion, not logged yet: ${what}`}>
      <DashedEdge />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Names projectId={s.projectId} faded />
        </div>
        <div className="mt-0.5 text-sm text-muted-foreground">{taskById.get(s.taskId)?.name ?? "Unknown task"}</div>
        {s.note && <p className="mt-1.5 whitespace-pre-line text-muted-foreground">{s.note}</p>}
      </div>
      <div className="flex flex-col items-end gap-0.5">
        <div className="num text-xl font-bold text-muted-foreground">{formatHm(s.minutes)}</div>
        <span className="flex items-center gap-0.5">
          <SmallButton aria-label={`Add ${what}`} onClick={onAdd}>
            Add
          </SmallButton>
          <SmallButton title="Dismiss for today (S)" aria-label={`Dismiss ${what}`} onClick={onDismiss}>
            Dismiss
          </SmallButton>
        </span>
      </div>
    </li>
  );
}

/**
 * A dashed outline with a steadier rhythm than CSS can draw: 6px dashes, 4px gaps, 1.5px wide,
 * in the darker --dash colour so the edge meets 3:1 on the card in both themes.
 */
function DashedEdge() {
  return (
    <svg className="pointer-events-none absolute top-px left-px size-[calc(100%-2px)] overflow-visible text-dash" aria-hidden="true">
      <rect width="100%" height="100%" rx="9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="6 4" />
    </svg>
  );
}

/** A small filled button for Add and Dismiss: ink text on a light grey fill, 24px tall, the WCAG 2.2 minimum target. */
function SmallButton({ className, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn("inline-flex h-[24px] items-center rounded-[6px] bg-muted px-2 text-[13px] font-semibold whitespace-nowrap text-foreground hover:bg-input", className)}
      {...props}
    />
  );
}

/** The Hours field: up and down nudge by 30 minutes; anything typed is kept exactly. */
function HoursInput({ value, onChange, invalid, autoFocus, id }: { value: string; onChange: (v: string) => void; invalid: boolean; autoFocus?: boolean; id: string }) {
  return (
    <Input
      id={id}
      inputMode="decimal"
      autoFocus={autoFocus}
      onFocus={(e) => e.target.select()}
      className="num h-10 text-right text-lg font-bold md:text-lg"
      placeholder="0h"
      value={value}
      aria-invalid={invalid}
      aria-describedby={`${id}-hint`}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => nudgeHours(e, value, onChange)}
    />
  );
}

function TaskSelect({ id, projectId, value, onChange, entry }: { id: string; projectId: number; value: number; onChange: (id: number) => void; entry?: TimeEntry }) {
  const { tasksFor } = useChoices(entry);
  return (
    <Select value={value ? String(value) : ""} onValueChange={(v) => onChange(Number(v))}>
      <SelectTrigger id={id} className="h-10">
        <SelectValue placeholder="Choose a task" />
      </SelectTrigger>
      <SelectContent>
        {tasksFor(projectId).map((t) => (
          <SelectItem key={t.id} value={String(t.id)}>
            {t.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Enter saves from anywhere in the row, Shift+Enter starts a new line in the description, Esc puts the row back. An open task list keeps its own keys. */
function rowKeys(save: () => void, cancel: () => void) {
  return (e: ReactKeyboardEvent) => {
    if ((e.target as HTMLElement).closest("[role=listbox]")) return;
    if (e.key === "Enter" && e.shiftKey && (e.target as HTMLElement).closest("textarea")) return;
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      e.stopPropagation();
      save();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      cancel();
    }
  };
}

function Field({ label, htmlFor, className, children }: { label: string; htmlFor: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-sm font-semibold text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}

function Hint({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="mt-2 flex flex-wrap items-center justify-end gap-1 text-right text-xs text-muted-foreground">
      {children}
    </p>
  );
}

const editFrame = "relative bg-now-wash/60 px-5 py-4 before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-now";

/** How an open row closed: `away` when you clicked somewhere else, with the entry line you clicked as `next`. */
type Closed = { away: boolean; next?: Next };

function EditRow({ entry, focus, onDone }: { entry: TimeEntry; focus: "note" | "hours"; onDone: (saved: TimeEntry | null, how?: Closed) => void }) {
  const run = useAction();
  const ref = useRef<HTMLLIElement>(null);
  const [taskId, setTaskId] = useState(entry.taskId);
  const [note, setNote] = useState(entry.note ?? "");
  const [hours, setHours] = useState(formatHm(entry.minutes));
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);

  async function save(how?: Closed) {
    if (saving.current) return;
    const minutes = parseDuration(hours);
    if (minutes === null || minutes > MAX_MINUTES) return setError("Enter the time like 1h 30m, 1:30 or 1.5.");
    const body = { taskId, minutes, note: note.trim() || null };
    if (body.taskId === entry.taskId && body.minutes === entry.minutes && body.note === entry.note) return onDone(null, how);
    saving.current = true;
    const saved = await run(() => api.updateEntry(entry.id, body));
    saving.current = false;
    if (saved) {
      rememberPick(saved.projectId, saved.taskId);
      onDone(saved, how);
    }
  }

  // Clicking anywhere else saves and closes the row, the same as Enter.
  useClickAway(ref, (next) => void save({ away: true, next }));

  const id = `edit-${entry.id}`;
  return (
    <li ref={ref} id={`entry-${entry.id}`} className={editFrame} onKeyDownCapture={rowKeys(() => void save(), () => onDone(null))}>
      <div className="flex flex-wrap items-center gap-2">
        <Names projectId={entry.projectId} />
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(10rem,14rem)_1fr_9rem]">
        <Field label="Task" htmlFor={`${id}-task`}>
          <TaskSelect id={`${id}-task`} projectId={entry.projectId} value={taskId} onChange={setTaskId} entry={entry} />
        </Field>
        <Field label="Description" htmlFor={`${id}-note`}>
          <Textarea id={`${id}-note`} rows={1} className="min-h-10 resize-none" autoFocus={focus === "note"} placeholder="What was this time for?" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <Field label="Hours" htmlFor={`${id}-hours`}>
          <HoursInput id={`${id}-hours`} value={hours} onChange={setHours} invalid={!!error} autoFocus={focus === "hours"} />
        </Field>
      </div>
      {error && (
        <Hint id={`${id}-hours-hint`}>
          <span className="text-destructive">{error}</span>
        </Hint>
      )}
    </li>
  );
}

function ConfirmDeleteRow({ entry, onDelete, onKeep }: { entry: TimeEntry; onDelete: () => void; onKeep: () => void }) {
  const { projectById } = useData();
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <li
      id={`entry-${entry.id}`}
      role="alert"
      className="relative flex flex-wrap items-center gap-x-3 gap-y-2 bg-destructive/8 px-5 py-4 before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-destructive"
    >
      <span className="font-bold">
        Delete {projectById.get(entry.projectId)?.name ?? "this entry"}, <span className="num">{formatHm(entry.minutes) || "0h"}</span>?
      </span>
      {entry.note && <span className="min-w-0 truncate text-sm text-muted-foreground">{entry.note}</span>}
      <span className="ml-auto flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onKeep}>
          Keep it
          <Kbd>Esc</Kbd>
        </Button>
        <Button ref={ref} variant="destructive" size="sm" onClick={onDelete}>
          <Trash2Icon />
          Delete
          <Kbd className="border-transparent bg-destructive-foreground/90 text-destructive">Enter</Kbd>
        </Button>
      </span>
    </li>
  );
}
