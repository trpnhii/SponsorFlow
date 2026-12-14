import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const defaultDir = fileURLToPath(new URL("../.sponsorflow-local/", import.meta.url));

export const dbPath = process.env.SPONSORFLOW_DB_PATH ||
  (process.env.SPONSORFLOW_GRAPH_PATH?.endsWith(".json")
    ? process.env.SPONSORFLOW_GRAPH_PATH.replace(/graph\.json$/i, "sponsorflow.sqlite")
    : null) ||
  fileURLToPath(new URL("../.sponsorflow-local/sponsorflow.sqlite", import.meta.url));

let db;

export function getDb() {
  if (db) return db;
  mkdirSync(dirname(dbPath), { recursive: true });
  db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS kb_documents (
      id TEXT PRIMARY KEY,
      confirmed_at TEXT NOT NULL,
      filename TEXT,
      invoice_number TEXT,
      vendor TEXT,
      payload TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS demo_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
  return db;
}

export function getMeta(key) {
  return getDb().prepare("SELECT value FROM meta WHERE key = ?").get(key)?.value ?? null;
}

export function setMeta(key, value) {
  getDb().prepare("INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, String(value));
}

export function readStoredDocuments() {
  return getDb().prepare("SELECT payload FROM kb_documents ORDER BY confirmed_at DESC").all().map((row) => JSON.parse(row.payload));
}

export function writeStoredDocuments(documents) {
  const database = getDb();
  database.exec("BEGIN");
  try {
    database.exec("DELETE FROM kb_documents");
    const insert = database.prepare("INSERT INTO kb_documents(id, confirmed_at, filename, invoice_number, vendor, payload) VALUES(?, ?, ?, ?, ?, ?)");
    for (const document of documents) {
      insert.run(
        document.id,
        document.source?.confirmedAt || new Date().toISOString(),
        document.source?.filename || null,
        document.facts?.invoiceNumber || null,
        document.facts?.vendor || null,
        JSON.stringify(document),
      );
    }
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

export function readDemoState() {
  const rows = getDb().prepare("SELECT key, value FROM demo_state").all();
  return Object.fromEntries(rows.map((row) => [row.key, JSON.parse(row.value)]));
}

export function writeDemoState(patch) {
  const database = getDb();
  const now = new Date().toISOString();
  const upsert = database.prepare("INSERT INTO demo_state(key, value, updated_at) VALUES(?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at");
  database.exec("BEGIN");
  try {
    for (const [key, value] of Object.entries(patch)) upsert.run(key, JSON.stringify(value), now);
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
  return readDemoState();
}

export function migrateLegacyGraphJson() {
  const legacy = process.env.SPONSORFLOW_GRAPH_PATH || fileURLToPath(new URL("../.sponsorflow-local/graph.json", import.meta.url));
  if (!existsSync(legacy) || readStoredDocuments().length) return 0;
  try {
    const documents = JSON.parse(readFileSync(legacy, "utf8")).documents;
    if (!Array.isArray(documents) || !documents.length) return 0;
    writeStoredDocuments(documents);
    setMeta("migrated_graph_json", new Date().toISOString());
    return documents.length;
  } catch {
    return 0;
  }
}

export { defaultDir };
