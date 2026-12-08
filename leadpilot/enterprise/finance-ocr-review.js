/**
 * UrbanLeads Finance — OCR result quality gate.
 * Accepts OCR output from a separately deployed, approved OCR engine.
 * This module does not invoke OCR or infer missing values.
 */
const MAX_FIELDS = 80;
const MAX_TEXT = 2_000_000;
const reject = code => ({ status: "rejected", fields: [], errors: [{ code }] });

export function reviewInvoiceOcrResult(result, options = {}) {
  if (!result || !Array.isArray(result.fields)) return reject("ocr_fields_required");
  if (result.fields.length > MAX_FIELDS) return reject("ocr_field_limit_exceeded");
  const threshold = Number.isFinite(options.minimumConfidence) ? Math.min(1, Math.max(0, options.minimumConfidence)) : 0.85;
  let totalText = 0;
  const fields = result.fields.map(field => {
    const value = String(field?.value ?? "").trim();
    totalText += value.length;
    const confidence = Number(field?.confidence);
    const validConfidence = Number.isFinite(confidence) && confidence >= 0 && confidence <= 1;
    const accepted = validConfidence && confidence >= threshold && value.length > 0;
    return {
      name: String(field?.name ?? "").slice(0, 80),
      value: accepted ? value : "",
      candidateValue: value,
      confidence: validConfidence ? confidence : null,
      status: accepted ? "candidate" : "manual_review",
      reason: !validConfidence ? "confidence_missing_or_invalid" : confidence < threshold ? "confidence_below_threshold" : !value ? "empty_ocr_value" : null
    };
  });
  if (totalText > MAX_TEXT) return reject("ocr_text_limit_exceeded");
  const pageCount = Number(result.pageCount || 0);
  if (!Number.isInteger(pageCount) || pageCount < 1 || pageCount > 100) return reject("ocr_page_count_invalid");
  const lowConfidence = fields.filter(field => field.status !== "candidate").length;
  return {
    status: lowConfidence ? "review_required" : "candidate_fields_ready",
    fields,
    summary: { total: fields.length, accepted: fields.length - lowConfidence, manualReview: lowConfidence, minimumConfidence: threshold },
    pageCount,
    decision: "human_review_required",
    paymentAction: "none",
    disclaimer: "OCR confidence is not proof of correctness. Verify all candidate fields against the source document; no invoice was saved and no payment was initiated."
  };
}
