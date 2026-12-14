import { DEFAULT_GRAPH_BACKEND, backendOrigin } from "./graph-connection.js";
import { knowledgeMarkup, bindKnowledge, disposeKnowledgeGraph } from "./knowledge-base.js";

const inputs = [
  { name: "vendor", label: "Nhà cung cấp", type: "text", max: 180 },
  { name: "taxId", label: "Mã số thuế bên bán", type: "text", max: 14 },
  { name: "buyer", label: "Bên mua", type: "text", max: 180 },
  { name: "invoiceNumber", label: "Số hóa đơn", type: "text", max: 48 },
  { name: "date", label: "Ngày hóa đơn", type: "date" },
  { name: "totalVnd", label: "Tổng thanh toán (VND)", type: "number" },
];

let key = "";
let backend = DEFAULT_GRAPH_BACKEND;
let draftId = null;

export function clearGraphLabSession() {
  disposeKnowledgeGraph();
  key = "";
  draftId = null;
}

export function pageGraphLab() {
  return `
    <div class="graph-lab">
      <div class="page-head">
        <div><h1>Graph Lab chứng từ</h1><p class="text-muted">Đọc ảnh thật, xác nhận dữ liệu và hỏi qua MCP.</p></div>
        <a class="btn btn-outline" href="#/upload">Về tải chứng từ</a>
      </div>
      <p class="info-soft" id="gl-status" role="status" aria-live="polite">Nhập khóa truy cập do người quản trị server cung cấp. Tài khoản demo không cấp quyền đọc chứng từ thật.</p>
      <details class="card card-pad graph-lab-panel" id="gl-connection" open><summary>Kết nối & quyền quản trị</summary>
      <form id="gl-connect">
        <label for="gl-backend">Địa chỉ backend HTTPS</label>
        <input class="form-control" id="gl-backend" type="url" placeholder="https://precision-7670.tailb127f9.ts.net" autocomplete="off" />
        <p class="text-muted">${DEFAULT_GRAPH_BACKEND ? "Địa chỉ Funnel đã điền sẵn. Chỉ cần nhập khóa truy cập." : "Để trống nếu web và backend chạy cùng địa chỉ local."} Chỉ nhập khóa khi đã kiểm tra đúng địa chỉ.</p>
        <label for="gl-key">Khóa truy cập Graph Lab</label>
        <div class="action-row">
          <input class="form-control" id="gl-key" type="password" autocomplete="off" required />
          <button class="btn btn-primary" type="submit">Kết nối</button>
        </div>
      </form>
      </details>
      <div id="gl-workspace" hidden>
        ${knowledgeMarkup()}
        <section class="card card-pad graph-lab-panel">
          <h2>Đọc chứng từ bằng OCR</h2>
          <p class="text-muted">Ảnh JPG/PNG tối đa 12 MB. Dữ liệu đọc được cần bạn kiểm tra trước khi thêm vào graph.</p>
          <form id="gl-ocr" class="action-row">
            <input class="form-control" id="gl-file" type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" required aria-label="Ảnh JPG hoặc PNG" />
            <button class="btn btn-primary" type="submit">Đọc ảnh đã chọn</button>
            <button class="btn btn-outline" id="gl-sample" type="button">Thử ảnh hóa đơn mẫu</button>
          </form>
          <form class="graph-lab-review" id="gl-review" hidden>
            <h3>Rà soát nội dung trích xuất</h3>
            <p class="text-muted" id="gl-confidence"></p>
            <div class="graph-lab-fields">
              ${inputs.map(({ name, label, type, max }) => `
                <div class="form-group">
                  <label for="gl-field-${name}">${label}</label>
                  <input class="form-control" id="gl-field-${name}" name="${name}" type="${type}" ${max ? `maxlength="${max}"` : ""} ${type === "number" ? 'min="0" step="1" max="9007199254740991"' : ""} />
                  <small class="text-muted" data-evidence="${name}"></small>
                </div>`).join("")}
            </div>
            <details><summary>Chữ OCR đọc từ ảnh</summary><pre id="gl-raw"></pre></details>
            <button class="btn btn-primary" type="submit">Xác nhận và lưu graph</button>
          </form>
        </section>
        <section class="card card-pad graph-lab-panel" aria-labelledby="gl-graph-heading">
          <h2 id="gl-graph-heading">Knowledge graph</h2>
          <label for="gl-documents">Chứng từ đã xác nhận</label>
          <select class="form-control" id="gl-documents"><option value="">Chưa có chứng từ</option></select>
          <div id="gl-source" class="text-muted"></div>
          <ul class="graph-lab-edges" id="gl-edges" aria-label="Quan hệ trong knowledge graph"></ul>
          <details><summary>Xem dữ liệu graph và nguồn</summary><pre id="gl-json">Chưa có dữ liệu.</pre></details>
        </section>
        <section class="card card-pad graph-lab-panel">
          <h2>Truy vấn MCP và LLM</h2>
          <p class="text-muted">Hai công cụ chỉ đọc: <code>search_documents</code> và <code>get_document_graph</code>.</p>
          <form id="gl-search" class="action-row">
            <input class="form-control" id="gl-query" type="search" maxlength="160" placeholder="Tên nhà cung cấp, số hóa đơn hoặc ngày" aria-label="Từ khóa tìm trong graph" />
            <button class="btn btn-outline" type="submit">Gọi MCP</button>
            <button class="btn btn-outline" type="button" id="gl-list-tools">Xem MCP tools</button>
          </form>
          <form id="gl-ask" class="action-row">
            <input class="form-control" id="gl-question" maxlength="500" placeholder="Hóa đơn 0001235 có tổng tiền bao nhiêu?" aria-label="Câu hỏi cho LLM" required />
            <button class="btn btn-primary" type="submit">Hỏi LLM</button>
          </form>
          <p class="text-muted" id="gl-llm-hint"></p>
          <pre id="gl-result" aria-live="polite">Chưa có truy vấn.</pre>
        </section>
      </div>
    </div>`;
}

