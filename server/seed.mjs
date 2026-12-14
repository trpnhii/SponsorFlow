import { getMeta, readDemoState, readStoredDocuments, setMeta, writeDemoState, writeStoredDocuments } from "./db.mjs";
import { assembleDocument, hash } from "./document.mjs";

function seedDocument(index, facts, filename) {
  const sha256 = hash(`sponsorflow-demo-kb-${index}`);
  return assembleDocument({
    filename,
    sha256,
    engine: "demo_seed",
    confirmedAt: `2026-05-${String(20 + (index % 8)).padStart(2, "0")}T09:30:00.000Z`,
    fields: Object.fromEntries(Object.entries(facts).map(([field, value]) => [field, { value, evidence: filename }])),
  }, facts);
}

export const DEMO_KB_DOCUMENTS = [
  seedDocument(1, { vendor: "ABC Education Supplies", taxId: "0312345678", buyer: "Quỹ Hồ trợ Giáo dục An Giang", invoiceNumber: "HD-2026-0815", date: "2026-08-05", totalVnd: 2_450_000 }, "hoa_don_hoc_lieu_thang_05.jpg"),
  seedDocument(2, { vendor: "Công ty TNHH ABC Education", taxId: "0314567890", buyer: "Quỹ Xanh Hy Vọng", invoiceNumber: "0001235", date: "2026-08-05", totalVnd: 2_700_000 }, "test-invoice-demo.jpg"),
  seedDocument(3, { vendor: "Nhà xe An Giang", taxId: "1600123456", buyer: "Quỹ Xanh Hy Vọng", invoiceNumber: "VC-2026-0524", date: "2026-05-24", totalVnd: 2_600_000 }, "hoa_don_van_chuyen_dot_1.jpg"),
  seedDocument(4, { vendor: "Bếp ăn trường THCS B", taxId: "1600987654", buyer: "Quỹ Xanh Hy Vọng", invoiceNumber: "SA-2026-0526", date: "2026-05-26", totalVnd: 4_800_000 }, "hoa_don_suat_an.jpg"),
  seedDocument(5, { vendor: "Trung tâm sự kiện Tân Châu", taxId: "1600555123", buyer: "Quỹ Xanh Hy Vọng", invoiceNumber: "SK-2026-0525", date: "2026-05-25", totalVnd: 4_050_000 }, "hoa_don_van_hanh_su_kien.jpg"),
  seedDocument(6, { vendor: "ABC Education Supplies", taxId: "0312345678", buyer: "Quỹ Xanh Hy Vọng", invoiceNumber: "HD-2026-0816", date: "2026-08-06", totalVnd: 1_600_000 }, "hoa_don_sach_tham_khao.jpg"),
];

export const DEFAULT_DEMO_STATE = {
  org: { id: "org-greenhope", name: "Quỹ Xanh Hy Vọng", desc: "Tổ chức demo quản lý tài trợ cộng đồng" },
  members: [
    { name: "An Nguyễn", email: "admin@greenhope.vn", role: "Admin tổ chức", projects: "Tất cả", status: "active" },
    { name: "Bình Trần", email: "finance@greenhope.vn", role: "Finance / Ops", projects: "Tiếp sức đến trường 2026", status: "active" },
    { name: "Chi Lê", email: "reviewer@greenhope.vn", role: "Reviewer", projects: "Tiếp sức đến trường 2026", status: "active" },
  ],
  invites: [{ email: "lan@greenhope.vn", role: "Finance / Ops", status: "pending", token: "demo-invite" }],
  projects: [{
    id: "proj-default",
    name: "Tiếp sức đến trường 2026",
    goal: "Hỗ trợ học liệu và suất ăn cho học sinh vùng khó khăn",
    start: "2026-01-01",
    end: "2026-12-31",
    status: "active",
    team: "An, Bình, Chi",
  }],
  budgetLines: [
    { budget_line_id: "bl-1", category: "Học liệu", item_name: "Bộ dụng cụ học tập", quantity: 120, unit: "bộ", unit_price: 150_000, funding_source_id: "fs-1", notes: "" },
    { budget_line_id: "bl-2", category: "Học liệu", item_name: "Sách tham khảo", quantity: 80, unit: "quyển", unit_price: 25_000, funding_source_id: "fs-1", notes: "" },
    { budget_line_id: "bl-3", category: "Vận chuyển", item_name: "Thuê xe tải đợt 1", quantity: 2, unit: "chuyến", unit_price: 2_600_000, funding_source_id: "fs-2", notes: "" },
    { budget_line_id: "bl-4", category: "Suất ăn", item_name: "Suất ăn học sinh", quantity: 120, unit: "suất", unit_price: 40_000, funding_source_id: "fs-1", notes: "" },
    { budget_line_id: "bl-5", category: "Vận hành sự kiện", item_name: "Thuê địa điểm", quantity: 1, unit: "ngày", unit_price: 5_000_000, funding_source_id: "fs-2", notes: "" },
  ],
  budgetMeta: { version: 1, status: "draft", reason: "" },
  funding: [
    { id: "fs-1", sponsor: "Quỹ Dana Education", committed: 30_000_000, received: 28_000_000, conditions: "Chỉ học liệu & suất ăn" },
    { id: "fs-2", sponsor: "Nhà tài trợ XYZ", committed: 20_000_000, received: 17_000_000, conditions: "Vận chuyển & sự kiện" },
  ],
  reportMeta: { version: 1, status: "draft", period: "25/05/2026 - 31/05/2026", approvedBy: "", publishedAt: "" },
  documentReview: {
    status: "flagged",
    riskScore: 78,
    riskLevel: "high",
    flags: [
      "Metadata cho thấy tệp đã qua Adobe Photoshop",
      "Nhiễu ảnh không đồng nhất quanh vùng tổng tiền",
      "Phát hiện dấu hiệu nội dung tạo/chỉnh sửa bằng AI",
    ],
    reviewedBy: "",
    reviewedAt: "",
    note: "",
  },
  authenticity: null,
  metrics: [
    { id: "m1", name: "Học sinh được hỗ trợ", unit: "học sinh", target: 120, actual: 120, period: "05/2026", evidence: "Biên bản bàn giao + danh sách nhận" },
    { id: "m2", name: "Trường được tiếp cận", unit: "trường", target: 3, actual: 3, period: "05/2026", evidence: "Lịch hoạt động + ảnh địa điểm" },
    { id: "m3", name: "Bộ dụng cụ đã trao", unit: "bộ", target: 120, actual: 118, period: "05/2026", evidence: "" },
  ],
  validationResolution: null,
};

const DEMO_KEYS = Object.keys(DEFAULT_DEMO_STATE);

export function seedKnowledgeIfEmpty() {
  const current = readStoredDocuments();
  if (getMeta("kb_seeded") === "1" && current.length) return 0;
  const ids = new Set(current.map((document) => document.id));
  const merged = [...current, ...DEMO_KB_DOCUMENTS.filter((document) => !ids.has(document.id))];
  writeStoredDocuments(merged);
  setMeta("kb_seeded", "1");
  return merged.length - current.length;
}

export function seedDemoStateIfEmpty() {
  const current = readDemoState();
  if (DEMO_KEYS.every((key) => key in current)) return current;
  return writeDemoState({ ...DEFAULT_DEMO_STATE, ...current });
}

export function allowedDemoPatch(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const patch = {};
  for (const key of DEMO_KEYS) {
    if (key in payload) patch[key] = payload[key];
  }
  return Object.keys(patch).length ? patch : null;
}
