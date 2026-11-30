import { describe, expect, it } from "vitest";
import { dueLine, invoiceFileName, usDate } from "./invoiceFormat";

describe("invoice formatting", () => {
  it("prints US dates and the net terms", () => {
    expect(usDate("2026-12-01")).toBe("12/01/2026");
    expect(dueLine({ issuedOn: "2026-12-01", dueOn: "2026-12-15" })).toBe("12/15/2026 (Net 14)");
    expect(dueLine({ issuedOn: null, dueOn: "2026-12-15" })).toBe("12/15/2026");
  });

  it("names the PDF after the invoice, safe for any file system", () => {
    expect(invoiceFileName({ number: "1042", client: { name: "Acme Co" } })).toBe("Invoice 1042 Acme Co.pdf");
    expect(invoiceFileName({ number: "EB/7", client: { name: 'Globex: "West"' } })).toBe("Invoice EB-7 Globex- -West-.pdf");
  });
});
