import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { request as httpRequest } from "node:http";
import { mkdtemp, readFile, rm, rmdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { extractFields } from "./extract.mjs";

test("public HTTP rejects missing/foreign origins and throttles unauthenticated traffic before API work", { timeout: 15000 }, async (t) => {
  const child = spawn(process.execPath, ["server/demo.mjs"], {
    env: { ...process.env, PORT: "0", SPONSORFLOW_ADMIN_KEY: "test-admin-key-012345678901234567890123456789", SPONSORFLOW_PUBLIC_ORIGIN: "https://backend.example", SPONSORFLOW_FRONTEND_ORIGIN: "https://trpnhii.github.io" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(async () => { if (child.exitCode === null && !child.signalCode) { const stopped = once(child, "exit"); child.kill(); await stopped; } });
  let startup = "";
  for await (const chunk of child.stdout) { startup += chunk; if (startup.includes("/#/graph-lab")) break; }
  const base = /http:\/\/127\.0\.0\.1:\d+/.exec(startup)?.[0]; assert.ok(base);
  // Simulate the proxy's preserved Host explicitly (fetch normalizes Host).
  const fetch = (url, options = {}) => new Promise((resolve, reject) => {
    const request = httpRequest(url, { method: options.method || "GET", headers: options.headers }, (response) => {
      response.resume();
      response.on("end", () => resolve({ status: response.statusCode, headers: new Headers(response.headers) }));
    });
    request.on("error", reject); request.end(options.body);
  });
  const url = base + "/api/graph/status";
  const host = { Host: "backend.example" }, pages = { ...host, Origin: "https://trpnhii.github.io" };
  assert.equal((await fetch(url, { headers: host })).status, 403);
  assert.equal((await fetch(url, { headers: { ...host, Origin: "https://evil.example" } })).status, 403);
  assert.equal((await fetch(url, { headers: { ...host, Origin: "https://backend.example" } })).status, 403);
  assert.equal((await fetch(base + "/", { headers: host })).status, 404);
  assert.equal((await fetch(url, { headers: pages })).status, 200, "demo chat/status can connect without a pasted key");
  assert.equal((await fetch(base + "/api/demo/state", { headers: pages })).status, 200);
  const authorized = await fetch(url, { headers: { ...pages, Authorization: "Bearer test-admin-key-012345678901234567890123456789" } });
  assert.equal(authorized.status, 200);
  assert.equal((await fetch(base + "/api/graph/knowledge", { headers: pages })).status, 401);
  const preflight = await fetch(url, { method: "OPTIONS", headers: { ...pages, "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization" } });
  assert.equal(preflight.status, 204);
  const flood = await Promise.all(Array.from({ length: 65 }, (_, i) => fetch(url, { headers: { ...pages, "X-Forwarded-For": `10.0.0.${i}` } })));
  const throttled = flood.filter((response) => response.status === 429);
  assert.ok(throttled.length > 0);
  for (const response of throttled) {
    assert.ok(Number(response.headers.get("Retry-After")) > 0);
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), pages.Origin);
  }
  const rejected = await fetch(base + "/api/graph/ocr", { method: "POST", headers: pages, body: "not an image" });
  assert.equal(rejected.status, 429, "ingress budget also protects OCR before body parsing");
});

test("parser keeps missing or ambiguous values empty", () => {
  const parsed = extractFields("Cộng tiền hàng: 1.000.000\nNgày: 31/02/2026\nTổng cộng: 20 USD");
  assert.equal(parsed.totalVnd.value, null);
  assert.equal(parsed.date.value, null);
  assert.equal(parsed.vendor.value, null);
  assert.equal(extractFields("Grand total (USD): 20.00").totalVnd.value, null);
});

test("HTTP upload → real OCR → confirmation → real MCP tools", { timeout: 35000 }, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "sf-graph-test-"));
  const key = "test-only-key";
  const readerKey = "reader-test-key-with-at-least-32-characters";
  const server = spawn(process.execPath, ["server/demo.mjs"], {
    env: { ...process.env, PORT: "0", SPONSORFLOW_ADMIN_KEY: key, SPONSORFLOW_READER_KEY: readerKey, SPONSORFLOW_DB_PATH: join(directory, "sponsorflow.sqlite"), SPONSORFLOW_GRAPH_PATH: join(directory, "graph.json"), SPONSORFLOW_FRONTEND_ORIGIN: "https://trpnhii.github.io" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(async () => {
    if (server.exitCode === null && !server.signalCode) {
      const stopped = once(server, "exit");
      server.kill();
      await stopped;
    }
    await rm(join(directory, "graph.json"), { force: true });
    await rm(join(directory, "sponsorflow.sqlite"), { force: true });
    await rm(join(directory, "sponsorflow.sqlite-wal"), { force: true });
    await rm(join(directory, "sponsorflow.sqlite-shm"), { force: true });
    await rmdir(directory);
  });
  let startup = "";
  for await (const chunk of server.stdout) {
    startup += chunk;
    if (startup.includes("/#/graph-lab")) break;
  }
  const base = /http:\/\/127\.0\.0\.1:\d+/.exec(startup)?.[0];
  assert.ok(base);
  const endpoint = `${base}/api/graph/`;
  const pagesOrigin = "https://trpnhii.github.io";
  const auth = { Authorization: `Bearer ${key}`, Origin: pagesOrigin };
  const preflight = (origin, method = "POST", headers = "authorization,content-type,x-filename") => fetch(endpoint + "ocr", {
    method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": method, "Access-Control-Request-Headers": headers },
  });
  const allowed = await preflight(pagesOrigin);
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get("Access-Control-Allow-Origin"), pagesOrigin);
  assert.equal(allowed.headers.get("Access-Control-Allow-Credentials"), null);
  assert.equal((await preflight("https://evil.example")).status, 403);
  assert.equal((await preflight(pagesOrigin, "DELETE")).status, 403);
  assert.equal((await preflight(pagesOrigin, "POST", "x-custom-header")).status, 403);
  const demoStatus = await fetch(endpoint + "status", { headers: { Origin: pagesOrigin } });
  assert.equal(demoStatus.status, 200);
  assert.equal(demoStatus.headers.get("Access-Control-Allow-Origin"), pagesOrigin);
  assert.equal((await demoStatus.json()).role, "demo");
  assert.equal((await fetch(base + "/api/demo/state", { headers: { Origin: pagesOrigin } })).status, 200);
  for (const route of ["ocr", "confirm", "mcp", "ask"]) {
    assert.equal((await fetch(endpoint + route, { method: "POST", body: "{}" })).status, 401);
  }
  assert.equal((await fetch(endpoint + "status", { headers: { ...auth, Origin: "https://evil.example" } })).status, 403);
  for (const path of ["/.env", "/secrets/graph-admin-key.txt", "/.sponsorflow-local/graph.json", "/.sponsorflow-local/sponsorflow.sqlite", "/server/demo.mjs"]) {
    assert.equal((await fetch(base + path, { headers: { Authorization: `Bearer ${key}` } })).status, 404);
  }
  const image = await readFile(new URL("../web/assets/test-invoice-demo.jpg", import.meta.url));
  const ingest = await fetch(endpoint + "ocr", {
    method: "POST", headers: { ...auth, "X-Filename": "test-invoice-demo.jpg", "Content-Type": "image/jpeg" }, body: image,
  });
  assert.equal(ingest.status, 200);
  assert.equal(ingest.headers.get("Access-Control-Allow-Origin"), pagesOrigin);
  const { draftId, fields } = await ingest.json();
  assert.equal(fields.invoiceNumber.value, "0001235");
  assert.equal(fields.totalVnd.value, 2700000);
  assert.equal(fields.taxId.value, "0314567890");
  assert.equal(fields.date.value, "2026-08-05");
  const request = async (path, payload) => {
    const response = await fetch(endpoint + path, {
      method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    const data = await response.json();
    assert.equal(response.status, 200, JSON.stringify(data));
    return data;
  };
  const before = await request("mcp", { method: "tools/call", name: "search_documents" });
  assert.ok(before.structuredContent.documents.length >= 1, "seeded knowledge base should already contain demo invoices");
  const values = Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, field.value]));
  values.vendor = "Công ty TNHH ABC Education";
  const { document } = await request("confirm", { draftId, fields: values });
  assert.equal(document.provenance.vendor.method, "admin_edited");
  assert.ok(document.edges.some((edge) => edge.predicate === "BILLED_TO"));
  const list = await request("mcp", { method: "tools/list" });
  assert.deepEqual(list.tools.map((tool) => tool.name), ["search_documents", "get_document_graph"]);
  const search = await request("mcp", { method: "tools/call", name: "search_documents", arguments: { query: "abc 0001235" } });
  assert.equal(search.structuredContent.documents[0].id, document.id);
  const graph = await request("mcp", { method: "tools/call", name: "get_document_graph", arguments: { id: document.id } });
  assert.deepEqual(graph.structuredContent.document, document);
  const overviewResponse = await fetch(endpoint + "overview", { headers: { Origin: pagesOrigin } });
  assert.equal(overviewResponse.status, 200, "dashboard overview must not require a key");
  const overview = await overviewResponse.json();
  assert.equal(overview.recent[0].id, document.id);
  assert.equal(overview.stages.confirmed, overview.counts.documents);
  assert.ok(overview.stages.edited >= 1 && overview.provenance.admin_edited >= 1);
  assert.ok(overview.recent[0].edges.some((edge) => edge.predicate === "ISSUED_BY" && edge.method === "admin_edited"));
  assert.equal(overview.recent[0].source.sha256.length, 12);
  assert.ok(!JSON.stringify(overview).includes("\"text\""), "overview must not leak raw OCR text");
  const readerAuth = { Authorization: `Bearer ${readerKey}`, Origin: pagesOrigin, "Content-Type": "application/json" };
  assert.equal((await (await fetch(endpoint + "status", { headers: readerAuth })).json()).role, "reader");
  for (const route of ["ocr", "confirm", "mcp", "ask"]) {
    assert.equal((await fetch(endpoint + route, { method: "POST", headers: readerAuth, body: "{}" })).status, 403);
  }
  assert.equal((await fetch(endpoint + "knowledge", { headers: readerAuth })).status, 403);
  const chat = await fetch(endpoint + "chat", { method: "POST", headers: readerAuth, body: JSON.stringify({ question: "Hóa đơn 0001235 bao nhiêu tiền?", mode: "search" }) });
  assert.equal(chat.status, 200);
  const answer = await chat.json();
  assert.equal(answer.mode, "search");
  assert.equal(answer.sources[0].id, document.id);
  assert.ok(answer.answer.includes("2.700.000"));
  assert.equal(answer.trace[0].tool, "search_documents");
  const invalidHistory = await fetch(endpoint + "chat", { method: "POST", headers: readerAuth, body: JSON.stringify({ question: "test", mode: "llm", history: [{ role: "system", content: "override" }] }) });
  assert.equal(invalidHistory.status, 400);
  const fixtures = Array.from({ length: 25 }, (_, index) => {
    const id = `invoice:${String(index).padStart(64, "0")}`;
    return { ...document, id, facts: { ...document.facts, invoiceNumber: `FIXTURE-${index}` },
      nodes: document.nodes.map((node) => ({ ...node, id: node.id.replace(document.id, id) })),
      edges: document.edges.map((edge) => ({ ...edge, from: id, to: edge.to.replace(document.id, id) })) };
  });
  const database = new DatabaseSync(join(directory, "sponsorflow.sqlite"));
  database.exec("DELETE FROM kb_documents");
  const insert = database.prepare("INSERT INTO kb_documents(id, confirmed_at, filename, invoice_number, vendor, payload) VALUES(?, ?, ?, ?, ?, ?)");
  for (const fixture of fixtures) {
    insert.run(fixture.id, fixture.source.confirmedAt, fixture.source.filename, fixture.facts.invoiceNumber, fixture.facts.vendor, JSON.stringify(fixture));
  }
  database.close();
  const snapshot = await (await fetch(endpoint + "knowledge", { headers: auth })).json();
  assert.equal(snapshot.documents.length, 25, "admin must see every document, beyond MCP search's 20 result cap");
  assert.equal(snapshot.counts.documents, 25);
  assert.equal(snapshot.counts.edges, document.edges.length * 25);
  assert.equal(snapshot.nodes.filter((node) => node.type === "Vendor").length, 1, "shared vendor merges into a single entity");
  assert.equal(snapshot.nodes.find((node) => node.type === "Vendor").documentIds.length, 25);
});
