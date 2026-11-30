// The invoice as a real PDF, drawn in the browser: no print dialog, no browser header or footer,
// and the same layout as the invoice on screen. Loaded only when someone downloads one.
import { Document, Image, Page, StyleSheet, Text, View, pdf } from "@react-pdf/renderer";
import type { InvoiceDetail } from "../shared/types";
import { formatHours, formatMoney } from "../shared/time";
import { blockLines, dueLine, invoiceFileName, sortedEntries, usDate } from "./invoiceFormat";

const IN = 72; // points per inch
const RULE = "#d9d9d9";
const MUTED = "#6b7280";
const STRIPE = "#f6f6f6";
/** The logo fits in this box, keeping its shape: the same size as on screen. */
const LOGO_BOX = { w: 2.25 * IN, h: 27 };

const s = StyleSheet.create({
  page: { paddingTop: 0.55 * IN, paddingHorizontal: 0.6 * IN, paddingBottom: 0.8 * IN, fontFamily: "Helvetica", fontSize: 9.4, color: "#111" },
  // No line height on the page: set there, it hides the page numbers.
  body: {},
  bold: { fontFamily: "Helvetica-Bold" },
  muted: { color: MUTED },
  row: { flexDirection: "row" },
  header: { flexDirection: "row", justifyContent: "space-between" },
  side: { width: 3.1 * IN },
  title: { fontFamily: "Helvetica-Bold", fontSize: 15, letterSpacing: 0.4, marginLeft: 78 + 12 + 1 },
  name: { fontFamily: "Helvetica-Bold", fontSize: 19.5, lineHeight: 1 },
  labeled: { flexDirection: "row" },
  label: { width: 78, paddingRight: 12, textAlign: "right", color: MUTED },
  labelLeft: { width: 78, paddingRight: 12, color: MUTED },
  value: { flex: 1, borderLeftWidth: 0.75, borderLeftColor: RULE, paddingLeft: 12 },
  th: { fontFamily: "Helvetica-Bold", fontSize: 8.6, paddingVertical: 6 },
  tr: { flexDirection: "row", borderBottomWidth: 0.75, borderBottomColor: RULE },
  cell: { paddingVertical: 9, paddingHorizontal: 9, borderLeftWidth: 0.75, borderLeftColor: RULE },
  first: { paddingVertical: 9, paddingRight: 9 },
  right: { textAlign: "right" },
  total: { flexDirection: "row", justifyContent: "flex-end", marginTop: 12 },
  totalText: { fontFamily: "Helvetica-Bold", fontSize: 12 },
  footer: { position: "absolute", bottom: 0.35 * IN, left: 0, right: 0, textAlign: "center", fontSize: 7.5, color: MUTED },
});

type Logo = { src: string; width: number; height: number } | null;

function Labeled({
  label,
  left,
  children,
  style,
}: {
  label: string;
  left?: boolean;
  children: React.ReactNode;
  style?: React.ComponentProps<typeof View>["style"];
}) {
  return (
    <View style={[s.labeled, ...(Array.isArray(style) ? style : style ? [style] : [])]}>
      <Text style={left ? s.labelLeft : s.label}>{label}</Text>
      <View style={s.value}>{children}</View>
    </View>
  );
}

function Lines({ lines }: { lines: (string | null | undefined)[] }) {
  return (
    <>
      {blockLines(lines).map((l, i) => (
        <Text key={i}>{l}</Text>
      ))}
    </>
  );
}

const Footer = () => <Text style={s.footer} fixed render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />;

