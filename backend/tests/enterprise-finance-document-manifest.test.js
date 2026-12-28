import test from "node:test";
import assert from "node:assert/strict";
import { buildFinanceDocumentManifest, transitionFinanceDocument } from "../../leadpilot/enterprise/finance-document-manifest.js";

const ids = { businessId: "123e4567-e89b-42d3-a456-426614174000", documentId: "123e4567-e89b-42d3-a456-426614174001", actorId: "123e4567-e89b-42d3-a456-426614174002" };
const good = { ...ids, filename: "invoice-dec.pdf", mimeType: "application/pdf", byteSize: 2048, sha256: "a".repeat(64), createdAt: "2026-12-08T10:00:00.000Z" };

test("creates private tenant-prefixed document manifest", () => {
  const result = buildFinanceDocumentManifest(good);
  assert.equal(result.ok, true);
  assert.equal(result.manifest.storageKey, ids.businessId + "/" + ids.documentId + "/source.pdf");
  assert.equal(result.manifest.status, "quarantined");
  assert.equal(result.manifest.publicUrlAllowed, false);
});
test("rejects unsafe names, unsupported MIME, invalid hash and excessive size", () => {
  assert.equal(buildFinanceDocumentManifest({ ...good, filename: "../secret.pdf" }).error, "unsafe_filename");
  assert.equal(buildFinanceDocumentManifest({ ...good, mimeType: "application/octet-stream" }).error, "unsupported_document_mime");
  assert.equal(buildFinanceDocumentManifest({ ...good, sha256: "not-a-hash" }).error, "sha256_required");
  assert.equal(buildFinanceDocumentManifest({ ...good, byteSize: 15 * 1024 * 1024 + 1 }).error, "document_size_out_of_range");
});
test("requires UUID tenant, document and actor identifiers", () => {
  assert.equal(buildFinanceDocumentManifest({ ...good, businessId: "../../other" }).error, "valid_tenant_document_actor_ids_required");
});
test("moves quarantined document to review and records audit", () => {
  const current = { ...buildFinanceDocumentManifest(good).manifest, documentId: ids.documentId };
  const result = transitionFinanceDocument(current, { businessId: ids.businessId, actorId: ids.actorId, toStatus: "ready_for_review", at: "2026-12-08T10:05:00.000Z" });
  assert.equal(result.ok, true);
  assert.equal(result.document.status, "ready_for_review");
  assert.equal(result.auditEvent.eventType, "finance_document_status_changed");
});
test("blocks cross-tenant changes and invalid transitions", () => {
  const current = { ...buildFinanceDocumentManifest(good).manifest, documentId: ids.documentId };
  assert.equal(transitionFinanceDocument(current, { businessId: "123e4567-e89b-42d3-a456-426614174003", actorId: ids.actorId, toStatus: "ready_for_review", at: "2026-12-08T10:05:00Z" }).error, "tenant_scope_mismatch");
  const attached = { ...current, status: "attached_to_invoice" };
  assert.equal(transitionFinanceDocument(attached, { businessId: ids.businessId, actorId: ids.actorId, toStatus: "ready_for_review", at: "2026-12-08T10:05:00Z" }).error, "document_transition_not_allowed");
});
test("requires a reason to reject and does not enable public URLs", () => {
  const current = { ...buildFinanceDocumentManifest(good).manifest, documentId: ids.documentId };
  assert.equal(transitionFinanceDocument(current, { businessId: ids.businessId, actorId: ids.actorId, toStatus: "rejected", at: "2026-12-08T10:05:00Z" }).error, "rejection_reason_required");
  const result = transitionFinanceDocument(current, { businessId: ids.businessId, actorId: ids.actorId, toStatus: "rejected", reason: "Invalid file", at: "2026-12-08T10:05:00Z" });
  assert.equal(result.document.publicUrlAllowed, false);
});
