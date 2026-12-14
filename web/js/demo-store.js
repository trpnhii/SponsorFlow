import { apiUrl } from "./graph-connection.js";

const STORAGE = {
  org: "sf_org",
  invites: "sf_invites",
  budgetLines: "sf_budget_lines",
  budgetMeta: "sf_budget_meta",
  funding: "sf_funding",
  reportMeta: "sf_report_meta",
  documentReview: "sf_document_review",
  authenticity: "sf_authenticity_analysis",
  metrics: "sf_metrics",
  projects: "sf_projects",
  validationResolution: "sf_validation_resolution",
};

let pending = {};
let timer = 0;
let available = false;

function writeLocal(state) {
  for (const [key, storageKey] of Object.entries(STORAGE)) {
    if (!(key in state)) continue;
    if (state[key] == null) localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, JSON.stringify(state[key]));
  }
}

export async function hydrateDemoState() {
  try {
    const response = await fetch(apiUrl("/api/demo/state"), { credentials: "omit", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(3000) });
    if (!response.ok) return false;
    const data = await response.json();
    if (data?.state) writeLocal(data.state);
    available = true;
    return true;
  } catch {
    available = false;
    return false;
  }
}

export function persistDemoField(key, value) {
  if (!(key in STORAGE)) return;
  pending[key] = value;
  clearTimeout(timer);
  timer = setTimeout(() => { flushDemoState(); }, 200);
}

export async function flushDemoState() {
  if (!available || !Object.keys(pending).length) return;
  const patch = pending;
  pending = {};
  try {
    const response = await fetch(apiUrl("/api/demo/state"), {
      method: "PUT",
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!response.ok) available = response.status < 500;
  } catch {
    pending = { ...patch, ...pending };
  }
}
