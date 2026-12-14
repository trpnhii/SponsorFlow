import { fileURLToPath } from "node:url";
import { dbPath, getDb, migrateLegacyGraphJson, readStoredDocuments, writeStoredDocuments } from "./db.mjs";
import { assembleDocument, hash, invoiceFields, normalize } from "./document.mjs";
import { seedKnowledgeIfEmpty } from "./seed.mjs";

export { hash, invoiceFields, normalize };
export const storePath = dbPath;
export const legacyGraphPath = process.env.SPONSORFLOW_GRAPH_PATH ||
  fileURLToPath(new URL("../.sponsorflow-local/graph.json", import.meta.url));

let ready = false;
function ensureStore() {
  if (ready) return;
  migrateLegacyGraphJson();
  seedKnowledgeIfEmpty();
  ready = true;
}

export function readDocuments() {
  ensureStore();
  return readStoredDocuments();
}

export function documentCount() {
  ensureStore();
  return getDb().prepare("SELECT COUNT(*) AS n FROM kb_documents").get().n;
}

export function writeDocuments(documents) {
  ensureStore();
  writeStoredDocuments(documents);
  return documents;
}

export function saveDocument(draft, values) {
  const document = assembleDocument(draft, values);
  const documents = [document, ...readDocuments().filter((other) => other.id !== document.id)];
  writeStoredDocuments(documents);
  return document;
}

export function searchDocuments(query = "") {
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  return readDocuments().filter(({ id, source, facts }) => {
    const haystack = normalize([id, source.filename, ...Object.values(facts)].filter((v) => v !== null).join(" "));
    return terms.every((term) => haystack.includes(term));
  }).slice(0, 20).map(({ id, source, facts }) => ({ id, source, facts }));
}

export function knowledgeSnapshot() {
  const documents = readDocuments();
  const nodes = new Map();
  const edges = [];
  for (const document of documents) {
    for (const node of document.nodes) {
      if (!nodes.has(node.id)) nodes.set(node.id, { ...node, documentIds: [] });
      nodes.get(node.id).documentIds.push(document.id);
    }
    for (const edge of document.edges) edges.push({ ...edge, documentId: document.id });
  }
  return { documents, nodes: [...nodes.values()], edges,
    counts: { documents: documents.length, nodes: nodes.size, edges: edges.length },
    updatedAt: documents.reduce((latest, doc) => doc.source.confirmedAt > latest ? doc.source.confirmedAt : latest, "") || null };
}
