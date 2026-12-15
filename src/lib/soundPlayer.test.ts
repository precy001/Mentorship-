import assert from "node:assert/strict";
import test from "node:test";
import { restartingPlayer, type PlayerLike } from "./soundPlayer.ts";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
type Status = { playing?: boolean; didJustFinish?: boolean };

/**
 * Behaves like the real players. Rewinding takes a moment, and a sound played from the end is silent.
 * `android: true` adds Android's behaviour: after finishing, the player still wants to play, so a rewind starts
 * it again by itself (iPhone players stop).
 */
class FakePlayer implements PlayerLike {
  currentTime = 0;
  playing = false;
  readonly duration = 0.16;
  /** Every time sound actually came out, and where it started. */
  starts: number[] = [];
  private wantsToPlay = false;
  private listeners: ((status: Status) => void)[] = [];
  private readonly android: boolean;
  constructor(android: boolean) { this.android = android; }
  addListener(_event: "playbackStatusUpdate", listener: (status: Status) => void) { this.listeners.push(listener); }
  private emit(status: Status) { this.listeners.forEach((listener) => listener(status)); }
  private start() {
    this.starts.push(this.currentTime);
    if (this.currentTime >= this.duration) return; // at the end: silence
    this.playing = true;
    this.emit({ playing: true });
    setTimeout(() => {
      if (!this.playing) return;
      this.playing = false;
      this.currentTime = this.duration;
      if (!this.android) this.wantsToPlay = false;
      this.emit({ playing: false, didJustFinish: true });
    }, 5);
  }
  play() { this.wantsToPlay = true; this.start(); }
  pause() { this.wantsToPlay = false; this.playing = false; }
  seekTo(seconds: number) {
    return new Promise<void>((resolve) => setTimeout(() => {
      this.currentTime = seconds;
      if (this.wantsToPlay && !this.playing) this.start(); // Android: a rewind resumes playback
      resolve();
    }, 2));
  }
  heard() { return this.starts.filter((start) => start < this.duration).length; }
}

/** The previous version: rewinds whenever a sound finishes. */
function previousVersion(player: FakePlayer) {
  player.addListener("playbackStatusUpdate", (status) => { if (status.didJustFinish) void player.seekTo(0); });
  return { play: async () => { if (player.playing) player.pause(); if (player.currentTime > 0.01) await player.seekTo(0); player.play(); } };
}

test("the previous version loops forever on Android (the bug testers heard)", async () => {
  const player = new FakePlayer(true);
  await previousVersion(player).play();
  await wait(120);
  assert.ok(player.heard() > 5, `expected a loop, heard ${player.heard()} times`);
  player.pause();
});

for (const android of [true, false]) {
  const platform = android ? "Android" : "iPhone";

  test(`${platform}: one sound per message, every time`, async () => {
    const player = new FakePlayer(android);
    const sound = restartingPlayer(player);
    for (let i = 0; i < 5; i += 1) { await sound.play(); await wait(20); }
    await wait(100);
    assert.equal(player.heard(), 5);
  });

  test(`${platform}: two quick messages each play once, from the start`, async () => {
    const player = new FakePlayer(android);
    const sound = restartingPlayer(player);
    await Promise.all([sound.play(), sound.play()]);
    await wait(100);
    assert.equal(player.heard(), 2);
  });

  test(`${platform}: stop() silences a sound at once and nothing restarts it`, async () => {
    const player = new FakePlayer(android);
    const sound = restartingPlayer(player);
    await sound.play();
    sound.stop();
    await wait(100);
    assert.equal(player.playing, false);
    assert.equal(player.heard(), 1);
  });
}

test("a sound that starts without being asked for is switched off", async () => {
  let clock = 0;
  const player = new FakePlayer(true);
  restartingPlayer(player, () => clock);
  clock = 10_000;
  player.play(); // something else starts it
  await wait(1);
  assert.equal(player.playing, false);
});
