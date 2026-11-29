/**
 * Preview builds only (VITE_SAMPLE_PREVIEW=1): a static host has no Worker behind /api, so this
 * answers the Time screens' calls in the browser from the repo's sample data, loaded through
 * yesterday so today has suggestions. Everything lives in memory; a reload starts over.
 * Normal builds never include this file.
 */
import type { Bootstrap, Client, ClientSummary, Project, ProjectTask, Task, TimeEntry, Timer } from "../../shared/types";
import { DEFAULT_TASKS, SAMPLE, SAMPLE_PAYMENT, sampleTimeEntries } from "../../shared/sample";
import { addDays, isIsoDate, lineAmountCents, resolveRateCents, toIsoDate } from "../../shared/time";
import { APP_VERSION, CHANGELOG_URL } from "../../shared/version";

const BANNER = "Preview with sample data. Nothing is saved.";

class Refusal extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function seed() {
  const tasks: Task[] = DEFAULT_TASKS.map((name, i) => ({ id: i + 1, name, billable: true, archived: false }));
  const taskId = (name: string) => tasks.find((t) => t.name === name)!.id;
  const clients: Client[] = [];
  const projects: Project[] = [];
  const projectTasks: ProjectTask[] = [];
  SAMPLE.clients.forEach((c, i) => {
    clients.push({
      id: i + 1,
      name: c.name,
      email: c.email,
      address: c.address,
      defaultRateCents: c.rate,
      paymentTermsDays: c.terms,
      billingPeriod: c.period as Client["billingPeriod"],
      archived: false,
    });
    projects.push({ id: i + 1, clientId: i + 1, name: c.project, rateCents: null, archived: false });
    for (const t of c.tasks) projectTasks.push({ projectId: i + 1, taskId: taskId(t), rateCents: null });
  });
  const yesterday = addDays(toIsoDate(new Date()), -1);
  const entries: TimeEntry[] = sampleTimeEntries(yesterday).map((e, i) => ({
    id: i + 1,
    projectId: e.clientIdx + 1,
    taskId: taskId(e.task),
    date: e.date,
    minutes: e.minutes,
    note: e.note,
    locked: false,
  }));
  return { tasks, clients, projects, projectTasks, entries, timer: null as Timer | null, nextId: entries.length + 1 };
}

const db = seed();

const b = SAMPLE.business;
const bootstrap = (): Bootstrap => ({
  email: "you@sample.example",
  clients: db.clients,
  projects: db.projects,
  tasks: db.tasks,
  projectTasks: db.projectTasks,
  timer: db.timer,
  business: { name: b.name, email: b.email, phone: b.phone, address: b.address, logo: "", paymentInstructions: SAMPLE_PAYMENT, nextInvoiceNumber: b.next },
  categories: [],
  version: { current: APP_VERSION, latest: APP_VERSION, checkedAt: null, updateAvailable: false, changelogUrl: CHANGELOG_URL },
});

function requireProjectTask(projectId: unknown, taskId: unknown) {
  if (!db.projectTasks.some((l) => l.projectId === projectId && l.taskId === taskId)) throw new Refusal(400, "That task isn't assigned to that project.");
}

function readMinutes(v: unknown): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 24 * 60) throw new Refusal(400, "minutes must be a whole number from 0 to 1440.");
  return v;
}

const readNote = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

function range(url: URL) {
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (!isIsoDate(from) || !isIsoDate(to) || from > to) throw new Refusal(400, "from and to must be dates, from <= to.");
  return { from, to };
}

function summary(from: string, to: string) {
  const byClient = new Map<number, ClientSummary>();
  for (const e of db.entries) {
    if (e.date < from || e.date > to) continue;
    const project = db.projects.find((p) => p.id === e.projectId)!;
    const client = db.clients.find((c) => c.id === project.clientId)!;
    let s = byClient.get(client.id);
    if (!s) {
      s = { clientId: client.id, clientName: client.name, archived: client.archived, minutes: 0, billableMinutes: 0, earnedCents: 0, invoicedCents: 0, uninvoicedMinutes: 0, uninvoicedCents: 0, missingRateMinutes: 0 };
      byClient.set(client.id, s);
    }
    s.minutes += e.minutes;
    if (!db.tasks.find((t) => t.id === e.taskId)?.billable) continue;
    const rate = resolveRateCents(project.rateCents, client.defaultRateCents);
    const amount = rate == null ? 0 : lineAmountCents(e.minutes, rate);
    s.billableMinutes += e.minutes;
    s.earnedCents += amount;
    s.uninvoicedMinutes += e.minutes;
    s.uninvoicedCents += amount;
    if (rate == null) s.missingRateMinutes += e.minutes;
  }
  return { from, to, clients: [...byClient.values()].sort((x, y) => y.earnedCents - x.earnedCents || x.clientName.localeCompare(y.clientName)) };
}

function entryById(id: number) {
  const e = db.entries.find((x) => x.id === id);
  if (!e) throw new Refusal(404, "Entry not found.");
  return e;
}

