import cytoscape from "../assets/vendor/cytoscape/cytoscape.esm.min.mjs";

export function knowledgeMarkup() {
  return `<section class="kb-panel card card-pad" aria-labelledby="kb-title">
    <div class="page-head"><div><span class="kb-eyebrow">ADMIN WORKSPACE</span><h2 id="kb-title">Knowledge base</h2><p class="text-muted">Toàn bộ chứng từ đã xác nhận, thực thể và nguồn dữ liệu.</p></div><div class="action-row"><button class="btn btn-outline" id="kb-refresh" type="button">Làm mới</button><button class="btn btn-outline" id="kb-export" type="button">Xuất JSON</button><a class="btn btn-primary" href="#/knowledge-chat">Thử chat →</a></div></div>
    <div class="kb-stats" id="kb-stats"></div>
    <div class="kb-toolbar"><label>Tìm trong toàn bộ kho<input class="form-control" id="kb-query" type="search" placeholder="Số hóa đơn, nhà cung cấp, ngày…" /></label><label>Loại nút<select class="form-control" id="kb-type"><option value="">Tất cả thực thể</option><option>Document</option><option>Vendor</option><option>Buyer</option><option>InvoiceNumber</option><option>Date</option><option>Amount</option></select></label><button class="btn btn-outline" id="kb-fit" type="button">Vừa khung</button></div>
    <p class="text-muted" id="kb-count" role="status"></p>
    <div class="kb-explorer"><div><div id="kb-canvas" role="img" aria-label="Graph tương tác: kéo nút, cuộn để zoom. Dùng danh sách bên dưới để xem chi tiết bằng bàn phím."></div><div class="kb-legend"><span>● Chứng từ</span><span>● Nhà cung cấp</span><span>● Bên mua</span><span>● Thông tin</span></div></div><aside class="kb-inspector" id="kb-inspector" aria-live="polite"><h3>Khám phá mối liên hệ</h3><p>Chọn một nút trong graph hoặc một chứng từ ở danh sách để xem thông tin và nguồn.</p></aside></div>
    <div class="page-head"><h3>Chứng từ trong kho</h3><span class="text-muted" id="kb-updated"></span></div>
    <div class="kb-documents" id="kb-documents"></div><div class="action-row kb-pagination"><button class="btn btn-outline" id="kb-prev" type="button">← Trước</button><span id="kb-page"></span><button class="btn btn-outline" id="kb-next" type="button">Sau →</button></div>
  </section>`;
}

const normalize = (value) => String(value || "").normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();
const element = (tag, text, className) => { const el = document.createElement(tag); el.textContent = text; if (className) el.className = className; return el; };
let currentGraph;
export function disposeKnowledgeGraph() { currentGraph?.destroy(); currentGraph = null; }

