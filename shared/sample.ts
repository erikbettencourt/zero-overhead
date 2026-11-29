import { addDays, startOfWeek } from "./time";

/**
 * Sample data: fictional clients and a typical week of their work. The Worker loads it into the
 * database (POST /api/data/sample), and the static preview build serves it from the browser.
 */

export const DEFAULT_TASKS = ["Project management", "UI design", "Frontend development"];

export const SAMPLE_PAYMENT = "Pay by ACH or check.\nThis is sample data.";

// Fictional clients, so sample data is never mistaken for real work.
export const SAMPLE = {
  business: { name: "Sample Studio", email: "billing@sample.example", phone: "555-010-0199", address: "123 Example St\nAnytown, MA", next: "S-1001" },
  clients: [
    {
      name: "Northwind Labs",
      email: "ap@northwind.example",
      address: "500 Harbor Rd\nBoston, MA",
      rate: 15000,
      terms: 15,
      period: "monthly",
      project: "Platform redesign",
      tasks: ["Project management", "UI design", "Frontend development"],
    },
    {
      name: "Brightline Events",
      email: "finance@brightline.example",
      address: "42 Market St\nProvidence, RI",
      rate: 12500,
      terms: 15,
      period: "biweekly",
      project: "Onboarding flow",
      tasks: ["Project management", "UI design"],
    },
  ],
  // A typical week: [weekday 0-4, client index, task, minutes, note]
  week: [
    [0, 0, "Project management", 30, "Weekly planning"],
    [0, 0, "Project management", 45, "Kickoff with product and eng leads"],
    [0, 0, "UI design", 180, "Dashboard layouts"],
    [1, 0, "Frontend development", 240, "Build table views"],
    [1, 0, "Project management", 30, "Design review with Dana"],
    [1, 1, "UI design", 120, "Signup screens"],
    [2, 0, "Frontend development", 300, "Filters and search"],
    [2, 1, "Project management", 45, "Client call"],
    [2, 1, "Project management", 30, "Follow up on onboarding copy"],
    [3, 0, "UI design", 150, "Review revisions"],
    [3, 1, "UI design", 180, "Empty states and errors"],
    [4, 0, "Frontend development", 210, "QA fixes"],
  ] as const,
};

export interface SampleEntry {
  /** Index into SAMPLE.clients, whose one project the entry is for. */
  clientIdx: number;
  task: string;
  date: string;
  minutes: number;
  note: string;
}

/** Six weeks of sample time up to and including `through`, so last month and this month both have time. */
export function sampleTimeEntries(through: string): SampleEntry[] {
  const thisWeek = startOfWeek(through);
  const entries: SampleEntry[] = [];
  for (let w = 5; w >= 0; w--) {
    const monday = addDays(thisWeek, -7 * w);
    for (const [day, clientIdx, task, minutes, note] of SAMPLE.week) {
      const date = addDays(monday, day);
      if (date > through) continue;
      // Vary the hours a little week to week so reports don't look copy-pasted.
      const wobble = ((w * 7 + day * 3) % 5) * 15 - 30;
      entries.push({ clientIdx, task, date, minutes: Math.max(15, minutes + wobble), note });
    }
  }
  return entries;
}
