/** Convert a source publication timestamp to a database DATE without inventing crawl dates. */
export function toSignalDate(value, now = Date.now()) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const timestamp = Date.parse(raw);
  if (!Number.isFinite(timestamp) || timestamp > now) return null;
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}