export function bindKnowledge(root, request, notify) {
  let snapshot = null, page = 0, filtered = [];
  const find = (id) => root.querySelector(`#${id}`);
  disposeKnowledgeGraph();
  const cy = currentGraph = cytoscape({ container: find("kb-canvas"), elements: [], minZoom: .08, maxZoom: 3, wheelSensitivity: .2,
    style: [
      { selector: "node", style: { label: "data(label)", "background-color": "#d9b666", color: "#244a3a", "font-size": 11, "text-valign": "bottom", "text-margin-y": 7, "text-wrap": "ellipsis", "text-max-width": 125, width: 26, height: 26, "border-width": 3, "border-color": "#fff" } },
      { selector: 'node[type="Document"]', style: { "background-color": "#245c43", width: 42, height: 42, shape: "round-rectangle" } },
      { selector: 'node[type="Vendor"]', style: { "background-color": "#77a889", width: 34, height: 34 } },
      { selector: 'node[type="Buyer"]', style: { "background-color": "#92b9c4", width: 34, height: 34 } },
      { selector: "edge", style: { label: "data(label)", "font-size": 8, color: "#77917e", "text-rotation": "autorotate", "text-background-color": "#f5f8f2", "text-background-opacity": .9, "text-background-padding": 3, width: 1.4, "line-color": "#c8d8ce", "target-arrow-color": "#a8c1b1", "target-arrow-shape": "triangle", "curve-style": "bezier" } },
      { selector: ":selected", style: { "border-color": "#d5a637", "border-width": 5 } },
    ] });
  const resize = new ResizeObserver(() => cy.resize()); resize.observe(find("kb-canvas"));
  const observer = new MutationObserver(() => { if (!root.isConnected) { resize.disconnect(); observer.disconnect(); cy.destroy(); } });
  observer.observe(document.body, { childList: true, subtree: true });

  function inspectDocument(doc) {
    const panel = find("kb-inspector"); panel.replaceChildren(element("span", "CHỨNG TỪ ĐÃ XÁC NHẬN", "kb-eyebrow"), element("h3", doc.facts.invoiceNumber || doc.source.filename));
    const dl = document.createElement("dl");
    const labels = { vendor: "Nhà cung cấp", taxId: "Mã số thuế", buyer: "Bên mua", invoiceNumber: "Số hóa đơn", date: "Ngày", totalVnd: "Tổng tiền (VND)" };
    for (const [name, value] of Object.entries(doc.facts)) { dl.append(element("dt", labels[name] || name), element("dd", value === null ? "Chưa có dữ liệu" : String(value))); }
    panel.append(dl, element("h4", "Nguồn & bằng chứng"), element("p", doc.source.filename), element("small", `Xác nhận: ${new Date(doc.source.confirmedAt).toLocaleString("vi-VN")}`));
    for (const [name, evidence] of Object.entries(doc.provenance)) {
      const item = element("div", "", "kb-evidence");
      item.append(element("strong", labels[name] || name), element("small", evidence.method === "admin_edited" ? "Admin đã hiệu chỉnh" : "OCR đã được xác nhận"), element("p", evidence.evidence || "Không có đoạn OCR gốc.")); panel.append(item);
    }
    const details = document.createElement("details"); details.append(element("summary", "Dữ liệu đầy đủ"), element("pre", JSON.stringify(doc, null, 2))); panel.append(details);
  }
  cy.on("tap", "node", ({ target }) => {
    const node = snapshot.nodes.find((n) => n.id === target.id());
    if (!node) return;
    if (node.type === "Document") return inspectDocument(snapshot.documents.find((doc) => doc.id === node.id));
    const panel = find("kb-inspector"); panel.replaceChildren(element("span", node.type, "kb-eyebrow"), element("h3", node.label), element("p", `${node.documentIds.length} chứng từ liên quan`));
    for (const id of node.documentIds) { const doc = snapshot.documents.find((d) => d.id === id); const button = element("button", `${doc.facts.invoiceNumber || doc.source.filename} →`, "btn btn-outline"); button.type = "button"; button.onclick = () => inspectDocument(doc); panel.append(button); }
  });

  function renderList() {
    const pages = Math.max(1, Math.ceil(filtered.length / 12)); page = Math.min(page, pages - 1);
    find("kb-documents").replaceChildren(...filtered.slice(page * 12, (page + 1) * 12).map((doc) => {
      const button = element("button", "", "kb-document"); button.type = "button";
      button.append(element("span", doc.facts.invoiceNumber || "Chưa có số", "kb-doc-number"), element("strong", doc.facts.vendor || doc.source.filename), element("span", doc.facts.totalVnd === null ? "Chưa có tổng tiền" : new Intl.NumberFormat("vi-VN").format(doc.facts.totalVnd) + " ₫"), element("small", `${doc.facts.date || "Chưa có ngày"} · ${doc.source.filename}`));
      button.onclick = () => { inspectDocument(doc); cy.elements().unselect(); const node = cy.getElementById(doc.id); node.select(); if (node.length) cy.animate({ center: { eles: node }, duration: 250 }); }; return button;
    }));
    if (!filtered.length) find("kb-documents").append(element("p", snapshot.documents.length ? "Không có chứng từ phù hợp bộ lọc." : "Kho đang trống. Đọc một ảnh chứng từ và xác nhận để tạo graph đầu tiên.", "kb-empty"));
    find("kb-page").textContent = `Trang ${page + 1} / ${pages}`; find("kb-prev").disabled = page === 0; find("kb-next").disabled = page >= pages - 1;
  }
  function render() {
    if (!snapshot) return;
    const query = normalize(find("kb-query").value).trim();
    const terms = query.split(/\s+/).filter(Boolean);
    filtered = snapshot.documents.filter((doc) => terms.every((term) => normalize([doc.source.filename, ...Object.values(doc.facts)].join(" ")).includes(term)));
    const ids = new Set(filtered.map((d) => d.id)); const type = find("kb-type").value;
    const nodes = snapshot.nodes.filter((node) => node.documentIds.some((id) => ids.has(id)) && (!type || node.type === type || node.type === "Document"));
    const visible = new Set(nodes.map((node) => node.id));
    const edges = snapshot.edges.filter((edge) => ids.has(edge.documentId) && visible.has(edge.from) && visible.has(edge.to));
    cy.elements().remove(); cy.add([...nodes.map((node) => ({ data: node })), ...edges.map((edge, i) => ({ data: { id: `edge:${i}`, source: edge.from, target: edge.to, label: edge.predicate } }))]);
    cy.layout({ name: nodes.length > 400 ? "grid" : "cose", animate: false, fit: true, padding: 45, nodeRepulsion: () => 8000, idealEdgeLength: () => 85 }).run();
    find("kb-count").textContent = `Đang hiển thị ${filtered.length} / ${snapshot.counts.documents} chứng từ · ${nodes.length} nút · ${edges.length} quan hệ. Kéo để di chuyển, cuộn để zoom.`;
    renderList();
  }
  function update(data) {
    snapshot = data; page = 0;
    find("kb-stats").replaceChildren(...[[data.counts.documents, "Chứng từ"], [data.counts.nodes, "Thực thể"], [data.counts.edges, "Quan hệ"], [data.nodes.filter((n) => n.type === "Vendor").length, "Nhà cung cấp"]].map(([value, label]) => { const card = element("div", ""); card.append(element("strong", String(value)), element("span", label)); return card; }));
    find("kb-updated").textContent = data.updatedAt ? `Cập nhật ${new Date(data.updatedAt).toLocaleString("vi-VN")}` : "Chưa có dữ liệu";
    render();
  }
  find("kb-query").oninput = () => { page = 0; render(); }; find("kb-type").onchange = render;
  find("kb-fit").onclick = () => cy.fit(undefined, 45);
  find("kb-prev").onclick = () => { page--; renderList(); }; find("kb-next").onclick = () => { page++; renderList(); };
  find("kb-refresh").onclick = async () => { try { update(await request("knowledge")); notify("Đã tải lại toàn bộ knowledge base."); } catch (error) { notify(error.message); } };
  find("kb-export").onclick = () => {
    if (!snapshot) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = "sponsorflow-knowledge-base.json"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return { update };
}
