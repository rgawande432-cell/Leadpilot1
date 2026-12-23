import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const gatewaySource = readFileSync(
  new URL("../../searxng-gateway/auth_app.py", import.meta.url),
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

test("rate limiting enforces atomic global and per-peer sliding windows", () => {
  assert.match(gatewaySource, /rate_limit_lock = threading\.Lock\(\)/);
  assert.match(gatewaySource, /requests_by_peer = defaultdict\(deque\)/);
  assert.match(gatewaySource, /with rate_limit_lock:/);
  assert.match(gatewaySource, /len\(recent_requests\) >= MAX_REQUESTS_PER_WINDOW/);
  assert.match(gatewaySource, /len\(peer_requests\) >= MAX_REQUESTS_PER_WINDOW/);
  assert.match(gatewaySource, /recent_requests\.append\(current\)/);
  assert.match(gatewaySource, /requests_by_peer\[key\]\.append\(current\)/);
});

test("rate limit is explicitly process-local; no false multi-instance guarantee", () => {
  assert.match(gatewaySource, /process-local caps/);
  assert.match(gatewaySource, /public Render reverse proxy may make all visitors share one peer IP/);
  assert.match(gatewaySource, /do not recover end-user IPs from unverified request headers/);
});

test("diagnostics expose presence booleans, never raw client IPs", () => {
  assert.match(gatewaySource, /"incoming_cf_connecting_ip_present": bool\(request\.environ\.get\("urbanleads\.incoming_cf_connecting_ip"\)\)/);
  assert.match(gatewaySource, /"trusted_cf_connecting_ip_used": False/);
  assert.doesNotMatch(gatewaySource, /"(?:remote_addr|cf_connecting_ip|x_forwarded_for|x_real_ip)"\s*:\s*str\(/i);
});
