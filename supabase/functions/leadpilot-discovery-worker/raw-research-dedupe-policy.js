import { isSafeRawSearchUrl } from "./raw-search-policy.js";
import { resolveSourcePublicationDate } from "./source-publication-date-policy.js";

export function deduplicateRawResearchResults(items = [], limit = 100) {
  const unique = new Map();
  for (const item of Array.isArray(items) ? items : []) {
    try {
      const url = new URL(String(item?.url || "").trim());
      if (!isSafeRawSearchUrl(url.href)) continue;
      url.hash = "";
      const host = url.hostname.toLowerCase().replace(/^www\./, "");
      if (host === "facebook.com" || host.endsWith(".facebook.com") || host === "instagram.com" || host.endsWith(".instagram.com")) continue;
      url.hostname = host;
      const normalizedUrl = url.href;
      const prior = unique.get(normalizedUrl);
      if (!prior) {
        unique.set(normalizedUrl, {...item,url:normalizedUrl,domain:host});
        continue;
      }
      const itemWins = String(item.description || "").length > String(prior.description || "").length;
      const winner = itemWins ? item : prior;
      const other = itemWins ? prior : item;
      const date = resolveSourcePublicationDate(winner) || resolveSourcePublicationDate(other);
      unique.set(normalizedUrl,{...winner,url:normalizedUrl,domain:host,...(date?{date}:{})});
    } catch {}
  }
  return [...unique.values()].slice(0, Math.max(0, Math.min(1000, Number(limit)||0)));
}
