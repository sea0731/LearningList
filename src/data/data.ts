import { chatsRepo } from "./chats";
import type { Db } from "./db";
import { lessonsRepo } from "./lessons";
import { lessonItemsRepo } from "./lessonItems";
import { searchRepo } from "./search";
import { settingsRepo } from "./settings";
import { studyLogRepo } from "./studyLog";
import { studyPlansRepo } from "./studyPlans";

/** Everything pages need to read and write data. */
export interface Data {
  db: Db;
  lessons: ReturnType<typeof lessonsRepo>;
  items: ReturnType<typeof lessonItemsRepo>;
  settings: ReturnType<typeof settingsRepo>;
  search: ReturnType<typeof searchRepo>;
  chats: ReturnType<typeof chatsRepo>;
  studyLog: ReturnType<typeof studyLogRepo>;
  plans: ReturnType<typeof studyPlansRepo>;
}

/** The repositories for `db` (the app's database, or a test one). */
export function createData(db: Db): Data {
  return {
    db,
    lessons: lessonsRepo(db),
    items: lessonItemsRepo(db),
    settings: settingsRepo(db),
    search: searchRepo(db),
    chats: chatsRepo(db),
    studyLog: studyLogRepo(db),
    plans: studyPlansRepo(db),
  };
}
