(function(root){
 "use strict";
 const CLOSED=new Set(["won","lost"]);
 function buildReport(leads,nowValue){
  const rows=Array.isArray(leads)?leads:[];
  const now=nowValue instanceof Date?nowValue:new Date(nowValue||Date.now());
  const open=rows.filter(x=>!CLOSED.has(String(x.status||"").toLowerCase()));
  const overdue=open.filter(x=>x.followup_at&&Number.isFinite(new Date(x.followup_at).getTime())&&new Date(x.followup_at).getTime()<=now.getTime());
  const newRows=rows.filter(x=>String(x.status||"").toLowerCase()==="new");
  const missingContact=open.filter(x=>!String(x.phone||"").trim()&&!String(x.email||"").trim());
  const won=rows.filter(x=>String(x.status||"").toLowerCase()==="won").length;
  const lost=rows.filter(x=>String(x.status||"").toLowerCase()==="lost").length;
  const closed=won+lost;
  const actions=[];
  if(!rows.length) actions.push({title:"Start with a clear enquiry path",detail:"No enquiries are saved in this CRM yet. Share your public enquiry link with existing customers and on your permitted business channels; this is an action, not a promise of leads.",target:"share",label:"Copy enquiry link"});
  if(newRows.length) actions.push({title:"Respond to new enquiries first",detail:newRows.length+" enquiry record(s) are marked New. Review the actual message and reply promptly; use the reply draft only after checking it.",target:"crm",label:"Review new enquiries"});
  if(overdue.length) actions.push({title:"Recover overdue follow-ups",detail:overdue.length+" open enquiry record(s) have a reminder at or before the current time. Review the context before contacting anyone.",target:"crm",label:"Review follow-ups"});
  if(missingContact.length) actions.push({title:"Complete contact details where available",detail:missingContact.length+" open record(s) have neither a phone number nor an email saved. Check the original enquiry; do not guess missing details.",target:"crm",label:"Review CRM records"});
  if(closed<5) actions.push({title:"Build a reliable conversion baseline",detail:"There are "+closed+" closed outcomes recorded. Fewer than five is too little for a useful conversion-rate diagnosis; update Won or Lost only when the real outcome is known.",target:"crm",label:"Update real outcomes"});
  else actions.push({title:"Review recorded outcomes",detail:won+" Won and "+lost+" Lost out of "+closed+" closed enquiries ("+(won/closed*100).toFixed(1)+"% won among closed records). This describes saved CRM records, not future sales probability.",target:"crm",label:"Review CRM outcomes"});
  return {metrics:{total:rows.length,open:open.length,overdue:overdue.length,missingContact:missingContact.length,won,lost,closed},actions};
 }
 root.UrbanLeadsSalesCoach={buildReport};
})(typeof window!=="undefined"?window:globalThis);
