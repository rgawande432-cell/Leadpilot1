export function isSourceCoolingDown(health,now=Date.now(),threshold=2,cooldownMs=30*60*1000){
 if(!health)return false;const failures=Number(health.consecutive_failures||0);if(failures<threshold||health.status!=="failed")return false;
 const checked=Date.parse(health.last_checked_at||"");if(!Number.isFinite(checked))return false;
 const elapsed=now-checked;return elapsed>=0&&elapsed<cooldownMs;
}
export function sourceRunStatus(enabled,successes,failures,coolingDown=false){
 if(!enabled)return "disabled";if(coolingDown&&successes===0)return "not_connected";
 if(successes>0)return failures>0?"degraded":"healthy";return failures>0?"failed":"not_connected";
}

export function allAttemptedSourcesFailed(attempts=[]){
 const rows=Array.isArray(attempts)?attempts:[];
 return rows.length>0&&rows.every((row)=>Number(row?.successes||0)===0&&Number(row?.failures||0)>0);
}
