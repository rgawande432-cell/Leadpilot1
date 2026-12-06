import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const gatewaySource = readFileSync(
  new URL("../../searxng-gateway/auth_app.py", import.meta.url),
  "utf8",
);

test("validated Cloudflare client IP is injected before Flask hooks", () => {
  const middleware = gatewaySource.indexOf("class TrustedPeerIPMiddleware:");
  const cfRead = gatewaySource.indexOf('raw_cf_ip = (environ.get("HTTP_CF_CONNECTING_IP") or "").strip()');
  const validate = gatewaySource.indexOf("ipaddress.ip_address(raw_cf_ip)");
  const fallback = gatewaySource.indexOf('peer_ip = environ.get("REMOTE_ADDR")', validate);
  const stripForwardedFor = gatewaySource.indexOf('environ.pop("HTTP_X_FORWARDED_FOR", None)');
  const peerWrite = gatewaySource.indexOf('environ["HTTP_X_REAL_IP"] = trusted_ip');
  const remoteWrite = gatewaySource.indexOf('environ["REMOTE_ADDR"] = trusted_ip');
  const appWrap = gatewaySource.indexOf("app.wsgi_app = TrustedPeerIPMiddleware(app.wsgi_app)");
  const flaskHook = gatewaySource.indexOf("@app.before_request");

  assert.ok(middleware >= 0 && cfRead > middleware);
  assert.ok(validate > cfRead, "Cloudflare's edge-provided client IP must be validated");
  assert.ok(fallback > validate, "invalid/missing Cloudflare IP must fall back to socket peer");
  assert.ok(stripForwardedFor > fallback, "caller-supplied X-Forwarded-For must be removed");
  assert.ok(remoteWrite > stripForwardedFor && peerWrite > remoteWrite, "REMOTE_ADDR and X-Real-IP must use validated data");
  assert.ok(appWrap > peerWrite && flaskHook > appWrap, "middleware must run before Flask/SearXNG hooks");
  assert.match(gatewaySource, /import ipaddress/);
  assert.doesNotMatch(
    gatewaySource,
    /peer_ip\s*=\s*environ\.get\(["']HTTP_X_(?:REAL_IP|FORWARDED_FOR)["']\)/,
    "caller-controlled forwarding headers must never be the trust source",
  );
});

test("diagnostics expose only header-presence and trusted-source booleans", () => {
  assert.match(gatewaySource, /request\.path not in \(["']\/search["'], ["']\/diagnostics\/headers["']\)/);
  assert.match(gatewaySource, /"incoming_cf_connecting_ip_present": bool\(request\.environ\.get\("urbanleads\.incoming_cf_connecting_ip"\)\)/);
  assert.match(gatewaySource, /"trusted_cf_connecting_ip_used": bool\(request\.environ\.get\("urbanleads\.trusted_cf_connecting_ip"\)\)/);
  assert.match(gatewaySource, /"incoming_x_forwarded_for_present": bool\(request\.environ\.get\("urbanleads\.incoming_x_forwarded_for"\)\)/);
  assert.doesNotMatch(gatewaySource, /"(?:remote_addr|cf_connecting_ip|x_forwarded_for|x_real_ip)"\s*:\s*str\(/i);
});
