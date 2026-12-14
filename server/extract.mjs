import { createRequire } from "node:module";
import { copyFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createWorker, OEM, PSM } from "tesseract.js";

const require = createRequire(import.meta.url);
const languages = ["vie", "eng"];
const langPath = fileURLToPath(new URL("../.sponsorflow-local/tessdata", import.meta.url));

async function prepareLanguages() {
  await mkdir(langPath, { recursive: true });
  await Promise.all(languages.map((code) => copyFile(
    require.resolve(`@tesseract.js-data/${code}/4.0.0_best_int/${code}.traineddata.gz`),
    join(langPath, `${code}.traineddata.gz`),
  )));
}

export const fields = ["vendor", "taxId", "buyer", "invoiceNumber", "date", "totalVnd"];

export function fold(text) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d");
}

function readDate(text) {
  const match = /(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})/.exec(text);
  if (!match) return null;
  const [, day, month, year] = match;
  const iso = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  const date = new Date(iso + "T00:00:00Z");
  return !Number.isNaN(+date) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

function readVnd(text) {
  const match = /^\s*(\d{1,3}(?:[., ]\d{3})+|\d+)(?:[.,]00)?\s*(?:vnd|₫|đ|d|dong|vnđ)?[\s|]*$/i.exec(text);
  if (!match) return null;
  const value = Number(match[1].replace(/\D/g, ""));
  return Number.isSafeInteger(value) ? value : null;
}

export function extractFields(text) {
  const result = Object.fromEntries(fields.map((field) => [field, { value: null, evidence: null }]));
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const set = (field, value, line) => {
    if (value !== null && value !== "" && result[field].value === null) {
      result[field] = { value, evidence: line.trim().slice(0, 240) };
    }
  };

  for (const line of lines) {
    const normalized = fold(line);
    if (/^(cong ty|ho kinh doanh|doanh nghiep)\s/.test(normalized)) {
      const name = line.split(/\s{2,}|\s+(?:Ký hiệu|Số \(|Ngày \()/i)[0].trim();
      set("vendor", name, name);
    }
    const vendor = /^(?:ten don vi ban hang|nguoi ban|nha cung cap|seller|vendor)\s*:\s*(.+)/i.exec(normalized);
    if (vendor) set("vendor", line.slice(vendor.index + vendor[0].indexOf(vendor[1])).trim(), line);
    const tax = /(?:ma so thue|mst|tax code)\s*(?:\([^)]*\))?\s*:\s*(\d{10}(?:-\d{3})?)(?!\d)/.exec(normalized);
    if (tax && !result.buyer.value) set("taxId", tax[1], line);
    const buyer = /(?:ten khach hang|ten don vi mua hang|buyer)\s*(?:\([^)]*\))?\s*:\s*(.+)/.exec(normalized);
    if (buyer) set("buyer", line.slice(buyer.index + buyer[0].indexOf(buyer[1])).trim(), line);
    const number = /(?:^|\s)(?:so hoa don|so|invoice\s*(?:no\.?|number))\s*(?:\(no\.?\))?\s*[:;]\s*([a-z0-9][a-z0-9/-]*)/i.exec(normalized);
    if (number && /\d/.test(number[1])) set("invoiceNumber", number[1].toUpperCase(), line);
    const date = /(?:^|\s)(?:ngay|date)\s*(?:\([^)]*\))?\s*:?\s*(\d{1,2}[/.\-]\d{1,2}[/.\-]\d{4})/.exec(normalized);
    if (date) set("date", readDate(date[1]), line);
    const total = /^(?:tong cong tien thanh toan|tong tien thanh toan|tong thanh toan|tong cong|tong tien|grand total|total amount|total)\s*(?:\([^)]*\))?\s*:?\s*(.+)$/i.exec(normalized);
    if (total && !/\b(?:usd|eur|gbp|aud|sgd|jpy|cny|cad|thb|krw)\b|[$€£¥]/i.test(normalized)) {
      set("totalVnd", readVnd(total[1]), line);
    }
  }
  return result;
}

export async function recognizeInvoice(image) {
  await prepareLanguages();
  const worker = await createWorker(languages, OEM.LSTM_ONLY, { langPath, cacheMethod: "none" });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
    const { data } = await worker.recognize(image);
    return { text: data.text, confidence: Math.round(data.confidence), fields: extractFields(data.text) };
  } finally {
    await worker.terminate();
  }
}
