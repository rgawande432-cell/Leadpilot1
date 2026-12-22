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
const localizedBuyerIntentPattern=/(?:mujhe\s+.{1,55}\s+chahiye|mujhe\s+.{1,55}\s+khareedna\s+hai|ghar\s+banwana\s+hai|kaam\s+karwana\s+hai|service\s+len[iy]\s+hai|booking\s+karni\s+hai|rate\s+batao|quotation\s+bhejo|quote\s+bhejo|kimat\s+batao|daam\s+batao|kharedi\s+karaychi\s+aahe|ghyaycha\s+aahe|ghyaychi\s+aahe|kaam\s+karun\s+ghyaycha\s+aahe|ghar\s+bandhaycha\s+aahe|ghar\s+bandhayche\s+aahe|bhav\s+kiti|kimmat\s+kiti|mala\s+.{1,55}\s+hava|mala\s+.{1,55}\s+havi|मुझे\s*.{1,55}चाहिए|मुझे\s*.{1,55}खरीदना\s*है|मुझे\s*.{1,55}खरीदनी\s*है|घर\s*बनवाना\s*है|काम\s*करवाना\s*है|सेवा\s*लेनी\s*है|बुकिंग\s*करनी\s*है|कीमत\s*बताइए|दाम\s*बताइए|कोटेशन\s*भेजिए|मला\s*.{1,55}हवे|मला\s*.{1,55}हवी|मला\s*.{1,55}पाहिजे|घर\s*बांधायचे\s*आहे|घर\s*बांधायचं\s*आहे|काम\s*करून\s*घ्यायचे\s*आहे|दर\s*किती|किंमत\s*किती|कोटेशन\s*पाठवा)/i;
const localizedQuestionPattern=/(?:koi\s+.{1,50}\s+suggest\s+kar(?:e|ega)|kisi\s+achhe\s+.{1,45}\s+ka\s+number|kahan\s+se\s+milega|kaha\s+milega|kaun\s+achha\s+hai|koi\s+recommend\s+kar(?:e|ega)|changla\s+.{1,45}\s+kon|kon\s+.{1,45}\s+changla|kuthe\s+milel|konala\s+mahiti\s+aahe|कोई\s+अच्छा\s+.{1,45}\s+बताइए|कौन\s+अच्छा\s+है|कहाँ\s+से\s+मिलेगा|कहां\s+से\s+मिलेगा|कोई\s+सुझाव|किसे\s+जानते\s+हैं|चांगला\s+.{1,45}\s+कोण|कोणता\s+.{1,45}\s+चांगला|कुठे\s+मिळेल|कोणाला\s+माहिती\s+आहे)/i;
const localizedNegationPattern=/(?:mujhe\s+.{0,55}nahi\s+chahiye|.{0,55}nahi\s+chahiye|ab\s+nahi\s+chahiye|pehle\s+hi\s+le\s+liya|already\s+le\s+liya|kaam\s+ho\s+gaya|mil\s+gaya|nako\s+aahe|garaj\s+nahi|आता\s+गरज\s+नाही|मिळाले\s+आहे|काम\s+झाले|नको\s+आहे|नहीं\s+चाहिए|पहले\s+ही\s+खरीद\s+लिया|काम\s+हो\s+गया)/i;
const newsOrEditorial=/(breaking news|press release|news article|news report|market report|industry news|project announced|announced|announcement|government|disrupt|affected|rail block|train service|traffic (?:update|news)|weather (?:update|news)|election|incident|report|update|launch(?:ed)?|opens?|closes?|inaugurat|festival|event(?!\s+(?:decorator|planner|photographer|management|organizer))|cricket|sports|accident|strike|protest|case study|success story|trend(?:s)?|what is|explained|definition|top\s*\d+|best\s*\d+|list of|guide to|how to|tips for|product list|shopping list|price list|catalog|catalogue|product review|review of|comparison|ranked|directory)/i;
const competitorPattern=/(?:agency|consultant)\s+directory|directory\s+(?:of\s+)?(?:digital\s+)?(?:marketing|seo|advertising|social media)?\s*(?:agencies|companies|providers)|top\s*\d+\s+.{0,70}\b(?:agencies|companies|providers)\b|list of (?:top )?(?:digital\s+)?(?:marketing|seo|advertising|social media)?\s*(?:agencies|companies|providers)|compare (?:local )?(?:agencies|companies|providers)|competitor(?:s| analysis)?/i;
const sellerPromotionPattern=/(?:hum\s+.{1,60}\s+provide\s+karte\s+hain|ham\s+.{1,60}\s+provide\s+karte\s+hain|we\s+provide|contact us for|we provide|we offer|our services|our company|call now|dm us|whatsapp us|book now|available now|for sale|limited offer|special offer|visit our (?:store|shop|website)|follow us|message us|free consultation|best price guaranteed|looking for your dream home|explore (?:our )?(?:diverse )?options|offers? great value|secure your future|enjoy modern amenities|prime location|don.t miss out|check it out|visit us|bank auction|property auction|e-?auction|foreclosure|foreclosed property|reserve price|auction notice|auction property|bank seized|bank repossessed|sarfaesi|npa property|possession notice|subcontractors? required|need subcontractors?|looking for subcontractors?|labou?rs? required|material required|tender(?: notice)?)/i;
const supplierIdentityPattern=/(?:we are|we're|we manufacture|we supply|we distribute|manufacturer of|supplier of|authorized dealer|official dealer|as a supplier|as a manufacturer|as a dealer)\b/i;
const buyerSupplyPattern=/(?:looking for|need|seeking|require|requiring|want|request(?:ing)?|searching for)\s+(?:(?:a|an|some|reliable|trusted|local|bulk|wholesale)\s+)*(?:suppliers?|vendors?|manufacturers?|wholesalers?|distributors?|dealers?|stockists?)/i;
const buyerProcurementPattern=/(?:\b(?:rfq|eoi)\b|\b(?:seeking|requesting|need|require)\b.{0,80}\b(?:proposals?|bids?)\b|\bpurchase order\b.{0,60}\b(?:for|to buy|to procure)\b)/i;
const procurementPattern=/(subcontractors?|labou?rs?|manpower|workforce|tender(?: notice)?)/i;
const b2bServiceProcurementPattern=/(?:digital marketing|marketing agency|seo (?:agency|services|expert)|social media marketing|google ads management|ppc management|lead generation services|website development|branding services|advertising agency).{0,100}(?:for my (?:business|shop|company|brand)|for our (?:business|shop|company|brand)|for the business|for my clients)|(?:need|looking for|seeking|want|recommend(?:ation)? for).{0,90}(?:digital marketing agency|seo (?:agency|services|expert)|social media marketing agency|google ads management|lead generation services|website development agency)/i;
const priceResearchOnlyPattern=/(?:\bprice\s+(?:for|of)\b|\bcost\s+of\b|\bhow much\b|\bbudget\s+(?:for|is|around|under)\b)/i;
const purchaseAnchorPattern=/(?:looking for|searching for|in need of|need help finding|need (?:a|an|some|one|to)|looking to (?:buy|hire|get|find|purchase)|want (?:a|an|to buy|to purchase|to hire)|want to (?:buy|purchase|hire)|planning to buy|trying to buy|request a quote|quote for|quotation for|buy (?:a|an|some)|kharid(?:n|na|ni)|खरीदना है|खरीदनी है|लेना है|मुझे .* चाहिए|मला .* पाहिजे)/i;
const negatedOrResolvedIntentPattern=/(\bnot looking for\b|\bno longer need\b|\bdon.t need\b|\bdo not need\b|\balready (?:purchased|bought|hired|booked)\b|\bfound (?:a|the) (?:builder|contractor|supplier|vendor)\b|\bneed(?:s)? (?:are|is) already met\b)/i;
export function classify(text,terms,area,dateValue="",queryAreaContext=false){
 const normalized=norm(text),matched=(terms||[]).filter(t=>t&&norm(t).length>=3&&!generic.has(norm(t))&&containsWholePhrase(normalized,norm(t))).slice(0,8);
 const competitor=competitorPattern.test(normalized),editorial=newsOrEditorial.test(normalized),explicit=intentPattern.test(normalized)||localizedBuyerIntentPattern.test(normalized),question=questionPattern.test(normalized)||localizedQuestionPattern.test(normalized),negatedOrResolved=negatedOrResolvedIntentPattern.test(normalized)||localizedNegationPattern.test(normalized);
 const buyerSupply=buyerSupplyPattern.test(normalized),buyerProcurement=buyerProcurementPattern.test(normalized),b2bServiceProcurement=b2bServiceProcurementPattern.test(normalized),b2bProcurement=buyerSupply||buyerProcurement,sellerPromotion=sellerPromotionPattern.test(normalized)||(supplierIdentityPattern.test(normalized)&&!buyerSupply&&!buyerProcurement),procurement=procurementPattern.test(normalized)&&!buyerSupply&&!buyerProcurement;
 const buyerRole=negatedOrResolved?"unknown":competitor?"competitor_or_directory":procurement?"vendor_or_procurement":b2bProcurement||b2bServiceProcurement?"business_procurement":sellerPromotion?"seller_or_promotion":explicit||question?"customer_or_buyer":"unknown";
 const areaTargets=String(area||"").split(/[;|]/).map(value=>value.split(",").map(part=>part.trim()).filter(Boolean)[0]||"").map(value=>norm(value)).filter(Boolean);
 const evidenceAreaText=normalized.replace(/[^a-z0-9]+/g," ").trim();
 const areaInEvidence=areaTargets.some(target=>{const phrase=target.replace(/[^a-z0-9]+/g," ").trim();return !!phrase&&containsWholePhrase(evidenceAreaText,phrase);});
 const areaMatch=areaInEvidence||(areaTargets.length>0&&queryAreaContext);
 const parsedSourceDate=dateValue?Date.parse(dateValue):NaN;const sourceAgeMs=Date.now()-parsedSourceDate;const fresh=Number.isFinite(parsedSourceDate)&&sourceAgeMs>=0&&sourceAgeMs<=21*86400000;
 const priceResearchOnly=priceResearchOnlyPattern.test(normalized)&&!purchaseAnchorPattern.test(normalized);
 const hasBusinessMatch=matched.length>0,hasDirectIntent=!negatedOrResolved&&(explicit||question)&&!priceResearchOnly&&!editorial&&!competitor&&!sellerPromotion&&!procurement&&!b2bProcurement&&!b2bServiceProcurement;
 const explicitIntent=hasDirectIntent&&hasBusinessMatch&&fresh&&areaMatch,questionIntent=question&&hasDirectIntent&&hasBusinessMatch&&fresh&&areaMatch;
 const intent=explicitIntent?(question&&!/(need|want to buy|want to purchase|want to hire|request a quote|quote for|quotation for|budget|under (?:₹|rs.?\s*)?\d)/i.test(normalized)?"question":"explicit"):"research";
 let score=intent==="explicit"?75:intent==="question"?68:0;
 score+=Math.min(16,matched.length*8)+(areaInEvidence?10:areaMatch?6:0)+(normalized.length>100?5:0)+(fresh?5:0);
 if(intent==="research"||competitor||editorial||sellerPromotion||procurement||b2bServiceProcurement||!fresh||!hasBusinessMatch||!areaMatch)score=0;
 score=Math.min(100,score);
 const decisionReasons=[];
 if(negatedOrResolved)decisionReasons.push("buyer_need_negated_or_already_resolved");
 if(competitor)decisionReasons.push("competitor_or_directory_content");
 if(editorial)decisionReasons.push("editorial_or_news_content");
 if(sellerPromotion)decisionReasons.push("seller_promotion_not_buyer_demand");
 if(procurement||b2bProcurement||b2bServiceProcurement)decisionReasons.push("b2b_or_supplier_procurement_excluded");
 if(!hasBusinessMatch)decisionReasons.push("no_exact_business_term_match");
 if(!hasDirectIntent)decisionReasons.push("no_explicit_buyer_request");
 if(!areaMatch)decisionReasons.push("target_locality_not_evidenced");
 if(!fresh)decisionReasons.push("source_date_missing_stale_or_future");
 if(areaInEvidence)decisionReasons.push("target_locality_found_in_source_text");
 if(matched.length)decisionReasons.push("exact_business_terms_found");
 if(fresh)decisionReasons.push("source_within_freshness_window");
 const qualified=score>0&&explicitIntent;
 const confidenceBand=score>=85?"high":score>=70?"medium":score>0?"low":"not_qualified";
 return{intent,score,matched,areaMatch,areaInEvidence,competitor,editorial,sellerPromotion,procurement,b2bProcurement,b2bServiceProcurement,buyerSupply,buyerProcurement,negatedOrResolved,buyerRole,explicitIntent,questionIntent,fresh,hasBusinessMatch,hasDirectIntent,qualification:{qualified,confidenceBand,stage:qualified?"qualified_buyer_signal":"research_only",reasons:decisionReasons,policy:"b2c_explicit_intent_locality_freshness_v1"}};
}

// A provider has useful buyer yield only when the same strict classifier and
// configured service-area evidence both pass. Raw result count is never sufficient.
export function hasQualifiedBuyerPostYield(items,terms,area,matchLocationEvidence){
 return (items||[]).some((item)=>{
  const text=[item.title,item.description].filter(Boolean).join(" — ");
  const evidence=(text+" — "+String(item.domain||"")+" — "+String(item.date||"")).slice(0,2000);
  const result=classify(evidence,terms,area,item.date,false);
  if(!result.qualification?.qualified||!result.fresh||!result.hasBusinessMatch||!result.areaMatch||result.negatedOrResolved||result.competitor||result.editorial||result.sellerPromotion||result.procurement||result.b2bProcurement||result.b2bServiceProcurement)return false;
  return typeof matchLocationEvidence==="function"?matchLocationEvidence(text,item):true;
 });
}
