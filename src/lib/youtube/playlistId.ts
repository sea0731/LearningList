const ID = /^[A-Za-z0-9_-]{2,64}$/;
const HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
]);
/** Watch later and Liked videos: the YouTube API doesn't give them out. */
const PRIVATE_LISTS = new Set(["WL", "LL"]);

/**
 * Reads the playlist id from a YouTube link (`youtube.com/playlist?list=…`, or a video link with
 * `&list=…`), or takes a bare playlist id. Returns null for anything else.
 */
export function parseYouTubePlaylistId(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  if (/^(PL|OL|UU|FL|RD)[A-Za-z0-9_-]+$/.test(text)) return ID.test(text) ? text : null;

  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!HOSTS.has(url.hostname.toLowerCase())) return null;

  const id = url.searchParams.get("list");
  return id && ID.test(id) && !PRIVATE_LISTS.has(id) ? id : null;
}

/** The playlist's page on YouTube. */
export function youtubePlaylistUrl(playlistId: string): string {
  return `https://www.youtube.com/playlist?list=${playlistId}`;
}
