import { describe, expect, it } from "vitest";
import { parseYouTubePlaylistId, youtubePlaylistUrl } from "./playlistId";

const ID = "PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf";

describe("parseYouTubePlaylistId", () => {
  it.each([
    `https://www.youtube.com/playlist?list=${ID}`,
    `youtube.com/playlist?list=${ID}`,
    `https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=${ID}&index=3`,
    `https://youtu.be/dQw4w9WgXcQ?list=${ID}`,
    `https://m.youtube.com/playlist?list=${ID}`,
    `  ${ID}  `,
  ])("reads %s", (link) => {
    expect(parseYouTubePlaylistId(link)).toBe(ID);
  });

  it.each([
    "",
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    `https://example.com/playlist?list=${ID}`,
    "https://www.youtube.com/playlist?list=WL",
    "https://www.youtube.com/playlist?list=LL",
    "https://www.youtube.com/playlist?list=bad%20id",
    `javascript://www.youtube.com/playlist?list=${ID}`,
    "hello world",
  ])("refuses %s", (link) => {
    expect(parseYouTubePlaylistId(link)).toBeNull();
  });

  it("builds the playlist link", () => {
    expect(youtubePlaylistUrl(ID)).toBe(`https://www.youtube.com/playlist?list=${ID}`);
  });
});
