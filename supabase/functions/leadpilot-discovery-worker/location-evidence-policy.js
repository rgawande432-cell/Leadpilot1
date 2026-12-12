const INDIA_STATES = new Set(["andhra pradesh","arunachal pradesh","assam","bihar","chhattisgarh","goa","gujarat","haryana","himachal pradesh","jharkhand","karnataka","kerala","madhya pradesh","maharashtra","manipur","meghalaya","mizoram","nagaland","odisha","punjab","rajasthan","sikkim","tamil nadu","telangana","tripura","uttar pradesh","uttarakhand","west bengal","delhi","jammu and kashmir","ladakh","puducherry"]);
const normalize = (value) => String(value ?? "").normalize("NFKC").toLocaleLowerCase("en-IN").replace(/[.,;|]/g," ").replace(/\s+/g," ").trim();
export function parseIndianServiceAreas(input) {
 const entries=Array.isArray(input)?input:String(input??"").split(/[;|]/); const areas=[];
 for(const entry of entries){ const parts=String(entry??"").split(",").map(x=>x.trim()).filter(Boolean); const local=parts.filter(x=>!["india","bharat"].includes(normalize(x))&&!INDIA_STATES.has(normalize(x))); const city=local[0]||parts[0]||""; const state=parts.find(x=>INDIA_STATES.has(normalize(x)))||""; if(!city)continue; const key=normalize(city); if(!areas.some(x=>x.key===key))areas.push({city,state,key}); }
 return areas;
}
export function matchSourceLocationEvidence(sourceText,serviceAreas=[]) {
 const text=normalize(sourceText); const areas=parseIndianServiceAreas(serviceAreas); const matches=[];
 for(const area of areas){ const city=normalize(area.city); const index=text.indexOf(city); if(index<0)continue; const before=index===0?"":Array.from(text.slice(0,index)).at(-1); const after=Array.from(text.slice(index+city.length))[0]||""; const isWord=(ch)=>!!ch&&/[\p{L}\p{N}]/u.test(ch); if(isWord(before)||isWord(after))continue; matches.push({city:area.city,state:area.state,evidence:"source_text_exact_city"}); }
 return {matched:matches.length>0,matches,reason:matches.length?"source_location_matched":"source_location_not_found"};
}
export function isExplicitIndianPincode(value){ const match=String(value??"").match(/(?:^|\D)([1-9]\d{5})(?:$|\D)/); return match?match[1]:null; }