import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

test("authentication validation and errors are English-only", () => {
  const legacyMessages = [
    "Valid email address enter karein.",
    "Password kam se kam 6 characters ka hona chahiye.",
    "Email ya password match nahi hua.",
    "Is email ka account pehle se hai.",
    "Bahut attempts ho gaye.",
    "Login nahi ho paya.",
    "Account ban gaya, lekin Supabase par email confirmation",
    "Internet check karke dobara try karein."
  ];
  for (const message of legacyMessages) assert.equal(html.includes(message), false, message);
  assert.ok(html.includes("Enter a valid email address."));
  assert.ok(html.includes("Password must be at least 6 characters long."));
  assert.ok(html.includes("Login failed. Please try again."));
});
