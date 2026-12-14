import { apiUrl } from "./graph-connection.js";

// Dashboard panel: live state of the document knowledge graph and each document's flow into it.
const REFRESH_MS = 15000;
const money = new Intl.NumberFormat("vi-VN");
const dateTime = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });

const PREDICATES = {
  ISSUED_BY: "Phát hành bởi",
  BILLED_TO: "Xuất cho",
  HAS_NUMBER: "Số hóa đơn",
  ISSUED_ON: "Ngày lập",
  HAS_TOTAL: "Tổng tiền",
};
const NODE_TYPES = { Document: "Chứng từ", Vendor: "Nhà cung cấp", Buyer: "Bên mua", InvoiceNumber: "Số HĐ", Date: "Ngày", Amount: "Số tiền" };
const METHODS = {
  ocr_confirmed: { label: "OCR · giữ nguyên", cls: "ocr" },
  admin_edited: { label: "Admin sửa tay", cls: "edited" },
  demo_seed: { label: "Dữ liệu mẫu", cls: "seed" },
};

let state = { data: null, error: "", selected: null, loading: false };
let timer = 0;
let controller;

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const vnd = (value) => (value == null ? "—" : `${money.format(value)} ₫`);
const when = (iso) => (iso ? dateTime.format(new Date(iso)) : "—");

export function pageGraphOverviewSection() {
  return `<section class="card kg-overview" id="kg-overview" aria-labelledby="kg-overview-title" aria-busy="true">${body()}</section>`;
}

function body() {
  const { data, error } = state;
  const status = data
    ? `<span class="kg-status ok"><i></i>Đang kết nối · cập nhật ${esc(when(data.updatedAt))}</span>`
    : error
      ? `<span class="kg-status off"><i></i>Chưa kết nối backend</span>`
      : `<span class="kg-status"><i></i>Đang tải…</span>`;
  const head = `
    <div class="kg-head">
      <div>
        <h2 id="kg-overview-title">Knowledge graph chứng từ</h2>
        <p>Theo dõi chứng từ từ lúc tải lên, OCR, rà soát cho tới khi vào graph và được truy vấn.</p>
      </div>
      <div class="kg-actions">
        ${status}
        <button class="btn btn-outline btn-sm" type="button" data-kg-refresh>Làm mới</button>
        <a class="btn btn-outline btn-sm" href="#/knowledge-chat">Hỏi knowledge base</a>
      </div>
    </div>`;
  if (!data) {
    return head + (error
      ? `<div class="kg-empty"><strong>Không đọc được trạng thái graph.</strong><span>${esc(error)}</span><span>Chạy <code>npm run demo:graph</code> ở máy local, hoặc bật backend Funnel cho bản GitHub Pages.</span></div>`
      : `<div class="kg-empty"><span>Đang đọc trạng thái knowledge graph…</span></div>`);
  }
  return head + flow(data) + kpis(data) + `<div class="kg-grid">${recentList(data)}${documentFlow(data)}</div>`;
}

function flow(data) {
  const s = data.stages;
  const steps = [
    { n: 1, title: "Tải lên & OCR", value: s.ocrDocuments + s.pendingReview, meta: s.ocrRunning ? "Đang đọc 1 ảnh" : `${s.seeded} chứng từ mẫu đã nạp sẵn`, live: s.ocrRunning },
    { n: 2, title: "Chờ rà soát", value: s.pendingReview, meta: s.pendingReview ? "Admin cần xác nhận trường" : "Không có bản OCR chờ", warn: s.pendingReview > 0 },
    { n: 3, title: "Đã xác nhận", value: s.confirmed, meta: `${s.edited} chứng từ có trường sửa tay` },
    { n: 4, title: "Vào knowledge graph", value: data.counts.nodes, unit: "nút", meta: `${data.counts.edges} cạnh liên kết` },
    { n: 5, title: "Truy vấn MCP / chat", value: s.queryable, meta: "Chứng từ tra cứu được, có dẫn nguồn" },
  ];
  return `<ol class="kg-flow" aria-label="Luồng xử lý chứng từ">${steps.map((step) => `
    <li class="kg-step${step.warn ? " warn" : ""}${step.live ? " live" : ""}">
      <span class="kg-step-n">${step.n}</span>
      <span class="kg-step-title">${step.title}</span>
      <strong>${money.format(step.value)}${step.unit ? ` <small>${step.unit}</small>` : ""}</strong>
      <span class="kg-step-meta">${esc(step.meta)}</span>
    </li>`).join("")}</ol>`;
}

function kpis(data) {
  const total = Object.values(data.provenance).reduce((a, b) => a + b, 0) || 1;
  const bar = Object.entries(METHODS).map(([key, m]) => {
    const count = data.provenance[key] || 0;
    return count ? `<i class="${m.cls}" style="width:${(count / total) * 100}%" title="${m.label}: ${count}"></i>` : "";
  }).join("");
  const legend = Object.entries(METHODS).map(([key, m]) => `<span><b class="${m.cls}"></b>${m.label} · ${data.provenance[key] || 0}</span>`).join("");
  const types = Object.entries(data.nodeTypes).map(([type, count]) => `<span class="kg-chip">${NODE_TYPES[type] || esc(type)} <b>${count}</b></span>`).join("");
  const vendors = data.vendors.map((v) => `<li><span>${esc(v.label)}</span><span>${v.documents} CT · ${vnd(v.totalVnd)}</span></li>`).join("");
  return `
    <div class="kg-kpis">
      <div class="kg-kpi"><span>Tổng giá trị trong graph</span><strong>${vnd(data.totalVnd)}</strong></div>
      <div class="kg-kpi kg-kpi-wide">
        <span>Nguồn gốc ${total} trường dữ liệu</span>
        <div class="kg-bar" role="img" aria-label="Tỷ lệ nguồn gốc trường dữ liệu">${bar}</div>
        <div class="kg-legend">${legend}</div>
      </div>
      <div class="kg-kpi"><span>Loại nút</span><div class="kg-chips">${types}</div></div>
      <div class="kg-kpi"><span>Nhà cung cấp nhiều chứng từ nhất</span><ul class="kg-vendors">${vendors || "<li>Chưa có</li>"}</ul></div>
    </div>`;
}

