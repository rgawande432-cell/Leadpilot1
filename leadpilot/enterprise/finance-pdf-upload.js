/**
 * UrbanLeads Finance — PDF document preflight.
 * Header/structure and active-content screening only; no PDF parsing or OCR.
 */
const MAX_BYTES = 15 * 1024 * 1024;
const MAX_PAGES = 100;
const latin = bytes => new TextDecoder("latin1").decode(bytes);
const reject = code => ({ status: "rejected", errors: [{ code }], metadata: null });

export function validateInvoicePdfUpload(input, metadata = {}) {
  const bytes = input instanceof Uint8Array ? input : input instanceof ArrayBuffer ? new Uint8Array(input) : null;
  if (!bytes) return reject("file_bytes_invalid");
  if (!bytes.length) return reject("file_empty");
  if (bytes.length > MAX_BYTES) return reject("file_size_limit_exceeded");
  const filename = String(metadata.filename || "").trim();
  if (!/^[^\\/\\0]+\\.pdf$/i.test(filename) || filename.length > 180) return reject("pdf_filename_invalid");
  const mime = String(metadata.contentType || "").toLowerCase().split(";")[0].trim();
  if (mime && !["application/pdf", "application/octet-stream"].includes(mime)) return reject("pdf_mime_type_invalid");
  const source = latin(bytes);
  if (!source.startsWith("%PDF-")) return reject("pdf_header_invalid");
  if (!source.includes("%%EOF")) return reject("pdf_eof_missing");
  if (/\/Encrypt\b/.test(source)) return reject("encrypted_pdf_unsupported");
  const dangerous = [
    [/\/JavaScript\b|\/JS\s*\(/, "pdf_javascript_rejected"],
    [/\/Launch\b/, "pdf_launch_action_rejected"],
    [/\/EmbeddedFile\b|\/Filespec\b/, "pdf_embedded_file_rejected"],
    [/\/OpenAction\b|\/AA\b/, "pdf_automatic_action_rejected"]
  ];
  for (const [pattern, code] of dangerous) if (pattern.test(source)) return reject(code);
  const pageCount = (source.match(/\/Type\s*\/Page\b/g) || []).length;
  if (pageCount > MAX_PAGES) return reject("pdf_page_limit_exceeded");
  if (pageCount === 0) return reject("pdf_page_objects_missing");
  return {
    status: "accepted_for_text_extraction",
    errors: [],
    metadata: { filename, byteLength: bytes.length, pageCount, parserInvoked: false, ocrInvoked: false },
    disclaimer: "PDF preflight only. Text extraction, OCR, authenticity checks and human review remain separate stages."
  };
}
