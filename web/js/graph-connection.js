// Public deployment configuration only. Never place an admin key here.
export const FUNNEL_ORIGIN = "https://precision-7670.tailb127f9.ts.net";

export function defaultGraphBackend(hostname = typeof location === "undefined" ? "" : location.hostname) {
  return hostname.endsWith(".github.io") ? FUNNEL_ORIGIN : "";
}

export const DEFAULT_GRAPH_BACKEND = defaultGraphBackend();

export function apiBase(backend = DEFAULT_GRAPH_BACKEND) {
  return backend || "";
}

export function apiUrl(path, backend = DEFAULT_GRAPH_BACKEND) {
  const base = apiBase(backend);
  return base ? `${base}${path}` : `.${path}`;
}

export function backendOrigin(value) {
  if (!value.trim()) return "";
  const url = new URL(value.trim());
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Nhập địa chỉ HTTPS gốc của backend, không có đường dẫn, query hoặc thông tin đăng nhập.");
  }
  return url.origin;
}