async function api(path, options = {}) {
  const response = await fetch(backend ? `${backend}/api/graph/${path}` : `./api/graph/${path}`, {
    ...options,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    headers: { Authorization: `Bearer ${key}`, ...options.headers },
  });
  if (!(response.headers.get("Content-Type") || "").includes("application/json")) {
    throw new Error("Không tìm thấy API Graph Lab. Nếu đang dùng GitHub Pages, hãy nhập địa chỉ backend Funnel.");
  }
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Không kết nối được Graph Lab.");
  return payload;
}

const post = (path, payload) => api(path, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
});

async function mcp(name, args) {
  const result = await post("mcp", { method: "tools/call", name, arguments: args });
  if (result.isError) throw new Error(result.content?.[0]?.text || "MCP trả lỗi.");
  return result.structuredContent;
}

export function bindGraphLab() {
  const root = document.querySelector(".graph-lab");
  const find = (selector) => root.querySelector(selector);
  const status = find("#gl-status");
  const output = find("#gl-result");
  const documents = find("#gl-documents");
  find("#gl-backend").value = backend;
  let knowledge;
  draftId = null;

  async function run(control, pending, operation) {
    if (control) control.disabled = true;
    status.textContent = pending;
    try {
      const message = await operation();
      if (root.isConnected) status.textContent = message || "Hoàn tất.";
    } catch (error) {
      if (root.isConnected) status.textContent = error.message;
    } finally {
      if (control) control.disabled = false;
    }
  }

  function showGraph(graph) {
    find("#gl-source").textContent = graph ? `Nguồn: ${graph.source.filename} · ${graph.nodes.length} nút · ${graph.edges.length} quan hệ` : "";
    find("#gl-json").textContent = graph ? JSON.stringify(graph, null, 2) : "Chưa có dữ liệu.";
    const nodes = new Map(graph?.nodes.map((node) => [node.id, node]));
    find("#gl-edges").replaceChildren(...(graph?.edges || []).map((edge) => {
      const row = document.createElement("li");
      for (const [className, text] of [
        ["graph-doc-node", nodes.get(edge.from).label],
        ["graph-relation", edge.predicate],
        ["graph-fact-node", nodes.get(edge.to).label],
      ]) {
        const part = document.createElement("span");
        part.className = className;
        part.textContent = text;
        row.append(part);
      }
      return row;
    }));
  }

  async function refreshDocuments(preferredId) {
    const snapshot = await api("knowledge");
    const results = snapshot.documents;
    if (!knowledge) knowledge = bindKnowledge(root, api, (message) => { status.textContent = message; });
    knowledge.update(snapshot);
    documents.replaceChildren(...results.map(({ id, source, facts }) => new Option(
      [facts.invoiceNumber, facts.vendor, source.filename].filter(Boolean).join(" · "), id,
    )));
    if (!results.length) documents.add(new Option("Chưa có chứng từ", ""));
    if (preferredId) documents.value = preferredId;
    const id = documents.value;
    showGraph(id ? (await mcp("get_document_graph", { id })).document : null);
  }

  async function connect() {
    const connection = await api("status");
    if (connection.role !== "admin") throw new Error("Màn hình này cần khóa admin. Khóa người dùng dùng ở mục Chat knowledge base.");
    find("#gl-workspace").hidden = false;
    await refreshDocuments();
    find("#gl-workspace").hidden = false;
    find("#gl-key").value = "";
    find("#gl-connection").open = false;
    find("#gl-ask button").disabled = !connection.llmEnabled;
    find("#gl-llm-hint").textContent = connection.llmEnabled
      ? "Câu hỏi và kết quả công cụ được chuyển tới Ollama local khi bạn bấm Hỏi LLM."
      : "Chưa cấu hình Ollama. Vẫn có thể gọi MCP trực tiếp hoặc kết nối một MCP host bên ngoài.";
    return "Đã kết nối Graph Lab.";
  }

  find("#gl-connect").addEventListener("submit", (event) => {
    event.preventDefault();
    key = "";
    draftId = null;
    find("#gl-workspace").hidden = true;
    run(event.submitter, "Đang kết nối…", async () => {
      backend = backendOrigin(find("#gl-backend").value);
      if (!backend && location.hostname.endsWith(".github.io")) throw new Error("Hãy nhập địa chỉ backend Funnel khi sử dụng GitHub Pages.");
      key = find("#gl-key").value.trim();
      find("#gl-key").value = "";
      try { return await connect(); }
      catch (error) {
        key = "";
        if (error instanceof TypeError) throw new Error("Không kết nối được backend. Kiểm tra địa chỉ Funnel, server đang chạy và cấu hình origin GitHub Pages.");
        throw error;
      }
    });
  });
  if (key) run(null, "Đang kết nối lại…", connect);

  async function extract(file) {
    draftId = null;
    find("#gl-review").hidden = true;
    const result = await api("ocr", {
      method: "POST", body: file, headers: { "Content-Type": file.type, "X-Filename": encodeURIComponent(file.name) },
    });
    if (!root.isConnected) return;
    draftId = result.draftId;
    for (const { name } of inputs) {
      find(`#gl-field-${name}`).value = result.fields[name].value ?? "";
      find(`[data-evidence="${name}"]`).textContent = result.fields[name].evidence || "Chưa tìm thấy trên ảnh.";
    }
    find("#gl-confidence").textContent = `Điểm nhận dạng chữ toàn ảnh: ${result.confidence}/100.`;
    find("#gl-raw").textContent = result.text;
    find("#gl-review").hidden = false;
    return "Đã đọc ảnh. Đối chiếu các giá trị với chứng từ rồi xác nhận.";
  }

  const ocrForm = find("#gl-ocr");
  async function readImage(getFile) {
    const controls = [...ocrForm.querySelectorAll("button")];
    controls.forEach((button) => { button.disabled = true; });
    try { await run(null, "Đang đọc ảnh bằng OCR tiếng Việt và tiếng Anh…", async () => extract(await getFile())); }
    finally { controls.forEach((button) => { button.disabled = false; }); }
  }
  ocrForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const file = find("#gl-file").files[0];
    if (file) readImage(() => file);
  });
  find("#gl-sample").addEventListener("click", () => readImage(async () => {
    const sample = await fetch("./assets/test-invoice-demo.jpg");
    if (!sample.ok) throw new Error("Không tải được ảnh mẫu.");
    return new File([await sample.blob()], "test-invoice-demo.jpg", { type: "image/jpeg" });
  }));

  find("#gl-review").addEventListener("submit", (event) => {
    event.preventDefault();
    const values = Object.fromEntries(inputs.map(({ name, type }) => {
      const value = find(`#gl-field-${name}`).value.trim();
      return [name, value ? (type === "number" ? Number(value) : value) : null];
    }));
    run(event.submitter, "Đang lưu graph…", async () => {
      const { document } = await post("confirm", { draftId, fields: values });
      if (!root.isConnected) return;
      draftId = null;
      find("#gl-review").hidden = true;
      showGraph(document);
      await refreshDocuments(document.id);
      return "Đã lưu chứng từ và đọc lại graph qua MCP.";
    });
  });
  documents.addEventListener("change", () => run(documents, "Đang tải graph…", async () => {
    showGraph(documents.value ? (await mcp("get_document_graph", { id: documents.value })).document : null);
  }));
  find("#gl-list-tools").addEventListener("click", (event) => run(event.currentTarget, "Đang gọi tools/list…", async () => {
    output.textContent = JSON.stringify(await post("mcp", { method: "tools/list" }), null, 2);
    return "MCP server đã trả danh sách công cụ.";
  }));
  find("#gl-search").addEventListener("submit", (event) => {
    event.preventDefault();
    run(event.submitter, "Đang gọi search_documents…", async () => {
      output.textContent = JSON.stringify(await mcp("search_documents", { query: find("#gl-query").value }), null, 2);
      return "MCP server đã trả kết quả tìm kiếm.";
    });
  });
  find("#gl-ask").addEventListener("submit", (event) => {
    event.preventDefault();
    run(event.submitter, "Đang chờ Ollama gọi MCP…", async () => {
      const { answer, trace, model } = await post("ask", { question: find("#gl-question").value });
      output.textContent = `${answer}\n\nModel: ${model}\nMCP tool calls:\n${JSON.stringify(trace, null, 2)}`;
      return "Đã nhận câu trả lời và lịch sử gọi công cụ.";
    });
  });
}
