const strictCount=(value)=>{
 if(typeof value!=="number"&&!(typeof value==="string"&&value.trim()!==""))return null;
 const count=Number(value);
 return Number.isFinite(count)&&count>=0?count:null;
};

export function isSourceCoolingDown(health,now=Date.now(),threshold=2,cooldownMs=30*60*1000){
 if(!health||typeof health!=="object"||Array.isArray(health))return false;
 const failures=strictCount(health.consecutive_failures),minimum=strictCount(threshold),duration=strictCount(cooldownMs);
 if(failures===null||minimum===null||duration===null||minimum===0||duration===0||failures<minimum||health.status!=="failed")return false;
 if(typeof now!=="number"||!Number.isFinite(now))return false;
 if(typeof health.last_checked_at!=="string"||!health.last_checked_at.trim())return false;
 const checked=Date.parse(health.last_checked_at);
 if(!Number.isFinite(checked))return false;
 const elapsed=now-checked;
 return elapsed>=0&&elapsed<duration;
}
export function sourceRunStatus(enabled,successes,failures,coolingDown=false){
 if(enabled!==true)return "disabled";
 const successful=strictCount(successes),failed=strictCount(failures);
 if(successful===null||failed===null)return successful!==null&&successful>0?"degraded":"not_connected";
 if(coolingDown===true&&successful===0)return "not_connected";
 if(successful>0)return failed>0?"degraded":"healthy";
 return failed>0?"failed":"not_connected";
}

export function allAttemptedSourcesFailed(attempts=[]){
 const rows=Array.isArray(attempts)?attempts:[];
 return rows.length>0&&rows.every((row)=>{
  if(!row||typeof row!=="object"||Array.isArray(row))return false;
  const successes=strictCount(row.successes),failures=strictCount(row.failures);
  return successes===0&&failures!==null&&failures>0;
 });
}
