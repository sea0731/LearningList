import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { createPlayer, describePlayerError, PlayerState } from "@/lib/youtube/iframeApi";
import { reportSelfTest } from "@/lib/selfTest";
import { runSelfTest, TEST_VIDEOS, type SelfTestReport, type TestPlayer } from "./youtubeSelfTest";

const STATE_NAMES: Record<number, string> = Object.fromEntries(
  Object.entries(PlayerState).map(([name, value]) => [value, name]),
);

/**
 * Debug page: checks that YouTube videos play inside the app (Step 2).
 * With `?auto=1` it runs the self-test and reports the result to Rust.
 */
export function YouTubeDebugPage() {
  const [params] = useSearchParams();
  const auto = params.get("auto") === "1";

  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YT.Player | null>(null);
  const errorsRef = useRef<number[]>([]);
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<number>(PlayerState.UNSTARTED);
  const [time, setTime] = useState(0);
  const [log, setLog] = useState<string[]>([]);
  const [report, setReport] = useState<SelfTestReport | null>(null);
  const [running, setRunning] = useState(false);

  const addLog = useCallback((line: string) => {
    setLog((old) => [...old.slice(-30), `${new Date().toLocaleTimeString()}  ${line}`]);
  }, []);

  // Create the player once. The YouTube API replaces the element it gets with an iframe, so it
  // gets its own child element that React doesn't manage.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const target = document.createElement("div");
    host.appendChild(target);
    let cancelled = false;

    createPlayer(target, {
      videoId: TEST_VIDEOS[0].id,
      mute: auto,
      onStateChange: (s) => {
        setState(s);
        addLog(`state ${STATE_NAMES[s] ?? s}`);
      },
      onError: (code) => {
        errorsRef.current.push(code);
        addLog(`error ${code}: ${describePlayerError(code)}`);
      },
    })
      .then((player) => {
        if (cancelled) {
          player.destroy();
          return;
        }
        playerRef.current = player;
        setReady(true);
        addLog("player ready");
      })
      .catch((e: unknown) => addLog(`failed to create player: ${String(e)}`));

    return () => {
      cancelled = true;
      playerRef.current?.destroy();
      playerRef.current = null;
      host.replaceChildren();
    };
  }, [auto, addLog]);

  // Show the current time.
  useEffect(() => {
    const timer = setInterval(() => setTime(playerRef.current?.getCurrentTime?.() ?? 0), 500);
    return () => clearInterval(timer);
  }, []);

  const runTest = useCallback(async () => {
    const player = playerRef.current;
    if (!player) return;
    setRunning(true);
    player.mute();
    const testPlayer: TestPlayer = {
      loadVideo: (id) => {
        errorsRef.current = [];
        addLog(`loading ${id}`);
        player.loadVideoById(id);
      },
      seekTo: (s) => player.seekTo(s, true),
      getCurrentTime: () => player.getCurrentTime(),
      getDuration: () => player.getDuration(),
      errors: () => errorsRef.current,
    };
    const result = await runSelfTest(
      testPlayer,
      TEST_VIDEOS.map((v) => v.id),
    );
    setReport(result);
    setRunning(false);
    addLog(result.allPassed ? "self-test passed" : "self-test FAILED");
    if (auto) await reportSelfTest(result);
  }, [auto, addLog]);

  useEffect(() => {
    if (auto && ready) void runTest();
  }, [auto, ready, runTest]);

  const player = playerRef.current;

  return (
    <div className="flex h-full flex-col gap-4 p-6">
      <div>
        <h1 className="text-2xl font-semibold">YouTube player test</h1>
        <p className="text-muted-foreground text-sm">
          Page address: <code>{window.location.origin}</code>
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="aspect-video w-full overflow-hidden rounded-lg bg-black" ref={hostRef} />

        <div className="flex flex-col gap-3 text-sm">
          <p>
            State: <b>{STATE_NAMES[state] ?? state}</b> · Time: <b>{time.toFixed(1)} s</b>
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={!ready} onClick={() => player?.playVideo()}>
              Play
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!ready}
              onClick={() => player?.pauseVideo()}
            >
              Pause
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!ready}
              onClick={() => player?.seekTo(player.getCurrentTime() + 30, true)}
            >
              +30 s
            </Button>
            <Button size="sm" variant="secondary" disabled={!ready || running} onClick={runTest}>
              {running ? "Running…" : "Run self-test"}
            </Button>
          </div>
          <div className="flex flex-col gap-1">
            {TEST_VIDEOS.map((v) => (
              <button
                key={v.id}
                className="hover:bg-muted rounded px-2 py-1 text-left"
                disabled={!ready}
                onClick={() => {
                  errorsRef.current = [];
                  player?.loadVideoById(v.id);
                }}
              >
                <code>{v.id}</code> — {v.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {report && (
        <table className="w-full max-w-3xl text-sm">
          <thead>
            <tr className="text-left">
              <th>Video</th>
              <th>Plays</th>
              <th>Seeks</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {report.results.map((r) => (
              <tr key={r.videoId}>
                <td>
                  <code>{r.videoId}</code>
                </td>
                <td>{r.plays ? "✅" : "❌"}</td>
                <td>{r.seeks ? "✅" : "❌"}</td>
                <td>{r.error ?? `${r.durationSeconds} s long`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <pre className="bg-muted max-h-48 overflow-auto rounded p-3 text-xs">{log.join("\n")}</pre>
    </div>
  );
}
