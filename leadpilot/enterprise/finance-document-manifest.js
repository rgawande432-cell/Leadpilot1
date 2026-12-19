/**
 * UrbanLeads Finance — private document manifest and storage-key contract.
 * This validates metadata before a server-side Storage upload; it does not
 * upload files, create buckets, mint URLs, or replace database/RLS checks.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_MIME = new Set(["application/pdf", "text/csv", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"]);
const MAX_BYTES = 15 * 1024 * 1024;
const STATUSES = new Set(["quarantined", "ready_for_review", "attached_to_invoice", "rejected", "deleted"]);
const clean = (value, max = 160) => String(value ?? "").trim().slice(0, max);
const fail = code => ({ ok: false, error: code });

export function buildFinanceDocumentManifest(input = {}) {
  const businessId = clean(input.businessId, 64);
  const documentId = clean(input.documentId, 64);
  const actorId = clean(input.actorId, 64);
  const filename = clean(input.filename, 240);
  const mimeType = clean(input.mimeType, 120).toLowerCase();
  const byteSize = Number(input.byteSize);
  const sha256 = clean(input.sha256, 64).toLowerCase();
  if (!UUID.test(businessId) || !UUID.test(documentId) || !UUID.test(actorId)) return fail("valid_tenant_document_actor_ids_required");
  if (!filename || filename.includes("/") || filename.includes("\\") || Array.from(filename).some(ch => ch.charCodeAt(0) < 32) || filename === "." || filename === "..") return fail("unsafe_filename");
  if (!ALLOWED_MIME.has(mimeType)) return fail("unsupported_document_mime");
  if (!Number.isSafeInteger(byteSize) || byteSize < 1 || byteSize > MAX_BYTES) return fail("document_size_out_of_range");
  if (!/^[a-f0-9]{64}$/.test(sha256)) return fail("sha256_required");
  const extension = mimeType === "application/pdf" ? "pdf" : mimeType === "text/csv" ? "csv" : "xlsx";
  const storageKey = businessId + "/" + documentId + "/source." + extension;
  return {
    ok: true,
    manifest: {
      businessId,
      documentId,
      uploadedBy: actorId,
      originalFilename: filename,
      mimeType,
      byteSize,
      sha256,
      storageBucket: "urbanleads-finance-private",
      storageKey,
      status: "quarantined",
      createdAt: input.createdAt instanceof Date ? input.createdAt.toISOString() : clean(input.createdAt, 40),
      retentionClass: "financial_document",
      accessMode: "server_only",
      publicUrlAllowed: false
    }
  };
}

export function transitionFinanceDocument(current, command) {
  if (!current || !command) return fail("invalid_input");
  const businessId = clean(command.businessId, 64);
  const actorId = clean(command.actorId, 64);
  if (!UUID.test(businessId) || !UUID.test(actorId)) return fail("valid_tenant_actor_ids_required");
  if (clean(current.businessId, 64) !== businessId) return fail("tenant_scope_mismatch");
  const from = clean(current.status, 40);
  const to = clean(command.toStatus, 40);
  const allowed = {
    quarantined: new Set(["ready_for_review", "rejected"]),
    ready_for_review: new Set(["attached_to_invoice", "rejected"]),
    attached_to_invoice: new Set(["rejected"]),
    rejected: new Set(),
    deleted: new Set()
  };
  if (!STATUSES.has(from) || !STATUSES.has(to)) return fail("unknown_document_status");
  if (!allowed[from]?.has(to)) return fail("document_transition_not_allowed");
  if (to === "rejected" && clean(command.reason, 1000).length < 3) return fail("rejection_reason_required");
  const at = command.at instanceof Date ? command.at.toISOString() : clean(command.at, 40);
  if (!Number.isFinite(Date.parse(at))) return fail("valid_timestamp_required");
  return {
    ok: true,
    document: { ...current, status: to, updatedAt: at, updatedBy: actorId, publicUrlAllowed: false },
    auditEvent: { businessId, resourceId: clean(current.documentId, 64), actorId, eventType: "finance_document_status_changed", fromStatus: from, toStatus: to, occurredAt: at }
  };
}
