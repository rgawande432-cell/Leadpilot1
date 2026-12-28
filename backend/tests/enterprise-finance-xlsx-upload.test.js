import test from "node:test";
import assert from "node:assert/strict";
import { validateInvoiceXlsxUpload } from "../../leadpilot/enterprise/finance-xlsx-upload.js";

const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
function makeZip(entries) {
  const enc = new TextEncoder();
  const locals = [], centrals = [];
  let localOffset = 0;
  for (const [name, body] of entries) {
    const n = enc.encode(name), b = enc.encode(body);
    const local = new Uint8Array(30 + n.length + b.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(6, 0, true);
    lv.setUint32(18, b.length, true); lv.setUint32(22, b.length, true);
    lv.setUint16(26, n.length, true); local.set(n, 30); local.set(b, 30 + n.length);
    locals.push(local);
    const central = new Uint8Array(46 + n.length), cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(10, 0, true);
    cv.setUint32(20, b.length, true); cv.setUint32(24, b.length, true);
    cv.setUint16(28, n.length, true); cv.setUint32(42, localOffset, true);
    central.set(n, 46); centrals.push(central); localOffset += local.length;
  }
  const centralSize = centrals.reduce((n, x) => n + x.length, 0);
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true); ev.setUint32(12, centralSize, true);
  ev.setUint32(16, localOffset, true);
  const all = [...locals, ...centrals, end], result = new Uint8Array(all.reduce((n, x) => n + x.length, 0));
  let p = 0; for (const part of all) { result.set(part, p); p += part.length; }
  return result;
}
const valid = () => makeZip([["[Content_Types].xml", "types"], ["xl/workbook.xml", "workbook"]]);
const meta = { filename: "invoices.xlsx", contentType: mime };

test("accepts a structurally valid XLSX ZIP package for parsing", () => {
  const result = validateInvoiceXlsxUpload(valid(), meta);
  assert.equal(result.status, "accepted_for_parsing");
  assert.equal(result.metadata.parserInvoked, false);
});
test("rejects empty, non-byte, and oversized input", () => {
  assert.equal(validateInvoiceXlsxUpload(null, meta).errors[0].code, "file_bytes_invalid");
  assert.equal(validateInvoiceXlsxUpload(new Uint8Array(), meta).errors[0].code, "file_empty");
  assert.equal(validateInvoiceXlsxUpload(new Uint8Array(10 * 1024 * 1024 + 1), meta).errors[0].code, "file_size_limit_exceeded");
});
test("rejects invalid filename and MIME type", () => {
  assert.equal(validateInvoiceXlsxUpload(valid(), { ...meta, filename: "invoice.xlsm" }).errors[0].code, "xlsx_filename_invalid");
  assert.equal(validateInvoiceXlsxUpload(valid(), { ...meta, contentType: "text/html" }).errors[0].code, "xlsx_mime_type_invalid");
});
test("rejects non-ZIP data and missing workbook package parts", () => {
  assert.equal(validateInvoiceXlsxUpload(new Uint8Array([1,2,3]), meta).errors[0].code, "zip_signature_invalid");
  assert.equal(validateInvoiceXlsxUpload(makeZip([["random.txt", "x"]]), meta).errors[0].code, "xlsx_package_parts_missing");
});
test("rejects macro and external-link package entries", () => {
  assert.equal(validateInvoiceXlsxUpload(makeZip([["[Content_Types].xml","x"],["xl/workbook.xml","x"],["xl/vbaProject.bin","x"]]), meta).errors[0].code, "macro_or_external_link_content_rejected");
  assert.equal(validateInvoiceXlsxUpload(makeZip([["[Content_Types].xml","x"],["xl/workbook.xml","x"],["xl/externalLinks/link1.xml","x"]]), meta).errors[0].code, "macro_or_external_link_content_rejected");
});
test("rejects path traversal entries", () => {
  assert.equal(validateInvoiceXlsxUpload(makeZip([["[Content_Types].xml","x"],["xl/workbook.xml","x"],["../evil.txt","x"]]), meta).errors[0].code, "zip_path_traversal_rejected");
});
test("rejects encrypted entries", () => {
  const bytes = valid();
  const view = new DataView(bytes.buffer);
  const central = bytes.findIndex((_, i) => i + 4 <= bytes.length && view.getUint32(i, true) === 0x02014b50);
  view.setUint16(central + 8, 1, true);
  assert.equal(validateInvoiceXlsxUpload(bytes, meta).errors[0].code, "encrypted_zip_entry_unsupported");
});
test("does not claim to decode or authenticate invoices", () => {
  const result = validateInvoiceXlsxUpload(valid(), meta);
  assert.equal(result.metadata.parserInvoked, false);
  assert.match(result.disclaimer, /human review/i);
});
