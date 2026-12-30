import type { Db } from "./db";

/** A video whose title or note has all the search words. */
export interface SearchHit {
  itemId: string;
  lessonId: string;
  lessonTitle: string;
  videoTitle: string;
  noteMarkdown: string;
}

/** The trigram index needs 3+ characters; shorter words are looked up with LIKE. */
const MIN_INDEXED = 3;
const LIMIT = 50;

/** The words of a search, lower case, each once. */
export function searchWords(query: string): string[] {
  const words = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/^"+|"+$/g, ""))
    .filter(Boolean);
  return [...new Set(words)];
}

/** A word as an FTS5 string (so `AND`, `*`, `-` … are just text). */
const ftsString = (word: string) => `"${word.replaceAll('"', '""')}"`;
/** A word as a LIKE pattern, with `%` and `_` meant literally. */
const likePattern = (word: string) => `%${word.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

// The MCP server has a copy of this query (mcp-server/src/db.rs, `search_notes`): change both
export function searchRepo(db: Db) {
  return {
    /**
     * Videos whose title or note contains every word (anywhere in a word, any case). Best
     * matches first (a title match counts more); at most 50.
     */
    async find(query: string): Promise<SearchHit[]> {
      const words = searchWords(query);
      if (words.length === 0) return [];
      const indexed = words.filter((w) => [...w].length >= MIN_INDEXED);
      const short = words.filter((w) => [...w].length < MIN_INDEXED);

      const params: unknown[] = [];
      const where: string[] = [];
      let from = "lesson_items i";
      let order = "l.title, i.position";
      if (indexed.length > 0) {
        params.push(indexed.map(ftsString).join(" "));
        from = "search_index s JOIN lesson_items i ON i.id = s.item_id";
        where.push(`search_index MATCH $${params.length}`);
        // Weights per column: item_id, video_title, note_markdown
        order = "bm25(search_index, 0, 3, 1), l.title, i.position";
      }
      for (const word of short) {
        params.push(likePattern(word));
        const p = `$${params.length}`;
        where.push(
          `(i.video_title LIKE ${p} ESCAPE '\\' OR i.note_markdown LIKE ${p} ESCAPE '\\')`,
        );
      }

      const rows = await db.select<{
        id: string;
        lesson_id: string;
        lesson_title: string;
        video_title: string;
        note_markdown: string;
      }>(
        `SELECT i.id, i.lesson_id, l.title AS lesson_title, i.video_title, i.note_markdown
         FROM ${from} JOIN lessons l ON l.id = i.lesson_id
         WHERE ${where.join(" AND ")}
         ORDER BY ${order}
         LIMIT ${LIMIT}`,
        params,
      );
      return rows.map((r) => ({
        itemId: r.id,
        lessonId: r.lesson_id,
        lessonTitle: r.lesson_title,
        videoTitle: r.video_title,
        noteMarkdown: r.note_markdown,
      }));
    },
  };
}

export type SearchRepo = ReturnType<typeof searchRepo>;
