/** Convert a source publication timestamp to a database DATE without inventing crawl dates. */
export function toSignalDate(value, now = Date.now()) {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw) return null;
  const datePart = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/);
  if (datePart) {
    const year = Number(datePart[1]), month = Number(datePart[2]), day = Number(datePart[3]);
    const calendar = new Date(Date.UTC(year, month - 1, day));
    if (calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day) return null;
  }
  const timestamp = Date.parse(raw);
  if (!Number.isFinite(timestamp) || timestamp > now) return null;
  return new Date(timestamp).toISOString().slice(0, 10);
}