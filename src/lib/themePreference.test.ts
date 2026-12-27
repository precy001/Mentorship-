import assert from "node:assert/strict";
import test from "node:test";
import { resolveScheme, THEME_LABELS, THEME_PREFERENCES } from "./themePreference.ts";

test("Automatic follows the phone", () => {
  assert.equal(resolveScheme("system", "dark"), "dark");
  assert.equal(resolveScheme("system", "light"), "light");
  assert.equal(resolveScheme("system", null), "light");
  assert.equal(resolveScheme("system", undefined), "light");
});

test("Light and Dark ignore the phone", () => {
  assert.equal(resolveScheme("light", "dark"), "light");
  assert.equal(resolveScheme("dark", "light"), "dark");
});

test("every choice has a label", () => {
  assert.deepEqual(THEME_PREFERENCES.map((p) => THEME_LABELS[p]), ["Automatic", "Light", "Dark"]);
});
