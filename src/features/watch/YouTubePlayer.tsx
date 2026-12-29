import { useEffect, useRef, useState } from "react";
import { createPlayer, describePlayerError } from "@/lib/youtube/iframeApi";
import { cn } from "@/lib/utils";

interface Props {
  videoId: string;
  /** Called with the player once it's ready, and with null when it goes away. */
  onPlayer?: (player: YT.Player | null) => void;
  /** Where to start a video, in seconds (asked each time a video is loaded). */
  getStart?: (videoId: string) => number;
  className?: string;
}

/**
 * A YouTube player filling its box. It's created once; when `videoId` changes the new video is
 * loaded into the same player (faster than a new iframe).
 */
export function YouTubePlayer({ videoId, onPlayer, getStart, className }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [player, setPlayer] = useState<YT.Player | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The video the player shows; read when it's created, without re-creating it on every change
  const videoIdRef = useRef(videoId);
  const loadedIdRef = useRef(videoId);
  const onPlayerRef = useRef(onPlayer);
  const getStartRef = useRef(getStart);

  useEffect(() => {
    videoIdRef.current = videoId;
    onPlayerRef.current = onPlayer;
    getStartRef.current = getStart;
  });

  // Create the player once. The YouTube API replaces the element it gets with an iframe, so it
  // gets its own child element that React doesn't manage.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const target = document.createElement("div");
    host.appendChild(target);
    let cancelled = false;
    let created: YT.Player | null = null;

    createPlayer(target, {
      videoId: videoIdRef.current,
      startSeconds: getStartRef.current?.(videoIdRef.current) || undefined,
      onError: (code) => setError(describePlayerError(code)),
      onStateChange: () => setError(null),
    })
      .then((p) => {
        if (cancelled) {
          p.destroy();
          return;
        }
        created = p;
        loadedIdRef.current = videoIdRef.current;
        setPlayer(p);
        onPlayerRef.current?.(p);
      })
      .catch((e: unknown) => setError(String(e instanceof Error ? e.message : e)));

    return () => {
      cancelled = true;
      onPlayerRef.current?.(null);
      created?.destroy();
      host.replaceChildren();
    };
  }, []);

  // Another video: load it into the same player, paused where it was left
  useEffect(() => {
    if (!player || loadedIdRef.current === videoId) return;
    loadedIdRef.current = videoId;
    player.cueVideoById(videoId, getStartRef.current?.(videoId) ?? 0);
  }, [player, videoId]);

  return (
    <div className={cn("relative bg-black", className)}>
      <div ref={hostRef} className="absolute inset-0" data-testid="youtube-player" />
      {error && (
        <div
          role="alert"
          className="absolute inset-x-0 bottom-0 bg-black/80 p-3 text-center text-sm text-white"
        >
          {error}
        </div>
      )}
    </div>
  );
}
