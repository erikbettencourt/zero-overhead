import type { TaxQuarter, TaxSummary } from "../shared/types";
import { taxQuarter } from "./quickbooks";

/** Within a dollar counts as covered, the same as the server. */
const short = (part: { estimateCents: number; paidCents: number }) => part.paidCents < part.estimateCents - 100;

/**
 * What a quarter's row shows. The next payment shows what to pay, which brings the year up to date:
 * a shortfall earlier is added to it, and an overpayment comes off. Every other quarter shows its
 * even share of the year.
 */
export function quarterAmounts(s: Pick<TaxSummary, "next">, q: TaxQuarter) {
  const isNext = s.next?.quarter === q.quarter;
  return {
    federalCents: isNext ? s.next!.federalCents : q.federal.estimateCents,
    stateCents: isNext ? s.next!.stateCents : q.state.estimateCents,
    /** The quarter's even share, shown under the amount when it differs. */
    federalShareCents: isNext && s.next!.federalCents !== q.federal.estimateCents ? q.federal.estimateCents : null,
    stateShareCents: isNext && s.next!.stateCents !== q.state.estimateCents ? q.state.estimateCents : null,
  };
}

/** "Short", or which one was short when only one was: "Federal short", "MA short". */
export function shortLabel(q: TaxQuarter, state: Pick<TaxSummary["state"], "code" | "chosen">) {
  const federal = short(q.federal);
  const st = short(q.state);
  if (federal && !st) return "Federal short";
  if (st && !federal) return state.chosen && /^[A-Z]{2}$/.test(state.code) ? `${state.code} short` : "State short";
  return "Short";
}

/**
 * Which year and quarter a payment made on `paidOn` starts out as, on `year`'s Taxes page. One made
 * for last year's fourth quarter, from mid-October to mid-February like `taxQuarter`, counts there even when it's recorded from the new year's page. Anything else goes to the page's own
 * year, toward its next payment.
 */
export function paymentFor(year: number, paidOn: string, next: TaxSummary["next"]): { taxYear: number; quarter: number } {
  const byDate = taxQuarter(paidOn);
  return byDate.taxYear === year - 1 && byDate.quarter === 4 ? byDate : { taxYear: year, quarter: next?.quarter ?? 4 };
}

/** What's left to pay for a quarter: the next payment's amount, or for a year whose dates have all passed, whatever is still short. */
export function amountDue(s: Pick<TaxSummary, "next" | "quarters">, quarter: number, j: "federal" | "state"): number {
  if (s.next) return s.next.quarter === quarter ? (j === "federal" ? s.next.federalCents : s.next.stateCents) : 0;
  if (quarter !== 4) return 0;
  const left = s.quarters.reduce((n, q) => n + q[j].estimateCents - q[j].paidCents, 0);
  // Within a dollar counts as covered, the same as the server.
  return left > 100 ? left : 0;
}