export function InvoicePdf({ invoice, logo }: { invoice: InvoiceDetail; logo: Logo }) {
  const b = invoice.business;
  const notes = [b.paymentInstructions, invoice.notes].filter(Boolean);
  const entries = sortedEntries(invoice);
  const totalMinutes = entries.reduce((sum, e) => sum + e.minutes, 0);
  const col = { type: 1.05 * IN, qty: 0.85 * IN, price: 0.95 * IN, amount: 0.95 * IN };
  const hcol = { date: 0.95 * IN, project: 2.1 * IN, hours: 0.75 * IN };

  return (
    <Document title={`Invoice ${invoice.number} ${invoice.client.name}`} author={b.name} creator="Zero Overhead" producer="Zero Overhead">
      <Page size="LETTER" style={s.page}>
        <Footer />
        <View style={s.body}>
          <View style={s.header}>
            <View style={{ paddingTop: 3 }}>
              {logo ? <Image src={logo.src} style={{ width: logo.width, height: logo.height }} /> : <Text style={s.name}>{b.name}</Text>}
            </View>
            <View style={s.side}>
              <Text style={s.title}>INVOICE</Text>
              <Labeled label="From" style={{ marginTop: 9 }}>
                <Text style={s.bold}>{b.name}</Text>
                <View style={{ marginTop: 1.5 }}>
                  <Lines lines={[b.address, b.email, b.phone]} />
                </View>
              </Labeled>
            </View>
          </View>

          <View style={[s.header, { marginTop: 30 }]}>
            <Labeled label="Invoice For" left style={{ flex: 1, marginRight: 24 }}>
              <Text style={s.bold}>{invoice.client.name}</Text>
              <View style={{ marginTop: 1.5 }}>
                <Lines lines={[invoice.client.address]} />
              </View>
            </Labeled>
            <View style={s.side}>
              <Labeled label="Invoice ID">
                <Text style={s.bold}>{invoice.number}</Text>
              </Labeled>
              <Labeled label="Issue Date" style={{ marginTop: 4.5 }}>
                <Text>{usDate(invoice.issuedOn)}</Text>
              </Labeled>
              <Labeled label="Due Date" style={{ marginTop: 4.5 }}>
                <Text>{dueLine(invoice)}</Text>
              </Labeled>
            </View>
          </View>

          <Labeled label="Subject" left style={{ marginTop: 24 }}>
            <Text>Invoice from {b.name}</Text>
          </Labeled>

          <View style={{ marginTop: 30 }}>
            <View style={s.tr}>
              <Text style={[s.th, { width: col.type, paddingRight: 9 }]}>Item Type</Text>
              <Text style={[s.th, s.cell, { flex: 1, paddingVertical: 6 }]}>Description</Text>
              <Text style={[s.th, s.cell, s.right, { width: col.qty, paddingVertical: 6 }]}>Quantity</Text>
              <Text style={[s.th, s.cell, s.right, { width: col.price, paddingVertical: 6 }]}>Unit Price</Text>
              <Text style={[s.th, s.cell, s.right, { width: col.amount, paddingRight: 0, paddingVertical: 6 }]}>Amount</Text>
            </View>
            {invoice.lines.map((l, i) => (
              <View key={i} style={[s.tr, i % 2 === 1 ? { backgroundColor: STRIPE } : {}]} wrap={false}>
                <Text style={[s.first, { width: col.type }]}>Service</Text>
                <Text style={[s.cell, { flex: 1 }]}>{l.description}</Text>
                <Text style={[s.cell, s.right, { width: col.qty }]}>{formatHours(l.minutes)}</Text>
                <Text style={[s.cell, s.right, { width: col.price }]}>{formatMoney(l.rateCents)}</Text>
                <Text style={[s.cell, s.right, s.bold, { width: col.amount, paddingRight: 0 }]}>{formatMoney(l.amountCents)}</Text>
              </View>
            ))}
            <View style={s.total} wrap={false}>
              <Text style={[s.totalText, { marginRight: 30 }]}>Amount Due</Text>
              <Text style={s.totalText}>{formatMoney(invoice.totalCents)}</Text>
            </View>
          </View>

          {notes.length > 0 && (
            <View style={{ marginTop: 36, borderTopWidth: 0.75, borderTopColor: RULE, paddingTop: 9 }} wrap={false}>
              <Text style={[s.bold, { fontSize: 8.6 }]}>Notes</Text>
              {notes.map((n, i) => (
                <View key={i} style={{ marginTop: 9 }}>
                  <Lines lines={[n]} />
                </View>
              ))}
            </View>
          )}
        </View>
      </Page>

      {entries.length > 0 && (
        <Page size="LETTER" style={s.page}>
          <Footer />
          <View style={s.body}>
            <View style={[s.header, { alignItems: "flex-end" }]}>
              <View>
                <Text style={[s.title, { marginLeft: 0 }]}>HOURS REPORT</Text>
                <Text style={{ marginTop: 3 }}>
                  {invoice.client.name}, {usDate(invoice.periodStart)} to {usDate(invoice.periodEnd)}
                </Text>
              </View>
              <Text>
                Invoice ID <Text style={s.bold}>{invoice.number}</Text>
              </Text>
            </View>

            <View style={{ marginTop: 24 }}>
              <View style={s.tr}>
                <Text style={[s.th, { width: hcol.date, paddingRight: 9 }]}>Date</Text>
                <Text style={[s.th, s.cell, { width: hcol.project, paddingVertical: 6 }]}>Project and Task</Text>
                <Text style={[s.th, s.cell, { flex: 1, paddingVertical: 6 }]}>Notes</Text>
                <Text style={[s.th, s.cell, s.right, { width: hcol.hours, paddingRight: 0, paddingVertical: 6 }]}>Hours</Text>
              </View>
              {entries.map((e, i) => (
                <View key={e.id} style={[s.tr, i % 2 === 1 ? { backgroundColor: STRIPE } : {}]} wrap={false}>
                  <Text style={[s.first, { width: hcol.date, paddingVertical: 7.5 }]}>{usDate(e.date)}</Text>
                  <Text style={[s.cell, { width: hcol.project, paddingVertical: 7.5 }]}>{e.description}</Text>
                  <Text style={[s.cell, { flex: 1, paddingVertical: 7.5 }]}>{e.note ?? ""}</Text>
                  <Text style={[s.cell, s.right, { width: hcol.hours, paddingRight: 0, paddingVertical: 7.5 }]}>{formatHours(e.minutes)}</Text>
                </View>
              ))}
              <View style={s.total} wrap={false}>
                <Text style={[s.totalText, { marginRight: 30 }]}>Total Hours</Text>
                <Text style={s.totalText}>{formatHours(totalMinutes)}</Text>
              </View>
            </View>
          </View>
        </Page>
      )}
    </Document>
  );
}

