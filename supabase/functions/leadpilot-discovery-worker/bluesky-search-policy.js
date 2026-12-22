export const BLUESKY_FRESHNESS_WINDOW_DAYS = 21;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Build the public AppView search URL with the same lookback as buyer qualification. */
export function buildBlueskySearchUrl(query, now = Date.now()) {
  const text = String(query || "").trim().slice(0, 300);
  if (!text) throw new Error("Bluesky search query is required");
  const timestamp = Number(now);
  if (!Number.isFinite(timestamp)) throw new Error("Bluesky search clock must be finite");
  const endpoint = new URL("https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts");
  endpoint.searchParams.set("q", text);
  endpoint.searchParams.set("limit", "25");
  endpoint.searchParams.set("sort", "latest");
  endpoint.searchParams.set("since", new Date(timestamp - BLUESKY_FRESHNESS_WINDOW_DAYS * DAY_MS).toISOString());
  return endpoint;
}
