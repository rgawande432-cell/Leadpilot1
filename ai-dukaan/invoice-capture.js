const clean=value=>String(value??"").normalize("NFKC").replace(/[\u0000-\u001f]/g," ").replace(/\s+/g," ").trim();
const number=value=>{const n=Number(String(value??"").replace(/[,₹]/g,"").trim());return Number.isFinite(n)&&n>=0?n:null;};
const normalizeDigits=value=>String(value??"").replace(/[०-९]/g,d=>String("०१२३४५६७८९".indexOf(d))).replace(/[٠-٩]/g,d=>String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
const normalizeUnit=value=>{
 const unit=clean(value||"").toLocaleLowerCase();
 if(!unit)return null;
 if(["kg","kgs","kilo","kilos","किलो","किलोग्राम"].includes(unit))return "kg";
 if(["g","gm","gram","grams","ग्राम"].includes(unit))return "g";
 if(["l","ltr","litre","liter","litres","liters","लीटर","लिटर"].includes(unit))return "l";
 if(["pcs","pc","piece","pieces","नग","पीस","पिस"].includes(unit))return "piece";
 if(["box","boxes","बॉक्स","डबा","डब्बा"].includes(unit))return "box";
 if(["bag","bags","बॅग","गोणी"].includes(unit))return "bag";
 if(["pack","packs","पॅक"].includes(unit))return "pack";
 if(["unit","units","युनिट"].includes(unit))return "unit";
 return unit;
};
export function normalizeInvoiceText(raw){
 const source=String(raw??"").replace(/\u0000/g," ");
 const lines=source.split(/\r?\n/).map(clean).filter(Boolean);
 const text=clean(source);
 if(!text)return {ok:false,error:"empty_text",lines:[]};
 return {ok:true,text,lines};
}
export function parseInvoiceDraft(rawText,{products=[],barcode=null}={}){
 const normalized=normalizeInvoiceText(rawText);
 if(!normalized.ok)return {...normalized,items:[],requiresOwnerReview:true,safeToPost:false};
 const text=normalized.text;
 const normalizedText=normalizeDigits(text);
 const invoiceNumber=(normalizedText.match(/(?:invoice|bill|inv|बिल|चलन|इन्व्हॉइस|बीजक)\s*(?:no\.?|number|#|नंबर|क्रमांक)?\s*[:：-]?\s*([A-Z0-9/-]{2,})/i)||[])[1]||null;
 const date=(normalizedText.match(/\b(20\d{2}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]20\d{2})\b/)||[])[1]||null;
 const items=[];
 for(const sourceLine of normalized.lines){
  const line=normalizeDigits(sourceLine);
  const match=line.match(/^(.+?)\s+(\d+(?:\.\d+)?)\s*(kg|kgs|kilo|kilos|g|gm|gram|grams|l|ltr|litre|liter|litres|liters|pcs|pc|piece|pieces|box|boxes|bag|bags|pack|packs|unit|units|किलो(?:ग्राम)?|ग्राम|लीटर|लिटर|नग|पीस|पिस|बॉक्स|डबा|डब्बा|बॅग|गोणी|पॅक|युनिट)?\s*(?:x|@|at|दर|प्रति)?\s*(?:₹|रु\.?|Rs\.?\s*)?\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)?$/i);
  if(!match)continue;
  const label=clean(match[1]).replace(/[:：-]$/,"");
  if(!label||/^(subtotal|total|tax|gst|cgst|sgst|discount|grand total|invoice|bill|date|एकूण|जमा|कर|सवलत|एकंदर)$/i.test(label))continue;
  const quantity=number(match[2]),unit=normalizeUnit(match[3]),unitPrice=match[4]?number(match[4]):null;
  if(!quantity||quantity<=0)continue;
  const normalizedLabel=clean(label).toLocaleLowerCase();
  const candidates=products.filter(p=>p?.name&&clean(p.name).toLocaleLowerCase()===normalizedLabel);
  items.push({description:label,quantity,unit,unitPrice,productId:candidates.length===1?candidates[0].id:null,productMatch:candidates.length===1?"exact_name":candidates.length>1?"ambiguous":"unmatched"});
 }
 return {ok:true,invoiceNumber,date,barcode:barcode?clean(barcode):null,items,sourceText:text,requiresOwnerReview:true,safeToPost:false,notice:"OCR output is untrusted draft data. Verify supplier, product, quantity, unit, price and tax before any stock posting."};
}
export async function scanBarcode({video,detectorFactory,signal}={}){
 if(!video)throw new Error("video_element_required");
 const factory=detectorFactory??(typeof globalThis.BarcodeDetector==="function"?()=>new globalThis.BarcodeDetector({formats:["ean_13","ean_8","upc_a","upc_e","code_128","code_39","qr_code"]}):null);
 if(typeof factory!=="function")throw new Error("barcode_detector_unavailable");
 const detector=factory();
 if(!detector||typeof detector.detect!=="function")throw new Error("barcode_detector_unavailable");
 if(signal?.aborted)throw new Error("scan_aborted");
 const codes=await detector.detect(video);
 if(signal?.aborted)throw new Error("scan_aborted");
 const values=[...new Set((codes||[]).map(x=>clean(x.rawValue)).filter(Boolean))];
 return {supported:true,values,ambiguous:values.length>1,requiresOwnerReview:true,safeToPost:false};
}
export function matchBarcodeCatalogueRows(rows,products,barcode){
 const raw=String(barcode??"");
 if(/[\u0000-\u001f]/.test(raw))return {status:"invalid"};
 const code=clean(raw);
 if(!code||code.length>128)return {status:"invalid"};
 if(!Array.isArray(rows)||rows.length===0)return {status:"not_found"};
 if(rows.length!==1)return {status:"ambiguous"};
 const productId=rows[0]?.product_id;
 const matches=Array.isArray(products)?products.filter(product=>product?.id===productId):[];
 if(matches.length!==1)return {status:"unmapped"};
 return {status:"matched",product:matches[0],barcode:code,requiresOwnerReview:true,safeToPost:false};
}
export async function recognizeInvoiceImage(file,{recognizeText,products=[],barcode=null}={}){
 if(!file||typeof file.type!=="string"||!file.type.startsWith("image/"))throw new Error("image_file_required");
 if(typeof recognizeText!=="function")return {ok:false,error:"ocr_provider_not_configured",requiresOwnerReview:true,safeToPost:false};
 const raw=await recognizeText(file);
 return parseInvoiceDraft(raw,{products,barcode});
}
