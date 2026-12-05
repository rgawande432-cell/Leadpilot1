const hostAllowed=(host,domain)=>host===domain||host.endsWith("."+domain);
export function isPublicCustomerPostUrl(value){
 try{
  const url=new URL(String(value||""));if(!["http:","https:"].includes(url.protocol))return false;
  const host=url.hostname.toLowerCase().replace(/^www\./,""),path=url.pathname.toLowerCase();
  if(hostAllowed(host,"bsky.app"))return /\/profile\/[^/]+\/post\/[^/]+/.test(path);
  if(hostAllowed(host,"facebook.com"))return /\/groups\/[^/]+\/(posts|permalink)\//.test(path)||/\/permalink\.php$/.test(path)&&!!url.searchParams.get("story_fbid");
  if(hostAllowed(host,"linkedin.com"))return /\/posts\//.test(path)||/\/feed\/update\/urn:li:activity:/.test(path);
  if(hostAllowed(host,"x.com")||hostAllowed(host,"twitter.com"))return /\/status\/\d+/.test(path);
  if(hostAllowed(host,"instagram.com"))return /\/(p|reel)\/[a-z0-9_-]+/.test(path);
  if(hostAllowed(host,"quora.com"))return path.split("/").filter(Boolean).length>=2;
  if(hostAllowed(host,"reddit.com"))return /\\/r\\/[^/]+\\/comments\\/[a-z0-9]+(?:\\/[^/]+)?\\/?$/.test(path);
  return false;
 }catch{return false;}
}
