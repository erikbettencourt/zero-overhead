import type { InvoiceDetail } from "../shared/types";

/** 2026-12-01 -> 12/01/2026, the way Harvest prints dates. */
export function usDate(iso: string | null) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${m}/${d}/${y}`;
}

export function daysBetween(a: string, b: string) {
  const t = (iso: string) => Date.UTC(...(iso.split("-").map(Number) as [number, number, number]));
  return Math.round((t(b) - t(a)) / 86_400_000);
}

/** "12/15/2026 (Net 14)", or just the date. */
export function dueLine(invoice: Pick<InvoiceDetail, "issuedOn" | "dueOn">) {
  const net = invoice.issuedOn && invoice.dueOn ? daysBetween(invoice.issuedOn, invoice.dueOn) : null;
  return `${usDate(invoice.dueOn)}${net != null && net > 0 ? ` (Net ${net})` : ""}`;
}

/** The suggested file name: "Invoice 1042 Acme Co.pdf", without characters file systems refuse. */
export function invoiceFileName(invoice: Pick<InvoiceDetail, "number"> & { client: { name: string } }) {
  return `Invoice ${invoice.number} ${invoice.client.name}`.replace(/[\\/:*?"<>|]+/g, "-").trim() + ".pdf";
}

/** The hours behind an invoice, oldest first. */
export function sortedEntries(invoice: Pick<InvoiceDetail, "entries">) {
  return [...invoice.entries].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
}

/** Lines of a multi-line block, blanks dropped. */
export function blockLines(lines: (string | null | undefined)[]) {
  return lines.filter(Boolean).flatMap((l) => l!.split("\n"));
}
