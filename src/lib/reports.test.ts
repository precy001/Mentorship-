import assert from "node:assert/strict";
import test from "node:test";
import { reportSummaryText } from "./reports.ts";

const report = {
  period: { days: 30 as const, since: "2026-11-24T00:00:00.000Z" },
  sessions: { completed: 7, appointments: 5, discussions: 2 },
  menteeFeedback: { total: 4, followUp: 1, averageEngagement: 3.8, awaiting: 3, byProgress: { GOOD_PROGRESS: 3, SOME_PROGRESS: 0, NEEDS_SUPPORT: 1 }, recent: [{ id: "f1", createdAt: "2026-12-20T10:00:00Z", engagement: 2, progress: "NEEDS_SUPPORT" as const, notes: "Private note about the mentee", followUp: true, mentor: "Mentor One", member: "Tolu", session: { kind: "appointment" as const, title: "Appointment" } }] },
  memberRatings: { total: 6, approved: 4, pending: 2, rejected: 0, averageApproved: 4.5, recent: [] },
  mentors: [
    { id: "a", name: "Mentor One", email: "one@x.com", status: "ACTIVE", overallRating: 4.4, overallRatingCount: 10, ratingsInPeriod: 4, averageInPeriod: 4.5, ratingsAwaitingReview: 0, sessionsCompleted: 7, feedbackGiven: 4 },
    { id: "b", name: "Quiet Mentor", email: "two@x.com", status: "ACTIVE", overallRating: null, overallRatingCount: 0, ratingsInPeriod: 0, averageInPeriod: null, ratingsAwaitingReview: 0, sessionsCompleted: 0, feedbackGiven: 0 },
  ],
  referrals: { joined: 6, awaitingVerification: 2, topReferrers: [] },
};

test("the shared summary has the totals for the period", () => {
  const text = reportSummaryText(report);
  assert.match(text, /the last 30 days/);
  assert.match(text, /Sessions completed: 7 \(5 appointments, 2 discussions\)/);
  assert.match(text, /Flagged for follow-up: 1/);
  assert.match(text, /average 4\.5\/5/);
  assert.match(text, /Refer a friend: 6/);
  assert.match(text, /- Mentor One: 7 sessions, 4 feedback given, 4 new ratings \(avg 4\.5\)/);
});

test("it leaves out mentors with nothing in the period, and never includes mentors' private notes", () => {
  const text = reportSummaryText(report);
  assert.doesNotMatch(text, /Quiet Mentor/);
  assert.doesNotMatch(text, /Private note/);
});

test("12 months reads naturally", () => {
  assert.match(reportSummaryText({ ...report, period: { days: 365, since: report.period.since } }), /the last 12 months/);
});

test("the summary names the LGA it covers", () => {
  assert.match(reportSummaryText(report), /· every LGA/);
  assert.match(reportSummaryText({ ...report, area: { state: "Lagos", lga: "Ikorodu" } }), /· Ikorodu LGA, Lagos/);
});
