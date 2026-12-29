const finite = value => {
 const n=Number(value??0);return Number.isFinite(n)?n:0;
};
const nonNegative = value => Math.max(0,finite(value));
const key = (productId,locationId) => String(productId)+"|"+String(locationId);

export function buildQuarantineInventorySummary({dispositions=[],resolutions=[],today=new Date().toISOString().slice(0,10)}={}){
 const resolved=new Map();
 for(const event of Array.isArray(resolutions)?resolutions:[]){
  if(!event?.disposition_id)continue;
  resolved.set(String(event.disposition_id),(resolved.get(String(event.disposition_id))||0)+nonNegative(event.quantity));
 }
 const byLocation=new Map(),rows=[];
 for(const disposition of Array.isArray(dispositions)?dispositions:[]){
  if(disposition?.disposition!=="quarantine")continue;
  const original=nonNegative(disposition.quantity);
  const closed=Math.min(original,resolved.get(String(disposition.id))||0);
  const remaining=Math.max(0,original-closed);
  if(!remaining)continue;
  const k=key(disposition.product_id,disposition.location_id);
  byLocation.set(k,(byLocation.get(k)||0)+remaining);
  const quarantinedAt=Date.parse(disposition.occurred_at||"");
  const daysQuarantined=Number.isFinite(quarantinedAt)?Math.max(0,Math.floor((Date.parse(today+"T00:00:00Z")-quarantinedAt)/86400000)):null;
  rows.push({...disposition,remaining_quarantined_quantity:remaining,days_quarantined:daysQuarantined});
 }
 return {byLocation,rows};
}

export function getQuarantineReviewRisk({daysQuarantined=0,expiresOn=null,today=new Date().toISOString().slice(0,10)}={}){
 const daysToExpiry=expiresOn?Math.round((Date.parse(expiresOn+"T00:00:00Z")-Date.parse(today+"T00:00:00Z"))/86400000):null;
 let status="recent";
 if(daysToExpiry!==null&&daysToExpiry<0)status="expired";
 else if(daysToExpiry!==null&&daysToExpiry<=30)status="expiry_risk";
 else if(daysQuarantined>=14)status="review_overdue";
 else if(daysQuarantined>=7)status="ageing";
 return {status,daysToExpiry,daysQuarantined:nonNegative(daysQuarantined)};
}

export function applyQuarantineToAvailableRows(rows,summary){
 return (Array.isArray(rows)?rows:[]).map(row=>{
  const quarantined=nonNegative(summary?.byLocation?.get(key(row.product_id,row.location_id)));
  const available=Math.max(0,finite(row.available_quantity)-quarantined);
  const threshold=nonNegative(row.alert_threshold??row.reorder_level);
  const suggested=row.suggested_quantity!==undefined
   ? Math.max(0,Math.ceil(nonNegative(row.avg_daily_demand_30d)*Math.max(nonNegative(row.supplier_lead_time_days),1)+nonNegative(row.reorder_level)-available))
   : Math.max(0,threshold-available);
  return {...row,ledger_quantity:finite(row.available_quantity),quarantined_quantity:quarantined,available_quantity:available,
   ...(row.suggested_quantity!==undefined?{suggested_quantity:suggested}:{suggested_reorder_quantity:suggested})};
 });
}
