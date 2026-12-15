/**
 * Plays a short sound from the start, once per request. Kept free of React Native so it can be unit tested.
 *
 * Two platform behaviours shape this:
 * - After a sound finishes, the player stays at the end; playing from there is silence. So each play rewinds first,
 *   and waits for the rewind (it takes a moment) before pressing play.
 * - On Android the player still "wants to play" after it finishes. Rewinding a player in that state starts it
 *   again by itself. An earlier version rewound after every finish, which on Android restarted the sound, which
 *   finished and rewound again: an endless loop that ignored the mute button and leaving the chat. So now the
 *   player is always paused before it is rewound, nothing happens when a sound finishes, and play() is the only
 *   thing that starts a sound.
 * As a last safety net, a sound that starts without being asked for is stopped straight away.
 */

/** The parts of an expo-audio player this needs. */
export type PlayerLike = {
  play(): void;
  pause(): void;
  seekTo(seconds: number): Promise<void>;
  readonly currentTime: number;
  readonly playing: boolean;
  addListener?(event: "playbackStatusUpdate", listener: (status: { playing?: boolean; didJustFinish?: boolean }) => void): unknown;
};

/** How long after play() a "playing" report counts as expected. Longer than any sound we play. */
const EXPECTED_MS = 1500;

export type RestartingPlayer = { play(): Promise<void>; stop(): void };

export function restartingPlayer(player: PlayerLike, now: () => number = Date.now): RestartingPlayer {
  let queue: Promise<void> = Promise.resolve();
  let requestedAt = -Infinity;
  let stopped = false;
  const halt = () => { try { player.pause(); } catch { /* already stopped */ } };
  try {
    player.addListener?.("playbackStatusUpdate", (status) => {
      // A sound playing that nobody asked for (or after stop()) is switched off.
      if (status?.playing && (stopped || now() - requestedAt > EXPECTED_MS)) halt();
    });
  } catch { /* no status events on this platform: the steps below still prevent a loop */ }
  return {
    play: () => {
      stopped = false;
      queue = queue.then(async () => {
        if (stopped) return;
        requestedAt = now();
        halt(); // never rewind a player that wants to play: on Android that restarts it
        await player.seekTo(0);
        if (stopped) return;
        requestedAt = now();
        player.play();
      }).catch(() => {});
      return queue;
    },
    stop: () => {
      stopped = true;
      halt();
    },
  };
}