function recentList(data) {
  const items = data.recent.map((doc) => {
    const active = doc.id === state.selected;
    const edited = doc.edges.some((edge) => edge.method === "admin_edited");
    const tag = doc.source.engine === "demo_seed" ? `<span class="kg-tag seed">Mẫu</span>` : edited ? `<span class="kg-tag edited">Đã sửa</span>` : `<span class="kg-tag ocr">OCR</span>`;
    return `<li><button type="button" class="kg-doc${active ? " active" : ""}" data-kg-doc="${esc(doc.id)}" aria-pressed="${active}">
      <span class="kg-doc-top"><strong>${esc(doc.facts.invoiceNumber || doc.source.filename)}</strong>${tag}</span>
      <span class="kg-doc-meta">${esc(doc.facts.vendor || "Chưa rõ nhà cung cấp")} · ${vnd(doc.facts.totalVnd)}</span>
      <span class="kg-doc-meta">Vào graph ${esc(when(doc.source.confirmedAt))} · ${doc.edges.length} liên kết</span>
    </button></li>`;
  }).join("");
  return `<div class="kg-recent"><h3>Chứng từ mới vào graph</h3><ul>${items || "<li class='kg-muted'>Chưa có chứng từ nào được xác nhận.</li>"}</ul></div>`;
}

function documentFlow(data) {
  const doc = data.recent.find((d) => d.id === state.selected) || data.recent[0];
  if (!doc) return `<div class="kg-trace kg-muted">Chọn một chứng từ để xem luồng.</div>`;
  const seed = doc.source.engine === "demo_seed";
  const stages = [
    { title: "Tệp gốc", detail: `${doc.source.filename}`, sub: `SHA-256 ${doc.source.sha256}…` },
    { title: seed ? "Nạp dữ liệu mẫu" : "OCR", detail: seed ? "Seed demo, không qua OCR" : doc.source.engine, sub: "Ảnh và văn bản OCR không lưu vào graph" },
    { title: "Rà soát & xác nhận", detail: when(doc.source.confirmedAt), sub: `${doc.edges.filter((e) => e.method === "admin_edited").length} trường sửa tay` },
  ];
  const edges = doc.edges.map((edge) => {
    const method = METHODS[edge.method] || { label: "Không rõ", cls: "" };
    const label = edge.predicate === "HAS_TOTAL" ? vnd(doc.facts.totalVnd) : edge.target.label;
    return `<li>
      <span class="kg-edge-pred">${PREDICATES[edge.predicate] || esc(edge.predicate)}</span>
      <span class="kg-edge-arrow" aria-hidden="true">→</span>
      <span class="kg-node"><small>${NODE_TYPES[edge.target.type] || esc(edge.target.type)}</small>${esc(label)}${edge.target.shared ? ` <em title="Nút dùng chung với chứng từ khác">dùng chung</em>` : ""}</span>
      <span class="kg-tag ${method.cls}">${method.label}</span>
    </li>`;
  }).join("");
  return `
    <div class="kg-trace" aria-live="polite">
      <h3>Luồng của ${esc(doc.facts.invoiceNumber || doc.source.filename)}</h3>
      <ol class="kg-trace-steps">${stages.map((s) => `<li><strong>${s.title}</strong><span>${esc(s.detail)}</span><small>${esc(s.sub)}</small></li>`).join("")}</ol>
      <div class="kg-trace-graph">
        <div class="kg-node kg-node-doc"><small>Chứng từ</small>${esc(doc.facts.invoiceNumber || doc.source.filename)}</div>
        <ul class="kg-edges">${edges || "<li class='kg-muted'>Chưa có liên kết.</li>"}</ul>
      </div>
    </div>`;
}

function paint() {
  const root = document.getElementById("kg-overview");
  if (!root) return false;
  root.innerHTML = body();
  root.setAttribute("aria-busy", String(state.loading));
  return true;
}

async function load() {
  if (state.loading) return;
  state.loading = true;
  controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(apiUrl("/api/graph/overview"), { credentials: "omit", redirect: "error", cache: "no-store", signal: controller.signal });
    if (!(response.headers.get("content-type") || "").includes("application/json")) throw new Error("Không tìm thấy API knowledge graph.");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Backend trả lỗi.");
    state.data = data;
    state.error = "";
    if (!data.recent.some((doc) => doc.id === state.selected)) state.selected = data.recent[0]?.id || null;
  } catch (error) {
    state.error = error.name === "AbortError" ? "Backend không phản hồi." : error.message;
  } finally {
    clearTimeout(timeout);
    state.loading = false;
  }
  if (!paint()) stop();
}

function stop() {
  clearInterval(timer);
  timer = 0;
  controller?.abort();
}

export function bindGraphOverview() {
  const root = document.getElementById("kg-overview");
  if (!root) return;
  stop();
  paint();
  root.addEventListener("click", (event) => {
    const doc = event.target.closest("[data-kg-doc]");
    if (doc) { state.selected = doc.getAttribute("data-kg-doc"); paint(); return; }
    if (event.target.closest("[data-kg-refresh]")) load();
  });
  load();
  timer = setInterval(() => {
    if (!document.getElementById("kg-overview")) return stop();
    if (!document.hidden) load();
  }, REFRESH_MS);
}
