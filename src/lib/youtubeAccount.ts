import { invoke } from "@tauri-apps/api/core";

export interface YoutubeStatus {
  /** The Google Cloud OAuth client (id + secret) is entered */
  clientSet: boolean;
  /** Signed in (a refresh token is saved) */
  connected: boolean;
}

export interface YoutubeChannel {
  title: string;
}

/** One of the signed-in user's playlists. */
export interface PlaylistSummary {
  id: string;
  title: string;
  videoCount: number;
}

export interface PlaylistVideo {
  videoId: string;
  title: string;
  channel: string;
}

/** A playlist with its videos in order, without deleted and private ones. */
export interface Playlist {
  id: string;
  title: string;
  channel: string;
  videos: PlaylistVideo[];
  /** Deleted or private videos left out */
  skipped: number;
}

/** Errors from the Rust `google` module (`src-tauri/src/google.rs`). */
export type YoutubeError =
  | { kind: "noClient" }
  | { kind: "notConnected"; message: string }
  | { kind: "cancelled"; message: string }
  | { kind: "authFailed"; message: string }
  | { kind: "quotaExceeded"; message: string }
  | { kind: "notFound"; message: string }
  | { kind: "offline"; message: string }
  | { kind: "other"; message: string };

/** Typed wrappers around the YouTube account commands. Tests replace this whole module. */
export const youtubeAccount = {
  status: () => invoke<YoutubeStatus>("youtube_status"),
  saveClient: (clientId: string, clientSecret: string) =>
    invoke<void>("youtube_save_client", { clientId, clientSecret }),
  /** Opens Google's sign-in in the browser; resolves when it comes back (up to 5 minutes). */
  connect: () => invoke<YoutubeChannel>("youtube_connect"),
  channel: () => invoke<YoutubeChannel>("youtube_channel"),
  /** The signed-in user's own playlists. */
  playlists: () => invoke<PlaylistSummary[]>("youtube_playlists"),
  /** Any playlist the user can see (their own, or public/unlisted ones). */
  playlist: (playlistId: string) => invoke<Playlist>("youtube_playlist", { playlistId }),
  disconnect: () => invoke<void>("youtube_disconnect"),
};

export function isYoutubeError(e: unknown): e is YoutubeError {
  return typeof e === "object" && e !== null && typeof (e as { kind?: unknown }).kind === "string";
}

/** A sentence for the user about what went wrong. */
export function describeYoutubeError(e: unknown): string {
  if (!isYoutubeError(e)) return String(e);
  switch (e.kind) {
    case "noClient":
      return "Enter the Google OAuth client first (Settings → YouTube).";
    case "notConnected":
      return "Not connected to YouTube (in Testing mode, Google ends the connection after 7 days). Connect again in Settings.";
    case "cancelled":
      return `Not connected: ${e.message}`;
    case "authFailed":
      return `Google refused the sign-in: ${e.message}`;
    case "quotaExceeded":
      return "The YouTube API's daily quota is used up. Try again tomorrow.";
    case "notFound":
      return "That playlist doesn't exist, or it's private to someone else.";
    case "offline":
      return "YouTube can't be reached. Are you online?";
    case "other":
      return `Something went wrong with YouTube: ${e.message}`;
  }
}
