import assert from "node:assert/strict";
import test from "node:test";
import { POLICY_DETAILS, POLICY_VERSION, policyPart, policyParts, signUpStatements, versionLine } from "./policyDocument.ts";

const allText = (details = POLICY_DETAILS) => JSON.stringify(policyParts(details));

test("all nine schedules are there, in order, with every section", () => {
  const parts = policyParts();
  assert.deepEqual(parts.map((part) => part.label), ["Schedule I", "Schedule II", "Schedule III", "Schedule IV", "Schedule V", "Schedule VI", "Schedule VII", "Schedule VIII", "Schedule IX"]);
  assert.equal(policyPart("terms")?.sections.length, 19);
  assert.equal(policyPart("privacy")?.sections.length, 10);
  assert.equal(policyPart("mentor-code")?.sections.length, 11);
  assert.equal(policyPart("complaints")?.sections.length, 7);
});

test("no blank or token is left in the text people read", () => {
  const text = allText();
  assert.doesNotMatch(text, /\[[A-Z]/, "a [PLACEHOLDER] from the original is still showing");
  assert.doesNotMatch(text, /\{\w+\}/, "a {token} was not filled");
  assert.match(text, /info@dabyles\.com\.ng/);
});

test("the original wording is kept", () => {
  const terms = JSON.stringify(policyPart("terms"));
  assert.match(terms, /The Platform is exclusively for people aged 18 years or older\./);
  assert.match(terms, /Report misconduct, safety concerns, fraud, privacy concerns or technical issues through info@dabyles\.com\.ng\. The App is not an emergency service/);
  assert.match(terms, /These Terms are governed by Nigerian law and, where applicable, the laws of Lagos State\./);
  assert.match(JSON.stringify(policyPart("governance")), /avoids unnecessary personal-data use\./);
});

test("details that are filled in later appear in the right places", () => {
  const details = { ...POLICY_DETAILS, phone: "+234 801 000 0000", privacyEmail: "privacy@example.ng", dataProtectionOfficer: "Data Protection Officer", effectiveDate: "1 January 2027" };
  const terms = JSON.stringify(policyPart("terms", details));
  assert.match(terms, /through info@dabyles\.com\.ng or \+234 801 000 0000\./);
  assert.match(terms, /Contact: info@dabyles\.com\.ng, 27, Obafemi Awolowo Way, Igbogbo, \+234 801 000 0000\./);
  const privacy = JSON.stringify(policyPart("privacy", details));
  assert.match(privacy, /Send requests to privacy@example\.ng\./);
  assert.match(privacy, /Privacy contact: Data Protection Officer, privacy@example\.ng, 27, Obafemi Awolowo Way, Igbogbo, \+234 801 000 0000\./);
  assert.match(JSON.stringify(policyPart("safeguarding", details)), /Reports may be made through info@dabyles\.com\.ng, \+234 801 000 0000 or 27, Obafemi Awolowo Way, Igbogbo\./);
  assert.equal(versionLine(details), `Version ${POLICY_VERSION} | Effective date 1 January 2027`);
});

test("optional consent wording stays hidden until it is used, as the policy says", () => {
  const titles = (details = POLICY_DETAILS) => policyPart("consent", details)?.sections.map((section) => section.title) ?? [];
  assert.ok(!titles().includes("Optional marketing consent — only if used"));
  assert.ok(!titles().includes("Other optional processing — only if applicable"));
  assert.ok(titles({ ...POLICY_DETAILS, marketingChannels: "email" }).includes("Optional marketing consent — only if used"));
  assert.equal(versionLine(), `Version ${POLICY_VERSION}`);
});

test("the two sign-up statements are the policy's own words", () => {
  const { terms, privacy } = signUpStatements();
  assert.equal(terms, "I confirm that I am at least 18 years old, the information I have supplied is accurate, and I have read and agree to the Platform Terms and Conditions and applicable User Codes and Policies.");
  assert.equal(privacy, "I acknowledge that I have been provided with the Platform Privacy Notice explaining how Igbogbo/Baiyeku LCDA processes my personal data, including purposes, lawful bases, recipients, retention, international transfers and my rights.");
});
