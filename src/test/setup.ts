import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// Default fakes for everything that talks to Rust or Windows. A test can change them with
// `vi.mocked(backupCommands.list).mockResolvedValue(...)` etc.
vi.mock("@/lib/appInfo", () => ({
  getAppInfo: vi.fn().mockResolvedValue({ name: "LearningList", version: "0.1.0" }),
}));

vi.mock("@/lib/selfTest", () => ({
  isSelfTestMode: vi.fn().mockResolvedValue(false),
  reportSelfTest: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/backup", () => ({
  backupCommands: {
    defaultFolder: vi.fn().mockResolvedValue("C:\\AppData\\backups"),
    prepare: vi.fn(async (folder: string, name: string) => `${folder}\\${name}`),
    list: vi.fn().mockResolvedValue([]),
    prune: vi.fn().mockResolvedValue([]),
    stageRestore: vi.fn().mockResolvedValue(undefined),
    restart: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/lib/dialogs", () => ({
  dialogs: {
    pickFolder: vi.fn().mockResolvedValue(null),
    pickBackupFile: vi.fn().mockResolvedValue(null),
    saveMarkdown: vi.fn().mockResolvedValue(null),
  },
}));

vi.mock("@/lib/mcpCommands", () => ({
  mcpCommands: {
    info: vi.fn().mockResolvedValue({
      path: "C:\\Users\\me\\AppData\\Local\\LearningList\\learninglist-mcp.exe",
      installed: true,
    }),
    onRequest: vi.fn().mockResolvedValue(() => {}),
    reply: vi.fn().mockResolvedValue(true),
  },
}));

vi.mock("@/lib/exportFile", () => ({
  exportFile: { saveMarkdown: vi.fn().mockResolvedValue(undefined) },
}));

vi.mock("@/lib/youtube/meta", () => ({
  fetchVideoMeta: vi.fn(async (videoId: string) => ({
    ok: true,
    meta: { title: `Video ${videoId}`, channel: "Some channel" },
  })),
}));

vi.mock("@/lib/aiCommands", () => ({
  aiCommands: {
    keyStatus: vi.fn().mockResolvedValue({ set: false, last4: null }),
    saveKey: vi.fn().mockResolvedValue({ set: true, last4: "abcd" }),
    removeKey: vi.fn().mockResolvedValue({ set: false, last4: null }),
    models: vi.fn().mockResolvedValue([]),
    ask: vi.fn().mockResolvedValue({
      finishReason: "STOP",
      inputTokens: null,
      outputTokens: null,
      cancelled: false,
    }),
    cancel: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/lib/hackmdCommands", () => ({
  hackmdCommands: {
    status: vi.fn().mockResolvedValue({ connected: false }),
    connect: vi.fn().mockResolvedValue({ name: "Sea", userPath: "sea" }),
    disconnect: vi.fn().mockResolvedValue(undefined),
    me: vi.fn().mockResolvedValue({ name: "Sea", userPath: "sea" }),
    notes: vi.fn().mockResolvedValue([]),
    note: vi.fn(),
    create: vi.fn(),
    update: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock(import("@/lib/youtubeAccount"), async (importOriginal) => ({
  ...(await importOriginal()),
  youtubeAccount: {
    status: vi.fn().mockResolvedValue({ clientSet: false, connected: false }),
    saveClient: vi.fn().mockResolvedValue(undefined),
    connect: vi.fn().mockResolvedValue({ title: "Sea's channel" }),
    channel: vi.fn().mockResolvedValue({ title: "Sea's channel" }),
    playlists: vi.fn().mockResolvedValue([]),
    playlist: vi.fn().mockRejectedValue({ kind: "notFound", message: "no such playlist" }),
    disconnect: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@tauri-apps/plugin-opener", () => ({
  openUrl: vi.fn().mockResolvedValue(undefined),
}));

// Radix UI (dialogs, menus) uses these browser APIs that jsdom lacks
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;
window.HTMLElement.prototype.scrollIntoView ??= () => {};
window.HTMLElement.prototype.hasPointerCapture ??= () => false;
window.HTMLElement.prototype.releasePointerCapture ??= () => {};
window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => false,
})) as typeof window.matchMedia;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
