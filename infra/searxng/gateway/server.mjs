import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";

function bearerMatches(header, expected) {
  if (typeof header !== "string" || !header.startsWith("Bearer ")) return false;
  const supplied = Buffer.from(header.slice(7));
  const secret = Buffer.from(expected);
  return supplied.length === secret.length && timingSafeEqual(supplied, secret);
}

export function createGatewayServer({
  env = process.env,
  fetchImpl = fetch,
  now = () => Date.now(),
} = {}) {
  const token = String(env.ACCESS_TOKEN || "");
  const upstream = String(env.SEARXNG_INTERNAL_URL || "http://searxng:8080").replace(/\/$/, "");
  const timeoutMs = Math.max(1000, Math.min(20000, Number(env.UPSTREAM_TIMEOUT_MS || 10000)));
  const maxPerMinute = Math.max(1, Math.min(120, Number(env.MAX_REQUESTS_PER_MINUTE || 40)));
  const requestTimes = [];

  const server = http.createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
      });
      res.end(JSON.stringify(body));
    };

    if (req.method === "GET" && req.url === "/healthz") {
      try {
        const response = await fetchImpl(upstream + "/healthz", {
          signal: AbortSignal.timeout(timeoutMs),
          headers: { accept: "text/plain" },
        });
        return send(response.ok ? 200 : 503, { ok: response.ok });
      } catch {
        return send(503, { ok: false });
      }
    }

    if (req.method !== "GET" || !["/search", "/search/"].includes(new URL(req.url || "/", "http://gateway.local").pathname)) {
      return send(404, { error: "Not found" });
    }

    if (token.length < 32 || !bearerMatches(req.headers.authorization, token)) {
      return send(401, { error: "Unauthorized" });
    }

    const current = now();
    while (requestTimes.length && requestTimes[0] <= current - 60_000) requestTimes.shift();
    if (requestTimes.length >= maxPerMinute) {
      return send(429, { error: "Rate limit exceeded" });
    }
    requestTimes.push(current);

    const incoming = new URL(req.url || "/", "http://gateway.local");
    const query = String(incoming.searchParams.get("q") || "").trim();
    if (!query || query.length > 500) {
      return send(400, { error: "A query between 1 and 500 characters is required" });
    }

    const target = new URL("/search", upstream);
    target.searchParams.set("q", query);
    target.searchParams.set("format", "json");
    target.searchParams.set("categories", "general");
    target.searchParams.set("safesearch", "2");
    target.searchParams.set("language", "all");

    try {
      const response = await fetchImpl(target, {
        method: "GET",
        headers: { accept: "application/json", "user-agent": "UrbanLeads-Private-Search-Gateway/1.0", "x-real-ip": String(req.socket.remoteAddress || "127.0.0.1").slice(0, 64) },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) return send(response.status === 429 ? 503 : 502, { error: "Search provider unavailable" });
      const payload = await response.json();
      if (!Array.isArray(payload?.results)) return send(502, { error: "Invalid search provider response" });
      return send(200, { results: payload.results.slice(0, 20) });
    } catch {
      return send(504, { error: "Search provider timeout or network error" });
    }
  });

  return server;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const token = String(process.env.ACCESS_TOKEN || "");
  if (token.length < 32) {
    process.stderr.write("ACCESS_TOKEN must contain at least 32 characters.\n");
    process.exit(1);
  }
  const port = Number(process.env.PORT || 8080);
  createGatewayServer().listen(port, "0.0.0.0", () => {
    process.stdout.write("UrbanLeads authenticated SearXNG gateway listening on " + port + "\n");
  });
}
