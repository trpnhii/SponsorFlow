import { DEFAULT_GRAPH_BACKEND } from "./graph-connection.js";

let key = "", backend = DEFAULT_GRAPH_BACKEND, history = [], controller;
let disposeChatView;
export function clearKnowledgeChat() { key = ""; history = []; controller?.abort(); disposeChatView?.(); document.querySelector("#chat-widget")?.remove(); }
const el = (tag, text, className) => { const node = document.createElement(tag); node.textContent = text; if (className) node.className = className; return node; };

export function pageKnowledgeChat() {
  return `<div class="knowledge-chat">
    <div class="page-head"><div><span class="kb-eyebrow">SPONSORFLOW ASSISTANT</span><h1>Trò chuyện với dữ liệu</h1><p class="text-muted">Tra cứu chứng từ đã xác nhận trong SQLite, kèm nguồn để bạn đối chiếu.</p></div><button class="btn btn-outline" id="chat-new" type="button">Cuộc trò chuyện mới</button></div>
    <p class="info-soft" id="chat-connection-state" role="status">Đang kết nối knowledge base…</p>
    <div class="chat-layout"><section class="card chat-main"><div class="chat-topline"><span><i></i> Knowledge assistant</span><label class="chat-mode-label">Chế độ<select id="chat-mode" class="form-control"><option value="search">Tra cứu qua MCP</option><option value="llm" disabled>LLM · chưa cấu hình</option></select></label></div>
      <div class="chat-thread" id="chat-thread" role="log" aria-live="polite" aria-label="Nội dung trò chuyện"></div>
      <div class="chat-suggestions"><button type="button" data-prompt="Liệt kê chứng từ">Liệt kê chứng từ</button><button type="button" data-prompt="0001235">Tìm hóa đơn 0001235</button><button type="button" data-prompt="ABC Education">Tìm theo nhà cung cấp</button></div>
      <form class="chat-composer" id="chat-form"><label class="sr-only" for="chat-question">Câu hỏi</label><textarea id="chat-question" rows="2" maxlength="500" placeholder="Nhập số hóa đơn hoặc từ khóa cần tìm…" required></textarea><div><span id="chat-status" role="status">Đang kết nối knowledge base…</span><button class="btn btn-primary" id="chat-send" type="submit" disabled>Gửi câu hỏi ↑</button></div></form>
    </section><aside class="card card-pad chat-context"><span class="kb-eyebrow">CÓ THỂ KIỂM CHỨNG</span><h3>Dữ liệu có nguồn</h3><p>Mỗi kết quả đi kèm chứng từ đã được admin xác nhận và lưu trong database demo.</p><div class="chat-context-item"><strong>01 · Chứng từ</strong><span>Ảnh được đọc và kiểm tra trước khi vào kho.</span></div><div class="chat-context-item"><strong>02 · Knowledge graph</strong><span>Liên kết nhà cung cấp, bên mua, ngày và số tiền.</span></div><div class="chat-context-item"><strong>03 · MCP tools</strong><span>Xem công cụ và tham số thực sự đã chạy.</span></div><p class="info-soft">Chế độ tra cứu tìm theo từ khóa, không suy luận câu hỏi tự do. Tối đa 20 kết quả mỗi lượt.</p></aside></div>
  </div>`;
}

