const INDIA_STATES = new Set(["andhra pradesh","arunachal pradesh","assam","bihar","chhattisgarh","goa","gujarat","haryana","himachal pradesh","jharkhand","karnataka","kerala","madhya pradesh","maharashtra","manipur","meghalaya","mizoram","nagaland","odisha","punjab","rajasthan","sikkim","tamil nadu","telangana","tripura","uttar pradesh","uttarakhand","west bengal","jammu and kashmir","ladakh","puducherry"]);
const normalize = (value) => String(value ?? "").normalize("NFKC").toLocaleLowerCase("en-IN").replace(/[.,;|]/g," ").replace(/\s+/g," ").trim();
export function parseIndianServiceAreas(input) {
 const entries=Array.isArray(input)?input:String(input??"").split(/[;|]/); const areas=[];
 for(const entry of entries){ const parts=String(entry??"").split(",").map(x=>x.trim()).filter(Boolean); const local=parts.filter(x=>!["india","bharat"].includes(normalize(x))&&!INDIA_STATES.has(normalize(x))); const city=local[0]||""; const state=parts.find(x=>INDIA_STATES.has(normalize(x)))||""; if(!city)continue; const key=normalize(city); if(!areas.some(x=>x.key===key))areas.push({city,state,key}); }
 return areas;
}
const CITY_ALIASES = {
 "pune":["पुणे","पुण्यात"],"mumbai":["मुंबई","मुंबईत"],"nashik":["नाशिक","नाशिकमध्ये"],
 "nagpur":["नागपूर","नागपुरात"],"thane":["ठाणे","ठाण्यात"],"delhi":["दिल्ली"],"new delhi":["नई दिल्ली","नवी दिल्ली"],
 "bengaluru":["ಬೆಂಗಳೂರು","ಬेंಗಳೂರು","बेंगळुरू","बेंगलुरु"],"chennai":["चेन्नई","சென்னை"],"hyderabad":["हैदराबाद","హైదరాబాద్"],
 "kolkata":["कोलकाता","কলকাতা"],"ahmedabad":["अहमदाबाद"],"jaipur":["जयपुर","जयपूर"],"lucknow":["लखनऊ"],
 "indore":["इंदौर"],"bhopal":["भोपाल"],"surat":["सूरत","સુરત"],"vadodara":["વડોદરા","वडोदरा"],
 "kochi":["കൊച്ചി","कोच्चि"],"coimbatore":["கோயம்புத்தூர்","कोयंबटूर"],"visakhapatnam":["విశాఖపట్నం","विशाखापत्तनम"],
 "patna":["पटना"],"ranchi":["रांची"],"guwahati":["गुवाहाटी"],"mysuru":["ಮೈಸೂರು","मैसूर"],
 "pimpri-chinchwad":["पिंपरी चिंचवड","पिंपरी-चिंचवड"]
};
export function matchSourceLocationEvidence(sourceText,serviceAreas=[]) {
 const text=normalize(sourceText); const areas=parseIndianServiceAreas(serviceAreas); const matches=[];
 const hasWholeTerm=(term)=>{const value=normalize(term);if(!value)return false;const index=text.indexOf(value);if(index<0)return false;const before=index===0?"":Array.from(text.slice(0,index)).at(-1);const after=Array.from(text.slice(index+value.length))[0]||"";const isWord=(ch)=>!!ch&&/[\\p{L}\\p{N}]/u.test(ch);return !isWord(before)&&!isWord(after);};
 for(const area of areas){const key=normalize(area.city);const aliases=CITY_ALIASES[key]||[];if(hasWholeTerm(area.city)){matches.push({city:area.city,state:area.state,evidence:"source_text_exact_city"});continue;}if(aliases.some(hasWholeTerm))matches.push({city:area.city,state:area.state,evidence:"source_text_city_alias"});}
 return {matched:matches.length>0,matches,reason:matches.length?"source_location_matched":"source_location_not_found"};
}
export function isExplicitIndianPincode(value){ const match=String(value??"").match(/(?:^|\D)([1-9]\d{5})(?:$|\D)/); return match?match[1]:null; }

const INDIA_CITY_EVIDENCE = [
 "mumbai","delhi","new delhi","bengaluru","bangalore","chennai","hyderabad","kolkata","ahmedabad","pune","jaipur","lucknow","surat","kanpur","nagpur","indore","bhopal","patna","vadodara","ghaziabad","ludhiana","agra","nashik","faridabad","meerut","rajkot","varanasi","srinagar","aurangabad","chhatrapati sambhajinagar","dhanbad","amritsar","prayagraj","ranchi","howrah","coimbatore","jabalpur","gwalior","vijayawada","jodhpur","madurai","raipur","kota","guwahati","chandigarh","thiruvananthapuram","mysuru","noida","gurugram","visakhapatnam","kochi","mangaluru","mangalore","thane","pimpri chinchwad","navi mumbai","dehradun","shimla","jammu","panaji","goa"
];
const INDIA_STATE_EVIDENCE = [...INDIA_STATES,"delhi","jammu and kashmir","andaman and nicobar islands","chandigarh","dadra and nagar haveli and daman and diu","lakshadweep"];
const INDIA_CITY_ALIASES = Object.values(CITY_ALIASES).flat();
export function isNationwideIndiaScope(value) {
 const parts=String(value??"").split(/[;|]/).map(x=>normalize(x.split(",")[0]));
 return parts.some(x=>["india","bharat","all india","pan india","pan-india","india wide","india-wide","nationwide india"].includes(x));
}
export function matchIndiaLocationEvidence(sourceText) {
 const text=normalize(sourceText);
 const hasWholeTerm=(term)=>{const value=normalize(term);if(!value)return false;const index=text.indexOf(value);if(index<0)return false;const before=index===0?"":Array.from(text.slice(0,index)).at(-1);const after=Array.from(text.slice(index+value.length))[0]||"";const isWord=(ch)=>!!ch&&/[\\p{L}\\p{N}]/u.test(ch);return !isWord(before)&&!isWord(after);};
 if(/\\b(?:india|bharat|indian)\\b/i.test(text)||text.includes("भारत"))return {matched:true,evidence:"explicit_india_reference",locality:"India"};
 const state=INDIA_STATE_EVIDENCE.find(hasWholeTerm);
 if(state)return {matched:true,evidence:"indian_state_or_territory",locality:state};
 const city=INDIA_CITY_EVIDENCE.find(hasWholeTerm);
 if(city)return {matched:true,evidence:"known_indian_city",locality:city};
 if(INDIA_CITY_ALIASES.some(hasWholeTerm))return {matched:true,evidence:"indian_city_language_alias",locality:"Indian city alias"};
 const pinContext=/(?:pin(?:code)?|postal\\s*code|zip\\s*code|pincode)\\s*[:#-]?\\s*([1-9]\\d{5})\\b/i.exec(text);\n const pin=pinContext?pinContext[1]:null;
 if(pin)return {matched:true,evidence:"six_digit_indian_pincode",locality:pin};
 return {matched:false,evidence:"india_location_not_found",locality:null};
}
