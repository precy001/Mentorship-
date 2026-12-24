import { test } from "node:test";
import assert from "node:assert/strict";
import { displayReferralCode, referralMessage, whatsAppShareUrl } from "./referral.ts";

test("the shared message carries the link and the code", () => {
  const text = referralMessage({ code: "K7PQ4ZMB", link: "https://api.example.com/api/v1/r/K7PQ4ZMB" });
  assert.match(text, /https:\/\/api\.example\.com\/api\/v1\/r\/K7PQ4ZMB/);
  assert.match(text, /My referral code: K7PQ4ZMB/);
});

test("WhatsApp opens with the message ready and no number chosen", () => {
  const url = whatsAppShareUrl("Hi & welcome\nline two");
  assert.equal(url, "https://wa.me/?text=Hi%20%26%20welcome%0Aline%20two");
});

test("codes are shown in two groups of four", () => {
  assert.equal(displayReferralCode("K7PQ4ZMB"), "K7PQ 4ZMB");
  assert.equal(displayReferralCode("ABC"), "ABC");
});
