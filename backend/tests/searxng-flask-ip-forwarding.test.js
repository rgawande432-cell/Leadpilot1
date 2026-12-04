import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const gatewaySource = readFileSync(
  new URL("../../searxng-gateway/auth_app.py", import.meta.url),
  "utf8",
);

test("trusted peer IP is injected by WSGI middleware before Flask hooks", () => {
  const middleware = gatewaySource.indexOf("class TrustedPeerIPMiddleware:");
  const peerRead = gatewaySource.indexOf('peer_ip = environ.get("REMOTE_ADDR")');
  const peerWrite = gatewaySource.indexOf('environ["HTTP_X_REAL_IP"] = str(peer_ip)[:64]');
  const appWrap = gatewaySource.indexOf("app.wsgi_app = TrustedPeerIPMiddleware(app.wsgi_app)");
  const flaskHook = gatewaySource.indexOf("@app.before_request");

  assert.notEqual(middleware, -1, "WSGI middleware must be defined");
  assert.ok(peerRead > middleware, "peer IP must be read inside the middleware");
  assert.ok(peerWrite > peerRead, "trusted peer IP must be injected after reading REMOTE_ADDR");
  assert.ok(appWrap > peerWrite, "middleware must wrap the WSGI app");
  assert.ok(flaskHook > appWrap, "the wrapper must be installed before custom Flask hooks");
  assert.doesNotMatch(
    gatewaySource,
    /environ\["HTTP_X_REAL_IP"\]\s*=\s*request\.headers\.get\(["']X-(?:Real-IP|Forwarded-For)/i,
    "caller-supplied forwarding headers must not be used as the trusted peer IP",
  );
});

test("proxy diagnostics expose only header-presence booleans behind bearer auth", () => {
  assert.match(gatewaySource, /request\.path not in \("\/search", "\/diagnostics\/headers"\)/);
  assert.match(gatewaySource, /if request\.path == "\/diagnostics\/headers":/);
  assert.match(gatewaySource, /"incoming_x_forwarded_for_present": bool\(request\.environ\.get\("urbanleads\.incoming_x_forwarded_for"\)\)/);
  assert.match(gatewaySource, /"incoming_x_real_ip_present": bool\(request\.environ\.get\("urbanleads\.incoming_x_real_ip"\)\)/);
  assert.doesNotMatch(gatewaySource, /"(?:remote_addr|x_forwarded_for|x_real_ip)"\s*:\s*str\(/i);
});
