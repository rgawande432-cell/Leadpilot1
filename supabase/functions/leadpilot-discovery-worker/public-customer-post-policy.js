const hostAllowed=(host,domain)=>host===domain||host.endsWith("."+domain);
export function isPublicCustomerPostUrl(value){
 try{
  const url=new URL(String(value||""));if(url.protocol!=="https:")return false;
  const host=url.hostname.toLowerCase().replace(/^www\./,""),path=url.pathname.toLowerCase();
  // Only the four public-post sources currently approved in source configuration.
  // Facebook and Instagram remain deferred; Reddit remains excluded pending terms review.
  if(hostAllowed(host,"bsky.app"))return /\/profile\/[^/]+\/post\/[^/]+/.test(path);
  if(hostAllowed(host,"linkedin.com"))return /\/posts\//.test(path)||/\/feed\/update\/urn:li:activity:/.test(path);
  if(hostAllowed(host,"x.com")||hostAllowed(host,"twitter.com"))return /\/status\/\d+/.test(path);
  if(hostAllowed(host,"quora.com"))return path.split("/").filter(Boolean).length>=2;
  return false;
 }catch{return false;}
}
