/**
 * Validate model output before it can influence buyer qualification.
 * The model may only lower confidence or mark a heuristic candidate as research;
 * it can never create evidence, contacts, source dates, locality, or promote a weak item.
 */
export function normalizeAiAnalysis(rawItems, expectedCount) {
  if (!Array.isArray(rawItems) || !Number.isInteger(expectedCount) || expectedCount < 0) return null;
  const seen = new Set();
  const normalized = [];
  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    // JSON model IDs must be actual integers. Number(null), Number(""), and
    // Number(false) all coerce to zero and could otherwise attach output to item 0.
    if (typeof raw.id !== "number" || !Number.isInteger(raw.id)) continue;
    const id = raw.id;
    if (id < 0 || id >= expectedCount || seen.has(id)) continue;
    seen.add(id);
    const rawScore = raw.relevance_score;
    const relevance_score = typeof rawScore === "number" && Number.isFinite(rawScore)
      ? Math.max(0, Math.min(100, Math.round(rawScore)))
      : 0;
    const rawIntent = String(raw.intent_type || "").toLowerCase();
    const intent_type = ["explicit", "question", "research"].includes(rawIntent)
      ? rawIntent
      : "research";
    normalized.push({
      id,
      relevance_score,
      intent_type,
      summary: String(raw.summary || "").trim().slice(0, 500),
      reason: String(raw.reason || "").trim().slice(0, 500),
    });
  }
  return normalized.sort((a, b) => a.id - b.id);
}