export function bindKnowledgeChat(root = document.querySelector(".knowledge-chat")) {
  disposeChatView?.();
  const find = (id) => root.querySelector(`#${id}`);
  const thread = find("chat-thread"), status = find("chat-status");
  let connected = false, busy = false;
  let viewController;
  let disposed = false;
  const observer = new MutationObserver(() => { if (!root.isConnected) cleanup(); });
  function cleanup() { disposed = true; viewController?.abort(); observer.disconnect(); }
  disposeChatView = cleanup;
  observer.observe(document.body, { childList: true, subtree: true });
  async function api(path, payload) {
    const headers = { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(payload ? { "Content-Type": "application/json" } : {}) };
    const response = await fetch(backend ? `${backend}/api/graph/${path}` : `./api/graph/${path}`, {
      method: payload ? "POST" : "GET", credentials: "omit", redirect: "error", cache: "no-store", signal: viewController?.signal,
      headers, body: payload ? JSON.stringify(payload) : undefined,
    });
    if (!(response.headers.get("content-type") || "").includes("application/json")) throw new Error("Không tìm thấy API. Backend demo chưa sẵn sàng.");
    const data = await response.json(); if (!response.ok) throw new Error(data.error || "Không thể xử lý yêu cầu."); return data;
  }
  function message(role, text, result) {
    const row = el("article", "", `chat-message chat-${role}`); row.append(el("span", role === "user" ? "Bạn" : "SponsorFlow · " + (result?.mode === "llm" ? result.model : "MCP tra cứu"), "chat-author"), el("div", text, "chat-bubble"));
    if (result?.sources?.length) {
      const sources = el("div", "", "chat-sources");
      for (const source of result.sources) {
        const details = document.createElement("details"); details.append(el("summary", `${source.facts.invoiceNumber || "Chứng từ"} · ${source.source.filename}`));
        details.append(el("p", `Nhà cung cấp: ${source.facts.vendor || "Chưa có dữ liệu"}\nBên mua: ${source.facts.buyer || "Chưa có dữ liệu"}\nNgày: ${source.facts.date || "Chưa có dữ liệu"}\nTổng tiền: ${source.facts.totalVnd === null ? "Chưa có dữ liệu" : source.facts.totalVnd + " VND"}\nXác nhận: ${new Date(source.source.confirmedAt).toLocaleString("vi-VN")}`)); sources.append(details);
      }
      row.append(sources);
    }
    if (result?.trace) { const details = document.createElement("details"); details.className = "chat-trace"; details.append(el("summary", `${result.trace.length} lượt gọi công cụ MCP`), el("pre", JSON.stringify(result.trace, null, 2))); row.append(details); }
    thread.append(row); thread.scrollTop = thread.scrollHeight;
  }
  function renderHistory() {
    thread.replaceChildren();
    if (!history.length) { const welcome = el("div", "", "chat-welcome"); welcome.append(el("div", "✳", "chat-orb"), el("h2", "Mỗi câu trả lời, một nguồn tin cậy."), el("p", "Bắt đầu từ một số hóa đơn, nhà cung cấp hoặc danh sách chứng từ. Tôi sẽ tra cứu knowledge base đã lưu trong database.")); thread.append(welcome); }
    else history.forEach((item) => message(item.role, item.content, item.result));
  }
  async function connect() {
    connected = false; find("chat-send").disabled = true;
    find("chat-connection-state").textContent = "Đang kết nối knowledge base…";
    status.textContent = "Đang kết nối knowledge base…";
    try {
      if (!backend && location.hostname.endsWith(".github.io")) throw new Error("Chưa cấu hình backend Funnel cho GitHub Pages.");
      const data = await api("status"); if (disposed) return; connected = true;
      find("chat-connection-state").textContent = data.documents
        ? `Đã kết nối knowledge base · ${data.documents} chứng từ trong database`
        : "Đã kết nối knowledge base";
      const llm = find("chat-mode").querySelector('[value="llm"]'); llm.disabled = !data.llmEnabled; llm.textContent = data.llmEnabled ? `LLM · ${data.model}` : "LLM · chưa cấu hình";
      if (!data.llmEnabled) find("chat-mode").value = "search";
      status.textContent = "Đã sẵn sàng. Tra cứu MCP theo từ khóa hoặc số hóa đơn.";
    } catch (error) {
      if (disposed) return;
      console.error("Chat connection failed", error);
      find("chat-connection-state").textContent = "Chưa kết nối được knowledge base";
      status.textContent = error instanceof TypeError ? "Không kết nối được server. Kiểm tra backend Funnel và CORS." : error.message;
    }
    find("chat-send").disabled = !connected;
  }
  find("chat-form").onsubmit = async (event) => {
    event.preventDefault(); if (!connected || busy) return;
    const question = find("chat-question").value.trim(); if (!question) return;
    if (!history.length) thread.replaceChildren();
    const prior = history.slice(-10).map(({ role, content }) => ({ role, content: content.slice(0, 1200) }));
    history.push({ role: "user", content: question }); message("user", question); find("chat-question").value = "";
    busy = true; find("chat-send").disabled = true; status.textContent = "Đang truy vấn knowledge base…"; controller = viewController = new AbortController();
    try {
      const result = await api("chat", { question, mode: find("chat-mode").value, history: prior });
      if (disposed || !root.isConnected) return;
      history.push({ role: "assistant", content: result.answer, result }); message("assistant", result.answer, result); status.textContent = result.mode === "search" ? "Đã truy vấn MCP · Không dùng LLM." : `Đã trả lời bằng ${result.model}.`;
    } catch (error) { if (!disposed && root.isConnected) { const text = error.name === "AbortError" ? "Đã hủy yêu cầu." : error.message; message("assistant", `Không hoàn thành yêu cầu: ${text}`); status.textContent = "Có lỗi khi truy vấn. Bạn có thể gửi lại."; } }
    finally { busy = false; if (controller === viewController) controller = null; viewController = null; if (!disposed && root.isConnected) find("chat-send").disabled = !connected; }
  };
  find("chat-new").onclick = () => { if (busy) return; history = []; renderHistory(); status.textContent = connected ? "Đã bắt đầu hội thoại mới." : "Đang chờ knowledge base."; };
  root.querySelectorAll("[data-prompt]").forEach((button) => { button.onclick = () => { find("chat-question").value = button.dataset.prompt; find("chat-question").focus(); }; });
  find("chat-question").onkeydown = (event) => { if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); find("chat-form").requestSubmit(); } };
  renderHistory(); connect();
}

