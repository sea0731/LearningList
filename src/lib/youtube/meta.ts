import { invoke } from "@tauri-apps/api/core";

export interface VideoMeta {
  title: string;
  channel: string;
}

/** Why the title couldn't be fetched (mirrors `MetaError` in `src-tauri/src/youtube.rs`). */
export type MetaError =
  | { kind: "invalidId" }
  | { kind: "notFound" }
  | { kind: "notEmbeddable" }
  | { kind: "offline"; message: string }
  | { kind: "other"; message: string };

export type MetaResult = { ok: true; meta: VideoMeta } | { ok: false; error: MetaError };

/** Title and channel from YouTube oEmbed (fetched in Rust). Never throws. */
export async function fetchVideoMeta(videoId: string): Promise<MetaResult> {
  try {
    return { ok: true, meta: await invoke<VideoMeta>("youtube_video_meta", { videoId }) };
  } catch (e) {
    if (e && typeof e === "object" && "kind" in e) return { ok: false, error: e as MetaError };
    return { ok: false, error: { kind: "other", message: String(e) } };
  }
}
