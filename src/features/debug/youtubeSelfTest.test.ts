import { describe, expect, it } from "vitest";
import { checkVideo, runSelfTest, type TestPlayer } from "./youtubeSelfTest";

const FAST = { playTimeoutMs: 200, seekTimeoutMs: 200, pollMs: 5 };

/** A fake player: time advances by 1 s on every read, like a playing video. */
function fakePlayer(opts: { errorFor?: Record<string, number>; stuck?: boolean } = {}) {
  let time = 0;
  let errs: number[] = [];
  const player: TestPlayer = {
    loadVideo(id) {
      time = 0;
      errs = opts.errorFor?.[id] ? [opts.errorFor[id]] : [];
    },
    seekTo(s) {
      time = s;
    },
    getCurrentTime() {
      if (!opts.stuck && errs.length === 0) time += 1;
      return time;
    },
    getDuration: () => 600,
    errors: () => errs,
  };
  return player;
}

describe("checkVideo", () => {
  it("passes when the video plays and seeks", async () => {
    const result = await checkVideo(fakePlayer(), "ok", FAST);
    expect(result).toMatchObject({ videoId: "ok", plays: true, seeks: true, durationSeconds: 600 });
    expect(result.error).toBeUndefined();
  });

  it("reports the player error, e.g. 153", async () => {
    const result = await checkVideo(fakePlayer({ errorFor: { bad: 153 } }), "bad", FAST);
    expect(result.plays).toBe(false);
    expect(result.errorCode).toBe(153);
    expect(result.error).toMatch(/Referer/);
  });

  it("reports a video that never starts", async () => {
    const result = await checkVideo(fakePlayer({ stuck: true }), "slow", FAST);
    expect(result).toMatchObject({ plays: false, error: "Didn't start playing in time" });
  });
});

describe("runSelfTest", () => {
  it("passes only if every video passes", async () => {
    const good = await runSelfTest(fakePlayer(), ["a", "b"], FAST);
    expect(good.allPassed).toBe(true);
    expect(good.results).toHaveLength(2);

    const bad = await runSelfTest(fakePlayer({ errorFor: { b: 150 } }), ["a", "b"], FAST);
    expect(bad.allPassed).toBe(false);
    expect(bad.results[1].errorCode).toBe(150);
  });
});