/** What a GET the Time screens don't use answers with, so other screens show empty rather than an error. */
function emptyFor(path: string): unknown {
  if (/^\/api\/(invoices|rules|transactions)$/.test(path) || /^\/api\/data\/backups$/.test(path)) return path === "/api/data/backups" ? { configured: false, last: null, recent: [] } : [];
  if (path === "/api/version") return bootstrap().version;
  if (path === "/api/me") return { email: bootstrap().email };
  return {};
}

function handle(method: string, url: URL, body: Record<string, unknown>): [number, unknown] {
  const path = url.pathname;
  let m: RegExpExecArray | null;
  if (method === "GET" && path === "/api/bootstrap") return [200, bootstrap()];
  if (method === "GET" && path === "/api/entries") {
    const { from, to } = range(url);
    return [200, db.entries.filter((e) => e.date >= from && e.date <= to).sort((x, y) => x.date.localeCompare(y.date) || x.id - y.id)];
  }
  if (method === "GET" && path === "/api/summary") {
    const { from, to } = range(url);
    return [200, summary(from, to)];
  }
  if (method === "POST" && path === "/api/entries") {
    if (!isIsoDate(body.date)) throw new Refusal(400, "date must be YYYY-MM-DD.");
    requireProjectTask(body.projectId, body.taskId);
    const entry: TimeEntry = {
      id: db.nextId++,
      projectId: body.projectId as number,
      taskId: body.taskId as number,
      date: body.date,
      minutes: readMinutes(body.minutes),
      note: readNote(body.note),
      locked: false,
    };
    db.entries.push(entry);
    return [201, entry];
  }
  if ((m = /^\/api\/entries\/(\d+)$/.exec(path))) {
    const entry = entryById(Number(m[1]));
    if (method === "DELETE") {
      db.entries = db.entries.filter((e) => e !== entry);
      return [204, null];
    }
    if (method === "PATCH") {
      if ("date" in body && !isIsoDate(body.date)) throw new Refusal(400, "date must be YYYY-MM-DD.");
      const projectId = (body.projectId as number | undefined) ?? entry.projectId;
      const taskId = (body.taskId as number | undefined) ?? entry.taskId;
      if ("projectId" in body || "taskId" in body) requireProjectTask(projectId, taskId);
      Object.assign(entry, {
        projectId,
        taskId,
        date: (body.date as string | undefined) ?? entry.date,
        minutes: "minutes" in body ? readMinutes(body.minutes) : entry.minutes,
        note: "note" in body ? readNote(body.note) : entry.note,
      });
      return [200, entry];
    }
  }
  if (method === "POST" && path === "/api/timer/start") {
    if (db.timer) throw new Refusal(409, "A timer is already running.");
    if (!isIsoDate(body.date)) throw new Refusal(400, "date must be YYYY-MM-DD.");
    requireProjectTask(body.projectId, body.taskId);
    db.timer = { projectId: body.projectId as number, taskId: body.taskId as number, note: readNote(body.note), date: body.date, startedAt: new Date().toISOString() };
    return [201, db.timer];
  }
  if (method === "POST" && path === "/api/timer/stop") {
    const t = db.timer;
    if (!t) throw new Refusal(409, "No timer is running.");
    db.timer = null;
    const minutes = Math.min(24 * 60, Math.max(1, Math.ceil((Date.now() - Date.parse(t.startedAt)) / 60000)));
    const entry: TimeEntry = { id: db.nextId++, projectId: t.projectId, taskId: t.taskId, date: t.date, minutes, note: t.note, locked: false };
    db.entries.push(entry);
    return [201, entry];
  }
  if (method === "POST" && path === "/api/timer/discard") {
    db.timer = null;
    return [204, null];
  }
  if (method === "GET") return [200, emptyFor(path)];
  throw new Refusal(400, "This preview only has the Time screens. Nothing is saved.");
}

function showBanner() {
  const el = document.createElement("div");
  el.textContent = BANNER;
  el.setAttribute("role", "status");
  el.style.cssText =
    "position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:50;padding:4px 12px;border-radius:999px;font-size:12px;line-height:1.5;background:color-mix(in oklab, CanvasText 80%, transparent);color:Canvas;pointer-events:none;white-space:nowrap;max-width:calc(100vw - 32px);overflow:hidden;text-overflow:ellipsis";
  document.body.appendChild(el);
}

export function installSampleApi() {
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith("/api/")) return realFetch(input, init);
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    let body: Record<string, unknown> = {};
    try {
      body = typeof init?.body === "string" && init.body ? JSON.parse(init.body) : {};
    } catch {
      body = {};
    }
    let status: number;
    let data: unknown;
    try {
      [status, data] = handle(method, url, body);
      // A copy, so the app can't change the stand-in's records by holding on to a response.
      data = data == null ? null : structuredClone(data);
    } catch (e) {
      status = e instanceof Refusal ? e.status : 500;
      data = { error: e instanceof Error ? e.message : "Something went wrong." };
    }
    if (status === 204) return new Response(null, { status });
    return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
  };
  if (document.body) showBanner();
  else document.addEventListener("DOMContentLoaded", showBanner, { once: true });
}
