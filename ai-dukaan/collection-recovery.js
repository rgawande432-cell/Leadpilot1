const csvCell=value=>{
 let text=String(value??"");
 if(/^[\s\u0000-\u001f]*[=+@-]/.test(text))text="'"+text;
 return '"'+text.replace(/"/g,'""')+'"';
};
const numberOrNull=value=>{
 if(value===""||value===null||value===undefined)return null;
 const number=Number(value);
 return Number.isFinite(number)?number:Number.NaN;
};
export function filterRecoveryQueue(rows,filters={}){
 if(!Array.isArray(rows))return [];
 const band=String(filters.recoveryBand||"");
 const fromDate=String(filters.fromDate||"");
 const toDate=String(filters.toDate||"");
 if(fromDate&&toDate&&fromDate>toDate)return [];
 const minDays=numberOrNull(filters.minDays);
 const minExposure=numberOrNull(filters.minExposure);
 if((minDays!==null&&(!Number.isFinite(minDays)||minDays<0))||(minExposure!==null&&(!Number.isFinite(minExposure)||minExposure<0)))return [];
 return rows.filter(item=>{
  if(band&&item.recovery_band!==band)return false;
  const query=String(filters.search||"").trim().toLocaleLowerCase();
  if(query){
   const haystack=[item.display_name,item.invoice_number,item.sale_id].map(value=>String(value||"").toLocaleLowerCase()).join(" ");
   if(!haystack.includes(query))return false;
  }
  const promiseDate=String(item.promised_date||"");
  if(fromDate&&(!promiseDate||promiseDate<fromDate))return false;
  if(toDate&&(!promiseDate||promiseDate>toDate))return false;
  const days=Number(item.days_past_promise);
  const exposure=Number(item.recoverable_promise_amount);
  if(minDays!==null&&(!Number.isFinite(days)||days<minDays))return false;
  if(minExposure!==null&&(!Number.isFinite(exposure)||exposure<minExposure))return false;
  return true;
 });
}
export function buildRecoveryQueueCsv(rows){
 const header=["Customer","Invoice","Promise date","Recovery band","Days overdue","Promised amount (INR)","Recoverable exposure (INR)","Outstanding (INR)","Suggested manual step","Note","Sale ID","Follow-up ID"];
 const records=(Array.isArray(rows)?rows:[]).map(item=>[
  item.display_name||"Customer",item.invoice_number||item.sale_id||"",item.promised_date||"",
  item.recovery_band||"",Number(item.days_past_promise||0),
  Number(item.promised_amount||0).toFixed(2),Number(item.recoverable_promise_amount||0).toFixed(2),
  Number(item.outstanding_balance||0).toFixed(2),item.suggested_manual_step||"",item.note||"",
  item.sale_id||"",item.followup_id||""
 ]);
 return [header,...records].map(row=>row.map(csvCell).join(",")).join("\r\n");
}
