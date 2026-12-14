import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";

export function accessConfig(env = process.env) {
  const frontendOrigin = env.SPONSORFLOW_FRONTEND_ORIGIN || "";
  if (frontendOrigin) {
    const url = new URL(frontendOrigin);
    if (url.protocol !== "https:" || url.origin !== frontendOrigin) {
      throw new Error("SPONSORFLOW_FRONTEND_ORIGIN must be an exact HTTPS origin without a path.");
    }
  }
  const publicOrigin = env.SPONSORFLOW_PUBLIC_ORIGIN || "";
  if (publicOrigin) {
    if (!frontendOrigin) throw new Error("Public mode requires SPONSORFLOW_FRONTEND_ORIGIN.");
    const url = new URL(publicOrigin);
    if (url.protocol !== "https:" || url.origin !== publicOrigin || url.username || url.password) {
      throw new Error("SPONSORFLOW_PUBLIC_ORIGIN must be an exact HTTPS origin, without a trailing slash.");
    }
  }
  const configuredKey = env.SPONSORFLOW_ADMIN_KEY_FILE
    ? readFileSync(env.SPONSORFLOW_ADMIN_KEY_FILE, "utf8").trim()
    : env.SPONSORFLOW_ADMIN_KEY;
  if (publicOrigin && (!configuredKey || configuredKey.length < 32)) {
    throw new Error("Public mode requires an admin secret of at least 32 characters.");
  }
  const host = env.SPONSORFLOW_BIND_HOST || "127.0.0.1";
  if (host !== "127.0.0.1" && !publicOrigin) throw new Error("Non-loopback binding requires public mode.");
  const key = configuredKey || randomBytes(32).toString("hex");
  const configuredReaderKey = env.SPONSORFLOW_READER_KEY_FILE
    ? readFileSync(env.SPONSORFLOW_READER_KEY_FILE, "utf8").trim() : env.SPONSORFLOW_READER_KEY;
  if (configuredReaderKey && (configuredReaderKey === key || configuredReaderKey.length < 32)) {
    throw new Error("Reader key must be distinct from admin and at least 32 characters.");
  }
  return { publicOrigin, frontendOrigin, host, key, generated: !configuredKey,
    readerKey: configuredReaderKey || (!publicOrigin ? randomBytes(32).toString("hex") : null),
    readerGenerated: !configuredReaderKey && !publicOrigin };
}

export function allowedRequest(request, origin, frontendOrigin = "", publicApi = false) {
  if (publicApi) return Boolean(frontendOrigin) && request.headers.host === new URL(origin).host && request.headers.origin === frontendOrigin;
  return request.headers.host === new URL(origin).host &&
    (!request.headers.origin || request.headers.origin === origin || request.headers.origin === frontendOrigin);
}

// Bounded global buckets: no IP map, and forwarding headers cannot reset quotas.
export function tokenBucket(capacity, perMinute, now = Date.now) {
  let tokens = capacity, previous = now();
  return () => {
    const current = now();
    tokens = Math.min(capacity, tokens + Math.max(0, current - previous) * perMinute / 60000);
    previous = current;
    if (tokens < 1) return Math.ceil((1 - tokens) * 60 / perMinute);
    tokens -= 1;
    return 0;
  };
}

export function requestLimits(now = Date.now) {
  const ingress = tokenBucket(60, 120, now);
  const ocr = tokenBucket(2, 10, now);
  const chat = tokenBucket(5, 30, now);
  const mcp = tokenBucket(10, 60, now);
  return {
    ingress,
    operation(path) {
      if (path === "/api/graph/ocr") return ocr();
      if (["/api/graph/chat", "/api/graph/ask"].includes(path)) return chat();
      if (path === "/api/graph/mcp") return mcp();
      return 0;
    },
  };
}

// Global quotas deliberately do not trust client-supplied forwarding headers.
export function accessGuard(key, now = Date.now) {
  let started = now(), failures = 0, calls = 0;
  const expected = Buffer.from(`Bearer ${key}`);
  return (request) => {
    if (now() - started >= 60000) { started = now(); failures = 0; calls = 0; }
    const supplied = Buffer.from(request.headers.authorization || "");
    const valid = supplied.length === expected.length && timingSafeEqual(supplied, expected);
    if (!valid) return ++failures > 30 ? 429 : 401;
    return ++calls > 120 ? 429 : 200;
  };
}