export function syncChatWidget(enabled) {
  let widget = document.querySelector("#chat-widget");
  if (!enabled) {
    if (widget) { disposeChatView?.(); widget.remove(); }
    return;
  }
  if (widget) return;
  widget = document.createElement("div"); widget.id = "chat-widget";
  widget.innerHTML = `<button type="button" class="chat-launcher" id="chat-launcher" aria-label="Mở chat SponsorFlow" aria-expanded="false" aria-controls="chat-popup"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l-3 2V11.5a10 10 0 1 1 20 0Z"/><path d="M6 10h10M6 14h6"/></svg><span>Hỏi SponsorFlow</span></button>
    <section class="chat-popup" id="chat-popup" role="dialog" aria-modal="false" aria-labelledby="chat-popup-title" hidden><header class="chat-popup-header"><div><strong id="chat-popup-title">SponsorFlow Assistant</strong><small>Tra cứu chứng từ qua MCP</small></div><a href="#/knowledge-chat" class="chat-popup-control" aria-label="Mở chat toàn màn hình" title="Mở toàn màn hình">↗</a><button type="button" class="chat-popup-control" id="chat-popup-close" aria-label="Thu gọn chat" title="Thu gọn">×</button></header><div class="chat-popup-body"></div></section>`;
  document.body.append(widget);
  const launcher = widget.querySelector("#chat-launcher"), popup = widget.querySelector("#chat-popup");
  function toggle(open) {
    if (open && !popup.querySelector(".knowledge-chat")) {
      popup.querySelector(".chat-popup-body").innerHTML = pageKnowledgeChat();
      bindKnowledgeChat(popup.querySelector(".knowledge-chat"));
    }
    popup.hidden = !open;
    launcher.setAttribute("aria-expanded", String(open));
    launcher.setAttribute("aria-label", open ? "Thu gọn chat SponsorFlow" : "Mở chat SponsorFlow");
    if (open) popup.querySelector("#chat-question")?.focus({ preventScroll: true });
    else launcher.focus({ preventScroll: true });
  }
  launcher.onclick = () => toggle(popup.hidden);
  widget.querySelector("#chat-popup-close").onclick = () => toggle(false);
  popup.addEventListener("keydown", (event) => { if (event.key === "Escape") { event.preventDefault(); toggle(false); } });
}
