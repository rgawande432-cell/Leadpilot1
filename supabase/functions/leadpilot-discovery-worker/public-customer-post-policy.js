const hostAllowed=(host,domain)=>host===domain||host.endsWith("."+domain);
export function isPublicCustomerPostUrl(value){
 try{
  const url=new URL(String(value||""));if(url.protocol!=="https:"||!url.hostname||url.username||url.password)return false;
  const host=url.hostname.toLowerCase().replace(/^www\./,""),path=url.pathname.toLowerCase();
  // Only the four public-post sources currently approved in source configuration.
  // Facebook and Instagram remain deferred; Reddit remains excluded pending terms review.
  if(hostAllowed(host,"bsky.app"))return /\/profile\/[^/]+\/post\/[^/]+/.test(path);
  if(hostAllowed(host,"linkedin.com"))return /\/posts\//.test(path)||/\/feed\/update\/urn:li:activity:/.test(path);
  if(hostAllowed(host,"x.com")||hostAllowed(host,"twitter.com"))return /\/status\/\d+/.test(path);
  if(hostAllowed(host,"quora.com")){const parts=path.split("/").filter(Boolean);return parts.length>=1&&!["profile","topic","space","search","settings","about","contact","business","login","signup"].includes(parts[0]);}
  return false;
 }catch{return false;}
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
