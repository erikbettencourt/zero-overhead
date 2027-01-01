import { describe, expect, it } from "vitest";
import type { TaxQuarter } from "../shared/types";
import { amountDue, paymentFor, quarterAmounts, shortLabel } from "./taxQuarters";

const quarter = (n: 1 | 2 | 3 | 4, fed: [number, number], st: [number, number], status: TaxQuarter["status"]): TaxQuarter => ({
  quarter: n,
  dueOn: "2026-01-15",
  federal: { estimateCents: fed[0], paidCents: fed[1] },
  state: { estimateCents: st[0], paidCents: st[1] },
  status,
});

describe("quarterAmounts", () => {
  it("shows what to pay on the next payment, with the share beside it when they differ", () => {
    const q4 = quarter(4, [1000_00, 0], [200_00, 0], "due");
    const next = { quarter: 4 as const, dueOn: "2027-01-15", federalCents: 800_00, stateCents: 200_00, catchUpCents: 0 };
    expect(quarterAmounts({ next }, q4)).toEqual({ federalCents: 800_00, stateCents: 200_00, federalShareCents: 1000_00, stateShareCents: null });
  });

  it("shows the even share on every other quarter", () => {
    const q1 = quarter(1, [1000_00, 900_00], [200_00, 200_00], "past due");
    const next = { quarter: 4 as const, dueOn: "2027-01-15", federalCents: 800_00, stateCents: 200_00, catchUpCents: 0 };
    expect(quarterAmounts({ next }, q1)).toEqual({ federalCents: 1000_00, stateCents: 200_00, federalShareCents: null, stateShareCents: null });
    expect(quarterAmounts({ next: null }, q1).federalCents).toBe(1000_00);
  });
});

describe("shortLabel", () => {
  const ma = { code: "MA", chosen: true };
  it("names the one that was short", () => {
    expect(shortLabel(quarter(2, [1000_00, 1500_00], [200_00, 150_00], "past due"), ma)).toBe("MA short");
    expect(shortLabel(quarter(1, [1000_00, 900_00], [200_00, 200_00], "past due"), ma)).toBe("Federal short");
    expect(shortLabel(quarter(2, [1000_00, 1500_00], [200_00, 150_00], "past due"), { code: "custom", chosen: true })).toBe("State short");
  });

  it("says Short when both were", () => {
    expect(shortLabel(quarter(1, [1000_00, 900_00], [200_00, 150_00], "past due"), ma)).toBe("Short");
  });
});

describe("paymentFor", () => {
  const next = { quarter: 1, dueOn: "2027-04-15", federalCents: 0, stateCents: 0, catchUpCents: 0 };
  it("counts a January payment made from the new year's page as last year's fourth quarter", () => {
    expect(paymentFor(2027, "2027-01-15", next)).toEqual({ taxYear: 2026, quarter: 4 });
    expect(paymentFor(2027, "2027-01-02", next)).toEqual({ taxYear: 2026, quarter: 4 });
  });

  it("keeps it on last year's page too", () => {
    expect(paymentFor(2026, "2027-01-15", { ...next, quarter: 4 })).toEqual({ taxYear: 2026, quarter: 4 });
    expect(paymentFor(2026, "2027-01-20", null)).toEqual({ taxYear: 2026, quarter: 4 });
  });

  it("does the same for one made early, in December", () => {
    expect(paymentFor(2027, "2026-12-30", next)).toEqual({ taxYear: 2026, quarter: 4 });
  });

  it("leaves last year's other quarters to last year's page", () => {
    expect(paymentFor(2027, "2026-09-12", next)).toEqual({ taxYear: 2027, quarter: 1 });
  });

  it("puts the rest of the year's payments toward the page's next one", () => {
    expect(paymentFor(2027, "2027-04-10", next)).toEqual({ taxYear: 2027, quarter: 1 });
    expect(paymentFor(2026, "2026-09-12", { ...next, quarter: 3 })).toEqual({ taxYear: 2026, quarter: 3 });
  });
});

describe("amountDue", () => {
  const quarters = [
    quarter(1, [1000_00, 1000_00], [200_00, 200_00], "paid"),
    quarter(2, [1000_00, 400_00], [200_00, 200_00], "past due"),
    quarter(3, [1000_00, 1000_00], [200_00, 200_00], "paid"),
    quarter(4, [1000_00, 0], [200_00, 250_00], "past due"),
  ];
  it("is the next payment's amount while there is one", () => {
    const next = { quarter: 4, dueOn: "2027-01-15", federalCents: 1600_00, stateCents: 150_00, catchUpCents: 600_00 };
    expect([amountDue({ next, quarters }, 4, "federal"), amountDue({ next, quarters }, 4, "state"), amountDue({ next, quarters }, 2, "federal")]).toEqual([1600_00, 150_00, 0]);
  });
  it("is what's still short once every due date has passed, never below zero", () => {
    expect([amountDue({ next: null, quarters }, 4, "federal"), amountDue({ next: null, quarters }, 4, "state"), amountDue({ next: null, quarters }, 1, "federal")]).toEqual([1600_00, 0, 0]);
  });
});
