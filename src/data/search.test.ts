import { beforeEach, describe, expect, it } from "vitest";
import { createData, type Data } from "./data";
import { searchWords } from "./search";
import { createMemoryDb } from "@/test/memoryDb";

let data: Data;
let rust: string;
let web: string;

async function video(lessonId: string, title: string, note: string) {
  return data.items.add({
    lessonId,
    youtubeVideoId: title.slice(0, 11).padEnd(11, "x"),
    videoTitle: title,
    metaFetched: true,
    noteMarkdown: note,
  });
}

beforeEach(async () => {
  data = createData(createMemoryDb());
  rust = (await data.lessons.create({ title: "Rust" })).id;
  web = (await data.lessons.create({ title: "Web" })).id;
});

const titles = async (query: string) =>
  (await data.search.find(query)).map((hit) => hit.videoTitle);

describe("search", () => {
  it("splits the search into words", () => {
    expect(searchWords('  Borrow  "checker" borrow ')).toEqual(["borrow", "checker"]);
    expect(searchWords("   ")).toEqual([]);
  });

  it("finds notes and titles with all the words, title matches first", async () => {
    await video(rust, "Lifetimes", "The borrow checker and lifetimes");
    await video(rust, "Borrowing", "References");
    await video(web, "CSS grid", "Nothing about borrowing here? No: borrow");

    const borrow = await titles("BORROW");
    expect(borrow[0]).toBe("Borrowing");
    expect([...borrow].sort()).toEqual(["Borrowing", "CSS grid", "Lifetimes"]);
    expect(await titles("borrow checker")).toEqual(["Lifetimes"]);
    expect(await titles("nothing like this")).toEqual([]);
    expect(await titles("")).toEqual([]);

    const [hit] = await data.search.find("checker");
    expect(hit).toMatchObject({ lessonId: rust, lessonTitle: "Rust", videoTitle: "Lifetimes" });
  });

  it("finds parts of words and text without spaces", async () => {
    await video(rust, "所有權", "今天學到借用檢查器的規則");
    expect(await titles("借用檢查")).toEqual(["所有權"]);
    // Shorter than 3 characters: looked up without the index
    expect(await titles("借用")).toEqual(["所有權"]);
    expect(await titles("規則 借用")).toEqual(["所有權"]);
  });

  it("follows changes, deletes and lesson deletes", async () => {
    const item = await video(rust, "Intro", "nothing yet");
    expect(await titles("traits")).toEqual([]);

    await data.items.updateNote(item.id, "Today: traits");
    expect(await titles("traits")).toEqual(["Intro"]);
    await data.items.updateMeta(item.id, { videoTitle: "Generics", channel: "" });
    expect(await titles("generics")).toEqual(["Generics"]);

    await data.items.remove(item.id);
    expect(await titles("traits")).toEqual([]);

    await video(web, "Flexbox", "flex layout");
    await data.lessons.remove(web);
    expect(await titles("flex")).toEqual([]);
  });

  it("takes search syntax and LIKE wildcards literally", async () => {
    await video(rust, "Ops", 'a AND b, 100% "quoted" under_score');
    expect(await titles("AND")).toEqual(["Ops"]);
    expect(await titles('"quoted"')).toEqual(["Ops"]);
    expect(await titles("0%")).toEqual(["Ops"]);
    expect(await titles("%")).toEqual(["Ops"]);
    // "_" is not "any character": "a_" is not in the note (but "a " is)
    expect(await titles("a_")).toEqual([]);
    expect(await titles("r_")).toEqual(["Ops"]);
    expect(await titles("NEAR(")).toEqual([]);
  });
});
