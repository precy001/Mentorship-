import { test } from "node:test";
import assert from "node:assert/strict";
import { areaMatches, areaShortName, areaTitle, isCouncilArea } from "./areas.ts";

const ijede = { state: "Lagos", lga: "Ikorodu", lcda: "Ijede LCDA" };
const council = { state: "Lagos", lga: "Ikorodu", lcda: "Ikorodu Local Government" };
const vi = { state: "Lagos", lga: "Eti-Osa", lcda: "Iru/Victoria Island LCDA" };

test("labels read like IKORODU (Ijede)", () => {
  assert.equal(areaTitle(ijede), "IKORODU (Ijede)");
  assert.equal(areaTitle(council), "IKORODU (Local Government)");
  assert.equal(areaShortName(vi), "Iru/Victoria Island");
  assert.equal(isCouncilArea(council), true);
  assert.equal(isCouncilArea(ijede), false);
});

test("search finds an area by LGA, LCDA, part of a name or several words", () => {
  assert.equal(areaMatches(ijede, ""), true);
  assert.equal(areaMatches(ijede, "ijede"), true);
  assert.equal(areaMatches(ijede, "IKORODU"), true);
  assert.equal(areaMatches(ijede, "ikorodu ije"), true);
  assert.equal(areaMatches(vi, "victoria"), true);
  assert.equal(areaMatches(vi, "etiosa"), true);
  assert.equal(areaMatches(vi, "eti osa"), true);
  assert.equal(areaMatches(ijede, "yaba"), false);
});
