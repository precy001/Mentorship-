import assert from "node:assert/strict";
import test from "node:test";
import { mentorWording, roleLabel } from "./format.ts";

test("audit names read as mentor and mentoring", () => {
  assert.equal(mentorWording("COUNSELLOR INVITED WHATSAPP"), "MENTOR INVITED WHATSAPP");
  assert.equal(mentorWording("COUNSELLING TOPIC CREATED"), "MENTORING TOPIC CREATED");
  assert.equal(mentorWording("Counsellors and counselling"), "Mentors and mentoring");
  assert.equal(mentorWording("Discussion message sent"), "Discussion message sent");
});

test("the counsellor role is shown as Mentor", () => {
  assert.equal(roleLabel("COUNSELLOR"), "Mentor");
  assert.equal(roleLabel("MEMBER"), "Member");
});
