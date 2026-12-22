export const BLUESKY_FRESHNESS_WINDOW_DAYS = 21;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Build the public AppView search URL with the same lookback as buyer qualification. */
export function buildBlueskySearchUrl(query, now = Date.now(), host = "https://public.api.bsky.app") {
  const text = String(query || "").trim().slice(0, 300);
  if (!text) throw new Error("Bluesky search query is required");
  const timestamp = Number(now);
  if (!Number.isFinite(timestamp)) throw new Error("Bluesky search clock must be finite");
  const allowedHosts = new Set(["https://public.api.bsky.app", "https://api.bsky.app"]);
  if (!allowedHosts.has(String(host))) throw new Error("Unsupported Bluesky public API host");
  const endpoint = new URL("/xrpc/app.bsky.feed.searchPosts", host);
  endpoint.searchParams.set("q", text);
  endpoint.searchParams.set("limit", "25");
  endpoint.searchParams.set("sort", "latest");
  endpoint.searchParams.set("since", new Date(timestamp - BLUESKY_FRESHNESS_WINDOW_DAYS * DAY_MS).toISOString());
  return endpoint;
}


const rotate = (values, seed) => {
  const list = [...new Set((Array.isArray(values) ? values : []).map(value => String(value || "").trim()).filter(Boolean))];
  if (!list.length) return [];
  const offset = ((Math.floor(Number(seed) || 0) % list.length) + list.length) % list.length;
  return [...list.slice(offset), ...list.slice(0, offset)];
};

/** Reserve part of the bounded Bluesky request budget for explicit category-specific buyer phrases. */
export function selectBlueskyQueryMix(primaryQueries, recallQueries, seed = 0, limit = 6, recallSlots = 3) {
  const max = Math.max(1, Math.min(6, Math.floor(Number(limit) || 6)));
  const recallCount = Math.max(0, Math.min(max, Math.floor(Number(recallSlots) || 0)));
  const recall = rotate(recallQueries, seed).slice(0, recallCount);
  const primary = rotate(primaryQueries, seed).filter(query => !recall.includes(query));
  const selected = [...recall, ...primary].slice(0, max);
  if (selected.length < max) {
    const remaining = rotate(recallQueries, seed + recall.length).filter(query => !selected.includes(query));
    selected.push(...remaining.slice(0, max - selected.length));
  }
  return selected;
}
