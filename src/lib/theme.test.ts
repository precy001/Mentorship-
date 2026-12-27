import { test } from "node:test";
import assert from "node:assert/strict";
import { applyColorScheme, colors, themed } from "./theme.ts";

/** React Native's development-mode freeze (Libraries/Utilities/deepFreezeAndThrowOnMutationInDev.js), applied to
 * every style passed to a native view. */
function deepFreezeLikeReactNative(object: any): any {
  if (typeof object !== "object" || object === null || Object.isFrozen(object) || Object.isSealed(object)) return object;
  const keys = Object.keys(object);
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(object, key)) {
      const value = object[key];
      Object.defineProperty(object, key, { get: () => value });
      Object.defineProperty(object, key, { set: () => { throw new Error(`You attempted to set the key \`${key}\``); } });
    }
  }
  Object.freeze(object);
  Object.seal(object);
  for (const key of keys) if (Object.prototype.hasOwnProperty.call(object, key)) deepFreezeLikeReactNative(object[key]);
  return object;
}

const makeCard = () => themed(() => ({ backgroundColor: colors.surface, borderColor: colors.cardBorder, borderRadius: 22, shadowOffset: { width: 0, height: 6 } }));

test("a themed style passed straight to a view survives React Native's freeze and can still be spread", () => {
  applyColorScheme("light");
  const card = makeCard();
  assert.doesNotThrow(() => deepFreezeLikeReactNative(card));
  let spread: Record<string, unknown> = {};
  assert.doesNotThrow(() => { spread = { ...card, borderRadius: 24 }; });
  assert.deepEqual(Object.keys(spread).sort(), ["backgroundColor", "borderColor", "borderRadius", "shadowOffset"]);
  assert.equal(spread.backgroundColor, colors.surface);
  assert.equal(spread.borderRadius, 24);
});

test("after the freeze it still follows light and dark mode", () => {
  applyColorScheme("light");
  const card = makeCard();
  const light = colors.surface;
  deepFreezeLikeReactNative(card);
  applyColorScheme("dark");
  try {
    assert.notEqual(colors.surface, light);
    assert.doesNotThrow(() => ({ ...card }));
    assert.equal(({ ...card } as Record<string, unknown>).backgroundColor, colors.surface);
    assert.equal((card as Record<string, unknown>).backgroundColor, colors.surface);
  } finally {
    applyColorScheme("light");
  }
});

test("Object.freeze on a themed style keeps its properties", () => {
  applyColorScheme("light");
  const card = makeCard();
  assert.doesNotThrow(() => Object.freeze(card));
  assert.equal(Object.keys(card).length, 4);
  assert.equal(({ ...card } as Record<string, unknown>).borderRadius, 22);
});

test("a set of themed styles switches with the scheme", () => {
  applyColorScheme("light");
  const styles = themed(() => ({ card: { backgroundColor: colors.surface } }));
  const light = styles.card.backgroundColor;
  applyColorScheme("dark");
  try {
    assert.notEqual(styles.card.backgroundColor, light);
    assert.equal(styles.card.backgroundColor, colors.surface);
    assert.deepEqual(Object.keys(styles), ["card"]);
  } finally {
    applyColorScheme("light");
  }
});
