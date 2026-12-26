import { describePlayerError } from "@/lib/youtube/iframeApi";

/** Videos used to check that embedding works. */
export const TEST_VIDEOS = [
  { id: "M7lc1UVf-VE", label: "YouTube's own IFrame API demo" },
  { id: "aqz-KE-bpKQ", label: "Big Buck Bunny (Blender, 10 min)" },
  { id: "jNQXAC9IVRw", label: "Me at the zoo (19 s, very short)" },
  { id: "rfscVS0vtbw", label: "freeCodeCamp Python course (long, ~4 h)" },
] as const;

/** The few things the self-test needs from a player (a fake one in tests). */
export interface TestPlayer {
  loadVideo(videoId: string): void;
  seekTo(seconds: number): void;
  getCurrentTime(): number;
  getDuration(): number;
  /** Errors reported since the last `loadVideo`. */
  errors(): number[];
}

export interface VideoCheck {
  videoId: string;
  plays: boolean;
  seeks: boolean;
  error?: string;
  errorCode?: number;
  durationSeconds?: number;
}

export interface SelfTestReport {
  origin: string;
  userAgent: string;
  results: VideoCheck[];
  allPassed: boolean;
}

export interface Timing {
  playTimeoutMs: number;
  seekTimeoutMs: number;
  pollMs: number;
}

const DEFAULT_TIMING: Timing = { playTimeoutMs: 25_000, seekTimeoutMs: 15_000, pollMs: 250 };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Polls `check` until it returns true or the time is up. */
async function waitUntil(check: () => boolean, timeoutMs: number, pollMs: number) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (check()) return true;
    await sleep(pollMs);
  }
  return check();
}

/** Loads one video, waits until it plays, then seeks to the middle and checks the time. */
export async function checkVideo(
  player: TestPlayer,
  videoId: string,
  timing: Timing = DEFAULT_TIMING,
): Promise<VideoCheck> {
  player.loadVideo(videoId);

  const failed = () => player.errors().length > 0;
  const plays = await waitUntil(
    () => failed() || player.getCurrentTime() > 1,
    timing.playTimeoutMs,
    timing.pollMs,
  );

  if (failed()) {
    const code = player.errors()[0];
    return {
      videoId,
      plays: false,
      seeks: false,
      errorCode: code,
      error: describePlayerError(code),
    };
  }
  if (!plays) {
    return { videoId, plays: false, seeks: false, error: "Didn't start playing in time" };
  }

  const duration = player.getDuration();
  const target = Math.floor(Math.min(60, duration / 2));
  player.seekTo(target);
  const seeks = await waitUntil(
    () => Math.abs(player.getCurrentTime() - target) < 5,
    timing.seekTimeoutMs,
    timing.pollMs,
  );

  return {
    videoId,
    plays: true,
    seeks,
    durationSeconds: Math.round(duration),
    ...(seeks ? {} : { error: `Seek to ${target}s didn't arrive` }),
  };
}

/** Checks every video in turn. */
export async function runSelfTest(
  player: TestPlayer,
  videoIds: readonly string[],
  timing: Timing = DEFAULT_TIMING,
): Promise<SelfTestReport> {
  const results: VideoCheck[] = [];
  for (const id of videoIds) {
    results.push(await checkVideo(player, id, timing));
  }
  return {
    origin: window.location.origin,
    userAgent: navigator.userAgent,
    results,
    allPassed: results.every((r) => r.plays && r.seeks),
  };
}
