import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const gatewaySource = readFileSync(
  new URL("../../searxng-gateway/auth_app.py", import.meta.url),
  "utf8",
);
const limiterSource = readFileSync(
  new URL("../../searxng-gateway/rate_limit.py", import.meta.url),
  "utf8",
);

test("direct-origin middleware ignores all caller-supplied forwarding headers", () => {
  assert.match(gatewaySource, /raw_peer_ip = \(environ\.get\("REMOTE_ADDR"\) or ""\)\.strip\(\)/);
  assert.match(gatewaySource, /ipaddress\.ip_address\(raw_peer_ip\)/);
  assert.match(gatewaySource, /environ\.pop\("HTTP_X_FORWARDED_FOR", None\)/);
  assert.match(gatewaySource, /environ\.pop\("HTTP_CF_CONNECTING_IP", None\)/);
  assert.match(gatewaySource, /environ\["HTTP_X_REAL_IP"\] = peer_ip/);
  assert.match(gatewaySource, /environ\["REMOTE_ADDR"\] = peer_ip/);
  assert.match(gatewaySource, /environ\["urbanleads\.trusted_cf_connecting_ip"\] = False/);
  assert.doesNotMatch(gatewaySource, /ipaddress\.ip_address\(raw_cf_ip\)/);
  assert.doesNotMatch(gatewaySource, /peer_ip\s*=\s*environ\.get\(["']HTTP_(?:CF_CONNECTING_IP|X_REAL_IP|X_FORWARDED_FOR)["']\)/);
});

test("invalid socket peer fails closed for peer identity", () => {
  assert.match(gatewaySource, /except ValueError:\s+peer_ip = ""/);
  assert.match(gatewaySource, /environ\["REMOTE_ADDR"\] = ""/);
  assert.match(gatewaySource, /environ\.pop\("HTTP_X_REAL_IP", None\)/);
  assert.match(gatewaySource, /environ\["urbanleads\.rate_limit_peer"\] = peer_ip or "unknown"/);
});

test("rate limiter atomically enforces global and per-peer windows", () => {
  assert.match(limiterSource, /class SlidingWindowRateLimiter/);
  assert.match(limiterSource, /self\._lock = threading\.Lock\(\)/);
  assert.match(limiterSource, /with self\._lock:/);
  assert.match(limiterSource, /len\(self\._global\) >= self\.max_requests/);
  assert.match(limiterSource, /len\(peer_requests\) >= self\.max_requests/);
  assert.match(limiterSource, /self\._global\.append\(current\)/);
  assert.match(limiterSource, /self\._by_peer\[key\]\.append\(current\)/);
});

test("multiple instances are explicitly documented as independent", () => {
  assert.match(limiterSource, /Instances do not coordinate with one another/);
  assert.match(gatewaySource, /rate_limiter\.consume\(/);
});
