import { newId, now, type Db } from "./db";

/** A saved chat about one video. */
export interface ChatThread {
  id: string;
  lessonId: string;
  lessonItemId: string | null;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavedMessage {
  id: string;
  threadId: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
}

interface ThreadRow {
  id: string;
  lesson_id: string;
  lesson_item_id: string | null;
  title: string;
  created_at: string;
  updated_at: string;
}

interface MessageRow {
  id: string;
  thread_id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
}

const toThread = (r: ThreadRow): ChatThread => ({
  id: r.id,
  lessonId: r.lesson_id,
  lessonItemId: r.lesson_item_id,
  title: r.title,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** A chat's title: its first question, on one line, at most 60 characters. */
export function chatTitle(question: string): string {
  const line = question.replace(/\s+/g, " ").trim();
  return line.length > 60 ? `${line.slice(0, 59)}…` : line;
}

export function chatsRepo(db: Db) {
  return {
    /** The video's chats, the most recently used first. */
    async listByItem(itemId: string): Promise<ChatThread[]> {
      const rows = await db.select<ThreadRow>(
        `SELECT * FROM chat_threads WHERE lesson_item_id = $1 ORDER BY updated_at DESC, rowid DESC`,
        [itemId],
      );
      return rows.map(toThread);
    },

    async create(input: { lessonId: string; itemId: string; title: string }): Promise<ChatThread> {
      const id = newId();
      const time = now();
      await db.execute(
        `INSERT INTO chat_threads (id, lesson_id, lesson_item_id, title, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $5)`,
        [id, input.lessonId, input.itemId, chatTitle(input.title), time],
      );
      const rows = await db.select<ThreadRow>(`SELECT * FROM chat_threads WHERE id = $1`, [id]);
      return toThread(rows[0]);
    },

    /** The chat's messages in order. */
    async messages(threadId: string): Promise<SavedMessage[]> {
      const rows = await db.select<MessageRow>(
        `SELECT * FROM chat_messages WHERE thread_id = $1 ORDER BY created_at, rowid`,
        [threadId],
      );
      return rows.map((r) => ({
        id: r.id,
        threadId: r.thread_id,
        role: r.role,
        content: r.content,
        createdAt: r.created_at,
      }));
    },

    /** Adds a message and marks the chat as just used. */
    async addMessage(threadId: string, role: "user" | "assistant", content: string) {
      const time = now();
      await db.execute(
        `INSERT INTO chat_messages (id, thread_id, role, content, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [newId(), threadId, role, content, time],
      );
      await db.execute(`UPDATE chat_threads SET updated_at = $2 WHERE id = $1`, [threadId, time]);
    },

    /** Deletes the chat and its messages. */
    async remove(threadId: string): Promise<void> {
      await db.execute(`DELETE FROM chat_threads WHERE id = $1`, [threadId]);
    },
  };
}

export type ChatsRepo = ReturnType<typeof chatsRepo>;
