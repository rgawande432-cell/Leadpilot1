/**
 * Enforce the host/path constraints embedded in a web search query.
 * Search engines may ignore site:/inurl: operators; candidates must not.
 */
export function matchesSearchQueryTarget(query, value) {
  let url;
  try {
    url = new URL(String(value || ""));
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;

  const text = String(query || "");
  const siteMatch = text.match(/\bsite:([^\s]+)/i);
  if (siteMatch) {
    const target = siteMatch[1].replace(/[),;]+$/, "").toLowerCase();
    const [domain, ...pathParts] = target.split("/");
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (host !== domain && !host.endsWith("." + domain)) return false;

    const requiredPath = pathParts.join("/").replace(/\/+$/, "");
    if (requiredPath) {
      const actualPath = url.pathname.toLowerCase().replace(/^\/+|\/+$/g, "");
      if (actualPath !== requiredPath && !actualPath.startsWith(requiredPath + "/")) {
        return false;
      }
    }
  }

  const inurlMatches = [...text.matchAll(/\binurl:([^\s]+)/gi)];
  for (const match of inurlMatches) {
    const fragment = match[1].replace(/[),;]+$/, "").toLowerCase();
    const pathSegments = url.pathname.toLowerCase().split("/").filter(Boolean);\n    if (fragment && !pathSegments.includes(fragment)) return false;
  }
  return true;
}
