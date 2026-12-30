import { test } from "node:test";
import assert from "node:assert/strict";
import { auditSummary } from "./audit.ts";

test("a deleted account says whose it was", () => {
  assert.equal(
    auditSummary({ action: "ACCOUNT_DELETED", metadata: { name: "Grace Okafor", email: "grace@example.com", role: "COUNSELLOR", lga: "Ikorodu" } }),
    "Grace Okafor (grace@example.com) · Mentor · Ikorodu LGA",
  );
  assert.equal(auditSummary({ action: "ACCOUNT_DELETED", metadata: {} }), "An account");
});

test("role and status changes show from and to", () => {
  assert.equal(auditSummary({ action: "USER_ROLE_CHANGED", metadata: { from: "MEMBER", to: "ADMIN", lga: "Ikorodu" } }), "Member → Admin · Ikorodu LGA");
  assert.equal(auditSummary({ action: "USER_STATUS_CHANGED", metadata: { from: "ACTIVE", to: "SUSPENDED" } }), "Active → Suspended");
});

test("other entries show a title when there is one, otherwise nothing", () => {
  assert.equal(auditSummary({ action: "NEWS_DELETED", metadata: { title: "Clinic on Saturday" } }), "Clinic on Saturday");
  assert.equal(auditSummary({ action: "TOPIC_CREATED", metadata: null }), null);
});