/**
 * The PDF library draws PNG and JPEG only, so the logo (which may be SVG or WebP) is redrawn as a
 * PNG at three times its printed size, and sized to fit the logo box.
 */
async function logoForPdf(src: string | null): Promise<Logo> {
  if (!src) return null;
  const img = new window.Image();
  img.src = src;
  try {
    await img.decode();
  } catch {
    return null;
  }
  let [w0, h0] = [img.naturalWidth, img.naturalHeight];
  // An SVG with only a viewBox can report no size: read its shape from the viewBox.
  if (!w0 || !h0) {
    const svg = src.startsWith("data:image/svg+xml;base64,") ? decodeURIComponent(escape(atob(src.split(",")[1]))) : "";
    const box = /viewBox=["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(svg);
    [w0, h0] = box ? [Number(box[1]), Number(box[2])] : [300, 150];
  }
  const scale = Math.min(LOGO_BOX.w / w0, LOGO_BOX.h / h0);
  const width = w0 * scale;
  const height = h0 * scale;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * 3);
  canvas.height = Math.round(height * 3);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { src: canvas.toDataURL("image/png"), width, height };
}

/** Makes the PDF and hands it to the browser as a download. */
export async function downloadInvoicePdf(invoice: InvoiceDetail) {
  const logo = await logoForPdf(invoice.business.logo);
  const blob = await pdf(<InvoicePdf invoice={invoice} logo={logo} />).toBlob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = invoiceFileName(invoice);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
