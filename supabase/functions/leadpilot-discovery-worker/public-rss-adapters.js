const decode = (s) => String(s||"").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim();
export function parsePublicRss(xml,provider="public_rss"){
 const rows=[...String(xml||"").matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(m=>{
  const block=m[2],field=(tag)=>decode((block.match(new RegExp("<"+tag+"[^>]*>([\\s\\S]*?)</"+tag+">","i"))||[])[1]||"");
  const href=(block.match(/<link[^>]+href=["']([^"']+)["'][^>]*>/i)||[])[1]||"";
  return {title:field("title"),url:field("link")||href,date:field("pubDate")||field("published")||field("updated"),description:field("description")||field("summary")||field("content"),domain:provider};
 }).filter(x=>x.title&&x.url);
 return rows;
}
export function buildRedditSearchRssUrl(query){
 const url=new URL("https://www.reddit.com/search.rss");url.searchParams.set("q",query.slice(0,240));url.searchParams.set("sort","new");url.searchParams.set("t","month");return url.href;
}