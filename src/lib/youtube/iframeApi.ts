/**
 * Loads the YouTube IFrame Player API once and creates players.
 * Docs: https://developers.google.com/youtube/iframe_api_reference
 */

/** Player states, as numbers (the `YT` enums only exist after the script has loaded). */
export const PlayerState = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
} as const;

/** What a player error code means, for messages. */
export function describePlayerError(code: number): string {
  switch (code) {
    case 2:
      return "Invalid video ID or parameter";
    case 5:
      return "The video can't be played in an HTML5 player";
    case 100:
      return "Video not found (removed or private)";
    case 101:
    case 150:
      return "The owner doesn't allow playing this video outside YouTube";
    case 153:
      return "Player configuration error: YouTube didn't accept the app's address (Referer)";
    default:
      return `Unknown player error ${code}`;
  }
}

declare global {
  interface Window {
    /** Called by the IFrame API script when it has loaded. */
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<typeof YT> | null = null;

/** Adds the IFrame API script to the page once; resolves when `window.YT` is ready. */
export function loadYouTubeApi(): Promise<typeof YT> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;

  apiPromise = new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve(window.YT);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      apiPromise = null;
      reject(new Error("Couldn't load the YouTube player (offline?)"));
    };
    document.head.appendChild(script);
  });
  return apiPromise;
}

export interface CreatePlayerOptions {
  videoId: string;
  autoplay?: boolean;
  mute?: boolean;
  startSeconds?: number;
  onStateChange?: (state: number) => void;
  onError?: (code: number) => void;
}

/**
 * Creates a player inside `element` (it's replaced by the player's iframe).
 * Resolves when the player is ready to take commands.
 */
export async function createPlayer(
  element: HTMLElement,
  options: CreatePlayerOptions,
): Promise<YT.Player> {
  const api = await loadYouTubeApi();
  return new Promise((resolve) => {
    const player = new api.Player(element, {
      videoId: options.videoId,
      width: "100%",
      height: "100%",
      playerVars: {
        autoplay: options.autoplay ? 1 : 0,
        mute: options.mute ? 1 : 0,
        start: options.startSeconds,
        playsinline: 1,
        rel: 0,
        origin: window.location.origin,
      },
      events: {
        onReady: () => resolve(player),
        onStateChange: (e) => options.onStateChange?.(e.data),
        onError: (e) => options.onError?.(e.data),
      },
    });
  });
}
