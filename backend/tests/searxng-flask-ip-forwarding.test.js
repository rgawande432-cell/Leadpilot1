import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const gatewaySource = readFileSync(
  new URL("../../searxng-gateway/auth_app.py", import.meta.url),
  "utf8",
);

test("SearXNG Flask gateway forwards the trusted socket peer IP", () => {
  const peerIpRead = gatewaySource.indexOf("peer_ip = request.remote_addr");
  const peerIpWrite = gatewaySource.indexOf(
    'request.environ["HTTP_X_REAL_IP"] = str(peer_ip)[:64]',
  );

  assert.notEqual(peerIpRead, -1, "peer address must come from the request socket");
  assert.notEqual(peerIpWrite, -1, "SearXNG must receive HTTP_X_REAL_IP");
  assert.ok(peerIpWrite > peerIpRead, "the trusted peer address must be written after it is read");
  assert.doesNotMatch(
    gatewaySource,
    /request\.headers\.get\(["']X-(?:Real-IP|Forwarded-For)/i,
    "caller-supplied forwarding headers must not be trusted",
  );
});
