import { chatsRepo } from "./chats";
import type { Db } from "./db";
import { lessonsRepo } from "./lessons";
import { lessonItemsRepo } from "./lessonItems";
import { settingsRepo } from "./settings";

/** Everything pages need to read and write data. */
export interface Data {
  db: Db;
  lessons: ReturnType<typeof lessonsRepo>;
  items: ReturnType<typeof lessonItemsRepo>;
  settings: ReturnType<typeof settingsRepo>;
  chats: ReturnType<typeof chatsRepo>;
}

/** The repositories for `db` (the app's database, or a test one). */
export function createData(db: Db): Data {
  return {
    db,
    lessons: lessonsRepo(db),
    items: lessonItemsRepo(db),
    settings: settingsRepo(db),
    chats: chatsRepo(db),
  };
}
