import test from "node:test";
import assert from "node:assert/strict";
import { accessConfig, accessGuard, allowedRequest, requestLimits } from "./access.mjs";
import { backendOrigin, defaultGraphBackend, FUNNEL_ORIGIN } from "../web/js/graph-connection.js";

test("frontend backend URL accepts only explicit HTTPS origins", () => {
  assert.equal(backendOrigin(""), "");
  assert.equal(backendOrigin(" https://demo.example/ "), "https://demo.example");
  assert.equal(defaultGraphBackend("trpnhii.github.io"), FUNNEL_ORIGIN);
  assert.equal(defaultGraphBackend("127.0.0.1"), "");
  assert.equal(defaultGraphBackend("localhost"), "");
  for (const value of ["http://demo.example", "https://user:pass@demo.example", "https://demo.example/api", "https://demo.example?key=secret", "https://demo.example/#key"]) {
    assert.throws(() => backendOrigin(value));
  }
  assert.throws(() => accessConfig({ SPONSORFLOW_FRONTEND_ORIGIN: "https://trpnhii.github.io/SponsorFlow/" }));
  assert.throws(() => accessConfig({ SPONSORFLOW_FRONTEND_ORIGIN: "*" }));
});

test("public configuration fails closed without a strong configured key and HTTPS origin", () => {
  assert.throws(() => accessConfig({ SPONSORFLOW_PUBLIC_ORIGIN: "https://demo.example" }));
  assert.throws(() => accessConfig({ SPONSORFLOW_BIND_HOST: "0.0.0.0" }));
  for (const origin of ["http://demo.example", "https://demo.example/", "https://user:pass@demo.example"]) {
    assert.throws(() => accessConfig({ SPONSORFLOW_PUBLIC_ORIGIN: origin, SPONSORFLOW_ADMIN_KEY: "a".repeat(64) }));
  }
  assert.equal(accessConfig({ SPONSORFLOW_PUBLIC_ORIGIN: "https://demo.example", SPONSORFLOW_FRONTEND_ORIGIN: "https://trpnhii.github.io", SPONSORFLOW_ADMIN_KEY: "a".repeat(64) }).generated, false);
  assert.throws(() => accessConfig({ SPONSORFLOW_PUBLIC_ORIGIN: "https://demo.example", SPONSORFLOW_ADMIN_KEY: "a".repeat(64) }));
});

test("public API requires exact Pages Origin even with a valid Host; missing or backend Origin is rejected", () => {
  const origin = "https://backend.example", frontend = "https://trpnhii.github.io";
  for (const value of [undefined, "null", origin, "https://evil.example", frontend + ".evil.example", frontend + "/SponsorFlow/"]) {
    assert.equal(allowedRequest({ headers: { host: "backend.example", origin: value, "x-forwarded-for": "1.2.3.4", "x-forwarded-host": "backend.example" } }, origin, frontend, true), false);
  }
  assert.equal(allowedRequest({ headers: { host: "backend.example", origin: frontend } }, origin, frontend, true), true);
});

test("global ingress and expensive operations throttle bursts and refill without unbounded IP state", () => {
  let now = 0;
  const limits = requestLimits(() => now);
  for (let i = 0; i < 60; i++) assert.equal(limits.ingress(), 0);
  assert.equal(limits.ingress(), 1);
  assert.equal(limits.operation("/api/graph/ocr"), 0);
  assert.equal(limits.operation("/api/graph/ocr"), 0);
  assert.equal(limits.operation("/api/graph/ocr"), 6);
  for (let i = 0; i < 5; i++) assert.equal(limits.operation("/api/graph/chat"), 0);
  assert.equal(limits.operation("/api/graph/ask"), 2, "ask and chat share a quota");
  now = 6000;
  assert.equal(limits.ingress(), 0);
  assert.equal(limits.operation("/api/graph/ocr"), 0);
  assert.equal(limits.operation("/api/graph/ocr"), 6);
  assert.equal(limits.operation("/api/graph/chat"), 0);
});

test("proxy access checks exact Host and Origin, ignoring spoofed forwarding headers", () => {
  const origin = "https://demo.example";
  assert.ok(allowedRequest({ headers: { host: "demo.example", origin } }, origin));
  assert.ok(allowedRequest({ headers: { host: "demo.example" } }, origin));
  assert.equal(allowedRequest({ headers: { host: "evil.example", "x-forwarded-host": "demo.example" } }, origin), false);
  assert.equal(allowedRequest({ headers: { host: "demo.example", origin: "https://evil.example" } }, origin), false);
});

test("invalid requests are throttled, valid users retain access, quotas reset", () => {
  let now = 0;
  const guard = accessGuard("test-secret", () => now);
  const invalid = { headers: {} }, valid = { headers: { authorization: "Bearer test-secret" } };
  for (let i = 0; i < 30; i++) assert.equal(guard(invalid), 401);
  assert.equal(guard(invalid), 429);
  for (let i = 0; i < 120; i++) assert.equal(guard(valid), 200);
  assert.equal(guard(valid), 429);
  now = 60000;
  assert.equal(guard(valid), 200);
  assert.equal(guard(invalid), 401);
});
