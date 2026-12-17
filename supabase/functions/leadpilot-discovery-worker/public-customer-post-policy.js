const hostAllowed=(host,domain)=>host===domain||host.endsWith("." + domain);

export function isPublicCustomerPostUrl(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const segments = url.pathname.toLowerCase().split("/").filter(Boolean);

    // Only the four public-post sources currently approved in source configuration.
    // Facebook and Instagram remain deferred; Reddit remains excluded pending terms review.
    if (hostAllowed(host, "bsky.app")) {
      return segments.length === 4 &&
        segments[0] === "profile" &&
        segments[1].length > 0 &&
        segments[2] === "post" &&
        segments[3].length > 0;
    }

    if (hostAllowed(host, "linkedin.com")) {
      const postsPath = segments.length >= 2 &&
        segments[0] === "posts" &&
        segments[1].length > 0;
      const activityPath = segments.length >= 3 &&
        segments[0] === "feed" &&
        segments[1] === "update" &&
        /^urn:li:activity:\d+$/.test(segments[2]);
      return postsPath || activityPath;
    }

    if (hostAllowed(host, "x.com") || hostAllowed(host, "twitter.com")) {
      return segments.length >= 3 &&
        segments[1] === "status" &&
        /^\d+$/.test(segments[2]);
    }

    if (hostAllowed(host, "quora.com")) {
      const first = segments[0] || "";
      const reserved = new Set([
        "profile", "topic", "spaces", "space", "about", "search", "share",
        "unanswered", "notifications", "login", "signup", "q"
      ]);
      if (!segments.length || reserved.has(first)) return false;
      if (segments.length >= 3 && segments[1] === "answer" && segments[2].length > 0) return true;
      return segments.length === 1 && first.split("-").filter(Boolean).length >= 4;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Stable public-post URL used for within-run and cross-run duplicate detection.
 * Removes only known tracking parameters; meaningful post identifiers are preserved.
 */
export function canonicalizePublicPostUrl(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:" || !isPublicCustomerPostUrl(url.href)) return null;
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_[a-z0-9_]+|fbclid|gclid|mc_cid|mc_eid|ref|ref_src|source|s)$/i.test(key)) {
        url.searchParams.delete(key);
      }
    }
    url.searchParams.sort();
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "");
    return url.toString();
  } catch {
    return null;
  }
}

/** Stable identity for duplicate public posts across scans, independent of title edits. */
export function publicPostDedupeKey(value) {
  return canonicalizePublicPostUrl(value);
}
