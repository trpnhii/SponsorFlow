import { createHash } from "node:crypto";
import { z } from "zod";

const text = (max) => z.string().trim().min(1).max(max).nullable();
export const invoiceFields = z.object({
  vendor: text(180),
  taxId: z.string().regex(/^\d{10}(?:-\d{3})?$/).nullable(),
  buyer: text(180),
  invoiceNumber: text(48),
  date: z.iso.date().nullable(),
  totalVnd: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable(),
}).refine((values) => Object.values(values).some((value) => value !== null), "Cần ít nhất một trường để tạo graph.");

export const hash = (value) => createHash("sha256").update(value).digest("hex");

export function normalize(text) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d");
}

export function assembleDocument(draft, values) {
  const facts = invoiceFields.parse(values);
  const id = `invoice:${draft.sha256}`;
  const source = {
    filename: draft.filename,
    sha256: draft.sha256,
    engine: draft.engine || "Tesseract vie+eng",
    confirmedAt: draft.confirmedAt || new Date().toISOString(),
  };
  const provenance = Object.fromEntries(Object.entries(facts).filter(([, value]) => value !== null)
    .map(([field, value]) => [field, {
      method: draft.fields?.[field]?.value === value ? (draft.engine === "demo_seed" ? "demo_seed" : "ocr_confirmed") : "admin_edited",
      evidence: draft.fields?.[field]?.evidence || draft.filename,
    }]));
  const nodes = [{ id, type: "Document", label: facts.invoiceNumber || source.filename }];
  const edges = [];
  function add(nodeId, type, label, predicate, field, properties = {}) {
    nodes.push({ id: nodeId, type, label, ...properties });
    edges.push({ from: id, to: nodeId, predicate, field, provenance: provenance[field] });
  }
  if (facts.vendor || facts.taxId) {
    const field = facts.vendor ? "vendor" : "taxId";
    const vendorId = facts.taxId ? `tax:${facts.taxId}` : `name:${hash(normalize(facts.vendor))}`;
    add(`vendor:${vendorId}`, "Vendor", facts.vendor || facts.taxId, "ISSUED_BY", field, { taxId: facts.taxId });
  }
  if (facts.buyer) add(`buyer:${hash(normalize(facts.buyer))}`, "Buyer", facts.buyer, "BILLED_TO", "buyer");
  if (facts.invoiceNumber) add(`number:${id}`, "InvoiceNumber", facts.invoiceNumber, "HAS_NUMBER", "invoiceNumber");
  if (facts.date) add(`date:${facts.date}`, "Date", facts.date, "ISSUED_ON", "date");
  if (facts.totalVnd !== null) {
    add(`amount:${id}`, "Amount", `${facts.totalVnd} VND`, "HAS_TOTAL", "totalVnd", { amount: facts.totalVnd, currency: "VND" });
  }
  return { id, source, facts, provenance, nodes, edges };
}
