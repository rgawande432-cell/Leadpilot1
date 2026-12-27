const STAGES = new Set(["worker","active_config_lookup","run_update","job_queue_update","provider_search","candidate_persistence","prospect_persistence","source_health","unknown"]);

export function classifySafeFailure(value) {
  const message = String(value || "").toLowerCase();
  if (!message) return "unknown";
  if (/429|rate.?limit|too many requests/.test(message)) return "rate_limited";
  if (/401|403|unauthori[sz]ed|forbidden|access denied/.test(message)) return "auth_or_access";
  if (/abort|timed? ?out|timeout|deadline/.test(message)) return "timeout";
  if (/connection reset|connection refused|fetch failed|network|socket|dns/.test(message)) return "network";
  if (/no rss|no parseable|empty response|missing results|blocked|consent page/.test(message)) return "empty_or_blocked_response";
  if (/database|postgres|supabase|rpc|sql/.test(message)) return "database";
  return "provider_or_worker_error";
}

/** Persist only bounded categorical diagnostics; never raw exception/provider text. */
export function safeFailureSummary(value, stage = "unknown") {
  const safeStage = STAGES.has(String(stage)) ? String(stage) : "unknown";
  return safeStage + ":" + classifySafeFailure(value);
}
