/**
 * UrbanLeads Finance — XLSX upload preflight.
 * Validates ZIP container metadata before any XLSX parser is invoked.
 * This is not an XLSX decoder and does not establish invoice authenticity.
 */
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_ENTRIES = 2000;
const MAX_ENTRY_BYTES = 10 * 1024 * 1024;
const MAX_EXPANDED_BYTES = 50 * 1024 * 1024;
const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;

const fail = code => ({ status: "rejected", errors: [{ code }], metadata: null });

function asBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  return null;
}
function findEocd(view) {
  const min = Math.max(0, view.byteLength - 22 - 65535);
  for (let offset = view.byteLength - 22; offset >= min; offset--) {
    if (view.getUint32(offset, true) === EOCD) {
      const commentLength = view.getUint16(offset + 20, true);
      if (offset + 22 + commentLength === view.byteLength) return offset;
    }
  }
  return -1;
}
function safeName(name) {
  const normalized = name.replace(/\\/g, "/");
  return !normalized.startsWith("/") && !/^[a-z]:/i.test(normalized) &&
    !normalized.split("/").some(part => part === "..");
}

export function validateInvoiceXlsxUpload(input, metadata = {}) {
  const bytes = asBytes(input);
  if (!bytes) return fail("file_bytes_invalid");
  if (!bytes.byteLength) return fail("file_empty");
  if (bytes.byteLength > MAX_FILE_BYTES) return fail("file_size_limit_exceeded");

  const filename = String(metadata.filename || "").trim();
  if (!/^[^\\/\\0]+\\.xlsx$/i.test(filename) || filename.length > 180) return fail("xlsx_filename_invalid");
  const mime = String(metadata.contentType || "").toLowerCase().split(";")[0].trim();
  const allowedMime = ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/octet-stream"];
  if (mime && !allowedMime.includes(mime)) return fail("xlsx_mime_type_invalid");

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 22 || view.getUint32(0, true) !== 0x04034b50) return fail("zip_signature_invalid");
  const eocd = findEocd(view);
  if (eocd < 0) return fail("zip_directory_missing");

  const disk = view.getUint16(eocd + 4, true);
  const centralDisk = view.getUint16(eocd + 6, true);
  const diskEntries = view.getUint16(eocd + 8, true);
  const totalEntries = view.getUint16(eocd + 10, true);
  const directorySize = view.getUint32(eocd + 12, true);
  const directoryOffset = view.getUint32(eocd + 16, true);
  if (disk !== 0 || centralDisk !== 0 || diskEntries !== totalEntries) return fail("multi_disk_zip_unsupported");
  if (totalEntries === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff) return fail("zip64_unsupported");
  if (totalEntries > MAX_ENTRIES) return fail("zip_entry_limit_exceeded");
  if (directoryOffset + directorySize > eocd || directoryOffset < 0) return fail("zip_directory_bounds_invalid");

  let offset = directoryOffset;
  let expandedBytes = 0;
  let hasWorkbook = false;
  let hasContentTypes = false;
  const names = [];
  for (let i = 0; i < totalEntries; i++) {
    if (offset + 46 > eocd || view.getUint32(offset, true) !== CENTRAL) return fail("zip_directory_entry_invalid");
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressed = view.getUint32(offset + 20, true);
    const uncompressed = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const entryEnd = offset + 46 + nameLength + extraLength + commentLength;
    if (entryEnd > eocd || !nameLength) return fail("zip_directory_entry_bounds_invalid");
    if (flags & 1) return fail("encrypted_zip_entry_unsupported");
    if (method !== 0 && method !== 8) return fail("zip_compression_unsupported");
    if (uncompressed > MAX_ENTRY_BYTES) return fail("zip_entry_size_limit_exceeded");
    expandedBytes += uncompressed;
    if (expandedBytes > MAX_EXPANDED_BYTES) return fail("zip_expanded_size_limit_exceeded");
    const name = new TextDecoder("utf-8", { fatal: false }).decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    if (!safeName(name)) return fail("zip_path_traversal_rejected");
    const lower = name.toLowerCase();
    if (/\\.(xlsm|bin)$/i.test(lower) || lower.includes("vbaproject") || lower.includes("externallinks/")) {
      return fail("macro_or_external_link_content_rejected");
    }
    if (lower === "xl/workbook.xml") hasWorkbook = true;
    if (lower === "[content_types].xml") hasContentTypes = true;
    names.push(name);
    offset = entryEnd;
  }
  if (offset !== directoryOffset + directorySize) return fail("zip_directory_size_mismatch");
  if (!hasWorkbook || !hasContentTypes) return fail("xlsx_package_parts_missing");

  return {
    status: "accepted_for_parsing",
    errors: [],
    metadata: {
      filename,
      byteLength: bytes.byteLength,
      zipEntries: totalEntries,
      expandedBytes,
      packagePartsValidated: true,
      parserInvoked: false
    },
    disclaimer: "Container preflight only. The file still requires a vetted XLSX parser and invoice-level human review."
  };
}
