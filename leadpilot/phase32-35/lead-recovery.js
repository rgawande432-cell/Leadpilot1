(function(root){
  "use strict";
  const CLOSED=new Set(["won","lost"]);
  function classifyRecovery(leads,nowValue){
    const now=nowValue instanceof Date?nowValue:new Date(nowValue||Date.now());
    const open=(Array.isArray(leads)?leads:[]).filter(l=>!CLOSED.has(String(l.status||"").toLowerCase()));
    const overdue=[],unscheduled=[],upcoming=[];
    open.forEach(lead=>{
      if(lead.followup_at){
        const at=new Date(lead.followup_at);
        if(Number.isNaN(at.getTime()))unscheduled.push(lead);
        else if(at.getTime()<=now.getTime())overdue.push(lead);
        else upcoming.push(lead);
      }else if(["new","qualified","contacted","follow-up"].includes(String(lead.status||"").toLowerCase())){
        unscheduled.push(lead);
      }
    });
    const byDate=(a,b)=>new Date(a.followup_at||0)-new Date(b.followup_at||0);
    overdue.sort(byDate);
    upcoming.sort(byDate);
    return {overdue,unscheduled,upcoming,needsAttention:overdue.length+unscheduled.length};
  }
  function defaultReminderISO(nowValue){
    const date=nowValue instanceof Date?new Date(nowValue.getTime()):new Date(nowValue||Date.now());
    date.setDate(date.getDate()+1);
    date.setHours(10,0,0,0);
    return date.toISOString();
  }
  root.UrbanLeadsRecovery={classifyRecovery,defaultReminderISO};
})(typeof window!=="undefined"?window:globalThis);
