import type { LessonItem } from "@/data/lessonItems";
import type { Lesson } from "@/data/lessons";
import { youtubeWatchUrl } from "@/lib/youtube/videoId";

/**
 * Moves a note's headings `levels` down (`#` → `###`), so they sit under the video's heading.
 * Lines in code blocks are left alone; `######` is the deepest.
 */
export function demoteHeadings(markdown: string, levels: number): string {
  let fence: string | null = null;
  return markdown
    .split("\n")
    .map((line) => {
      const opener = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
      if (opener) {
        if (fence === null) fence = opener[1][0];
        else if (opener[1][0] === fence) fence = null;
        return line;
      }
      if (fence !== null) return line;
      return line.replace(/^(#{1,6})(?=\s|$)/, (hashes) =>
        "#".repeat(Math.min(6, hashes.length + levels)),
      );
    })
    .join("\n");
}

/** The note without its first line when that is just the video's title as a heading. */
function withoutTitleLine(note: string, title: string): string {
  const [first, ...rest] = note.split("\n");
  return first.replace(/^#\s+/, "").trim() === title.trim() && first.startsWith("#")
    ? rest.join("\n").replace(/^\n+/, "")
    : note;
}

/** The whole lesson as one Markdown text: every video in order, each with its note. */
export function lessonMarkdown(lesson: Lesson, items: LessonItem[]): string {
  const parts = [`# ${lesson.title}`, ""];
  if (lesson.description) parts.push(lesson.description, "");
  parts.push(`${items.length} ${items.length === 1 ? "video" : "videos"}`, "");
  items.forEach((item, index) => {
    const source = youtubeWatchUrl(item.youtubeVideoId);
    parts.push(
      "---",
      "",
      `## ${index + 1}. ${item.videoTitle}`,
      "",
      item.channel ? `${source} · ${item.channel}` : source,
      "",
    );
    const note = demoteHeadings(withoutTitleLine(item.noteMarkdown, item.videoTitle), 2).trim();
    if (note) parts.push(note, "");
  });
  return `${parts.join("\n").trimEnd()}\n`;
}

/** A file name from the lesson's title, without characters Windows doesn't allow. */
export function exportFileName(title: string): string {
  const name = title
    // eslint-disable-next-line no-control-regex -- control characters aren't allowed in names
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "")
    .slice(0, 100);
  return `${name || "lesson"}.md`;
}
