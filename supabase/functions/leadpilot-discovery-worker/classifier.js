export const norm=(value)=>String(value||"").toLowerCase().replace(/\s+/g," ").trim().slice(0,1000);
const phraseTokens=(value)=>String(value||"").toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const containsWholePhrase=(text,phrase)=>{
 const haystack=phraseTokens(text),needle=phraseTokens(phrase);
 if(!needle.length||needle.length>haystack.length)return false;
 for(let i=0;i<=haystack.length-needle.length;i++){
  if(needle.every((token,j)=>haystack[i+j]===token))return true;
 }
 return false;
};
const generic=new Set(["service","services","business","businesses","shop","shops","store","stores","company","companies","local","agency","agencies","pune","india","best","top","product","products"]);
const intentPattern=/(looking for|searching for|in need of|need help finding|looking for a builder|need a builder|need a contractor|ghar banwana|ghar banane ke liye|घर बनवाना है|मकान बनवाना है|घर बनाने के लिए|घर बांधना है|घर बांधायचं आहे|घर बांधायचे आहे|घर बांधायचंय|बांधकाम करायचे आहे|बांधकामासाठी कॉन्ट्रॅक्टर|कंत्राटदार हवा|बिल्डर हवा|घर दुरुस्ती करायची आहे|नूतनीकरण करायचे आहे|मला घर बांधायचे आहे|looking to (?:buy|hire|get|find|purchase)|want (?:a|an|to buy|to purchase|to hire)|need (?:a|an|some|one|to)?\s*[a-z][a-z0-9 -]{1,45}|want to buy|want to purchase|want to hire|planning to buy|trying to buy|seeking|request(?:ing)? (?:a|for)|request a quote|quote for|quotation for|price (?:for|of)|cost of|budget (?:for|is|around|under)|under (?:₹|rs.?\s*)?\d|buy (?:a|an|some)|where can i (?:buy|find|get|book|hire)|where to (?:buy|find|get)|anyone (?:know|recommend)|can anyone recommend|any recommendations|please share (?:price|details)|recommend (?:a|an|some)|suggest (?:a|an|some)|which (?:shop|store|provider|service)|how much (?:does|is|are)|chahiye|kharid(?:n|na|ni)|mangwana|मुझे .* चाहिए|खरीदना है|खरीदनी है|लेना है|किसके पास|कहाँ मिलेगा|कहां मिलेगा|कोटेशन|कीमत|दाम|बजट)/i;
const questionPattern=/(anyone (?:know|recommend)|can anyone recommend|any recommendations|looking for recommendations|recommend(?:ed)? (?:a|an|some)|suggest(?:ion)? (?:a|an|some|reliable|trusted|good)|would you recommend|best (?:digital marketing|marketing|seo|advertising|social media)?\s*(?:agency|company|service provider)|where can i (?:buy|find|get|book|hire)|where to (?:buy|find|get)|which (?:shop|store|provider|service)|how much|price (?:for|of)|quote for|kahan milega|kaha milega|कहाँ मिलेगा|कहां मिलेगा|कंत्राटदार कुठे मिळेल|बिल्डर सुचवा|घर बांधकामासाठी कोण|कहाँ खरीद|कहां खरीद|कौन (?:सा|सी)|कोई (?:दुकान|सुझाव|रिकमेंड))/i;
const newsOrEditorial=/(breaking news|press release|news article|news report|market report|industry news|project announced|announced|announcement|government|disrupt|affected|rail block|train service|traffic (?:update|news)|weather (?:update|news)|election|incident|report|update|launch(?:ed)?|opens?|closes?|inaugurat|festival|event(?!\\s+(?:decorator|planner|photographer|management|organizer))|cricket|sports|accident|strike|protest|case study|success story|trend(?:s)?|what is|explained|definition|top\s*\d+|best\s*\d+|list of|guide to|how to|tips for|product list|shopping list|price list|catalog|catalogue|product review|review of|comparison|ranked|directory)/i;
const competitorPattern=/(?:agency|consultant)\s+directory|directory\s+(?:of\s+)?(?:digital\s+)?(?:marketing|seo|advertising|social media)?\s*(?:agencies|companies|providers)|top\s*\d+\s+.{0,70}\b(?:agencies|companies|providers)\b|list of (?:top )?(?:digital\s+)?(?:marketing|seo|advertising|social media)?\s*(?:agencies|companies|providers)|compare (?:local )?(?:agencies|companies|providers)|competitor(?:s| analysis)?/i;
const sellerPromotionPattern=/(contact us for|we provide|we offer|our services|our company|call now|dm us|whatsapp us|book now|available now|for sale|limited offer|special offer|visit our (?:store|shop|website)|follow us|message us|free consultation|best price guaranteed|subcontractors? required|need subcontractors?|looking for subcontractors?|labou?rs? required|material required|tender(?: notice)?)/i;
const supplierIdentityPattern=/(?:we are|we're|we manufacture|we supply|we distribute|manufacturer of|supplier of|authorized dealer|official dealer|as a supplier|as a manufacturer|as a dealer)\b/i;
const buyerSupplyPattern=/(?:looking for|need|seeking|require|requiring|want|request(?:ing)?|searching for)\s+(?:(?:a|an|some|reliable|trusted|local|bulk|wholesale)\s+)*(?:suppliers?|vendors?|manufacturers?|wholesalers?|distributors?|dealers?|stockists?)/i;
const buyerProcurementPattern=/(?:\b(?:rfq|request for quotation|request for quote|eoi)\b.{0,80}\b(?:for|of)\b|\b(?:seeking|requesting|need|require)\b.{0,80}\b(?:quotations?|proposals?|bids?)\b|\bpurchase order\b.{0,60}\b(?:for|to buy|to procure)\b)/i;
const procurementPattern=/(subcontractors?|labou?rs?|manpower|workforce|tender(?: notice)?)/i;
const negatedOrResolvedIntentPattern=/(\bnot looking for\b|\bno longer need\b|\bdon.t need\b|\bdo not need\b|\balready (?:purchased|bought|hired|booked)\b|\bfound (?:a|the) (?:builder|contractor|supplier|vendor)\b|\bneed(?:s)? (?:are|is) already met\b)/i;
export function classify(text,terms,area,dateValue="",queryAreaContext=false){
 const normalized=norm(text),matched=(terms||[]).filter(t=>t&&norm(t).length>=3&&!generic.has(norm(t))&&containsWholePhrase(normalized,norm(t))).slice(0,8);
 const competitor=competitorPattern.test(normalized),editorial=newsOrEditorial.test(normalized),explicit=intentPattern.test(normalized),question=questionPattern.test(normalized),negatedOrResolved=negatedOrResolvedIntentPattern.test(normalized);
 const buyerSupply=buyerSupplyPattern.test(normalized),buyerProcurement=buyerProcurementPattern.test(normalized),sellerPromotion=sellerPromotionPattern.test(normalized)||(supplierIdentityPattern.test(normalized)&&!buyerSupply&&!buyerProcurement),procurement=procurementPattern.test(normalized)&&!buyerSupply&&!buyerProcurement;
 const buyerRole=negatedOrResolved?"unknown":competitor?"competitor_or_directory":procurement?"vendor_or_procurement":sellerPromotion?"seller_or_promotion":explicit||question||buyerSupply||buyerProcurement?"customer_or_buyer":"unknown";
 const areaTargets=String(area||"").split(/[;|]/).map(value=>value.split(",").map(part=>part.trim()).filter(Boolean)[0]||"").map(value=>norm(value)).filter(Boolean);
 const evidenceAreaText=normalized.replace(/[^a-z0-9]+/g," ").trim();
 const areaInEvidence=areaTargets.some(target=>{const phrase=target.replace(/[^a-z0-9]+/g," ").trim();return !!phrase&&containsWholePhrase(evidenceAreaText,phrase);});
 const areaMatch=areaInEvidence||(areaTargets.length>0&&queryAreaContext);
 const parsedSourceDate=dateValue?Date.parse(dateValue):NaN;const sourceAgeMs=Date.now()-parsedSourceDate;const fresh=Number.isFinite(parsedSourceDate)&&sourceAgeMs>=0&&sourceAgeMs<=21*86400000;
 const hasBusinessMatch=matched.length>0,hasDirectIntent=!negatedOrResolved&&(explicit||question||buyerSupply||buyerProcurement)&&!editorial&&!competitor&&!sellerPromotion&&!procurement;
 const explicitIntent=hasDirectIntent&&hasBusinessMatch&&fresh&&areaMatch,questionIntent=question&&hasDirectIntent&&hasBusinessMatch&&fresh&&areaMatch;
 const intent=explicitIntent?(question&&!/(need|want to buy|want to purchase|want to hire|request a quote|quote for|quotation for|budget|under (?:₹|rs.?\s*)?\d)/i.test(normalized)?"question":"explicit"):"research";
 let score=intent==="explicit"?75:intent==="question"?68:0;
 score+=Math.min(16,matched.length*8)+(areaInEvidence?10:areaMatch?6:0)+(normalized.length>100?5:0)+(fresh?5:0);
 if(intent==="research"||competitor||editorial||sellerPromotion||procurement||!fresh||!hasBusinessMatch||!areaMatch)score=0;
 score=Math.min(100,score);
 return{intent,score,matched,areaMatch,areaInEvidence,competitor,editorial,sellerPromotion,procurement,negatedOrResolved,buyerRole,explicitIntent,questionIntent,fresh,hasBusinessMatch,hasDirectIntent};
}
