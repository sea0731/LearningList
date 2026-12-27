import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { backupCommands } from "@/lib/backup";
import { dialogs } from "@/lib/dialogs";
import { createMemoryDb } from "@/test/memoryDb";
import { renderApp } from "@/test/renderApp";

const backups = [
  {
    name: "learninglist-auto-20261226-090000.db",
    path: "C:\\b\\learninglist-auto-20261226-090000.db",
    sizeBytes: 65536,
    automatic: true,
  },
  {
    name: "learninglist-20261220-120000.db",
    path: "C:\\b\\learninglist-20261220-120000.db",
    sizeBytes: 2_500_000,
    automatic: false,
  },
];

describe("SettingsPage", () => {
  it("shows the default backup folder, the backups and the version", async () => {
    vi.mocked(backupCommands.list).mockResolvedValueOnce(backups);
    renderApp("/settings");

    expect(await screen.findByTestId("backup-folder")).toHaveTextContent("C:\\AppData\\backups");
    expect(screen.getByText(/Backup folder \(default\)/)).toBeInTheDocument();
    const list = await screen.findByRole("list", { name: "Backups" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(within(list).getByText(/Automatic · 64 KB/)).toBeInTheDocument();
    expect(within(list).getByText(/Manual · 2.4 MB/)).toBeInTheDocument();
    expect(await screen.findByText("LearningList v0.1.0")).toBeInTheDocument();
  });

  it("backs up now with VACUUM INTO into the backup folder", async () => {
    const user = userEvent.setup();
    const { db } = renderApp("/settings");
    const execute = vi.spyOn(db, "execute");

    await user.click(await screen.findByRole("button", { name: "Back up now" }));

    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith("VACUUM INTO $1", [
        expect.stringMatching(/^C:\\AppData\\backups\\learninglist-\d{8}-\d{6}\.db$/),
      ]),
    );
  });

  it("changes the backup folder", async () => {
    const user = userEvent.setup();
    vi.mocked(dialogs.pickFolder).mockResolvedValueOnce("D:\\OneDrive\\Backups");
    renderApp("/settings");

    await user.click(await screen.findByRole("button", { name: "Change folder…" }));

    expect(await screen.findByTestId("backup-folder")).toHaveTextContent("D:\\OneDrive\\Backups");
    expect(backupCommands.list).toHaveBeenLastCalledWith("D:\\OneDrive\\Backups");
    expect(screen.getByRole("button", { name: "Use default folder" })).toBeInTheDocument();
  });

  it("asks before restoring, then restores", async () => {
    const user = userEvent.setup();
    vi.mocked(backupCommands.list).mockResolvedValue(backups);
    const db = createMemoryDb();
    const close = vi.fn().mockResolvedValue(undefined);
    renderApp("/settings", { ...db, close });

    const list = await screen.findByRole("list", { name: "Backups" });
    await user.click(within(list).getAllByRole("button", { name: "Restore" })[1]);

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("learninglist-20261220-120000.db");
    expect(backupCommands.stageRestore).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Restore and restart" }));
    await waitFor(() => expect(backupCommands.restart).toHaveBeenCalledOnce());
    expect(backupCommands.stageRestore).toHaveBeenCalledWith(backups[1].path);
    const order = [backupCommands.stageRestore, close, backupCommands.restart].map(
      (f) => vi.mocked(f).mock.invocationCallOrder[0],
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
    vi.mocked(backupCommands.list).mockResolvedValue([]);
  });

  it("keeps the database open when the file is refused", async () => {
    const user = userEvent.setup();
    vi.mocked(dialogs.pickBackupFile).mockResolvedValueOnce("E:\\notes.db");
    vi.mocked(backupCommands.stageRestore).mockRejectedValueOnce("not a LearningList backup");
    const close = vi.fn().mockResolvedValue(undefined);
    renderApp("/settings", { ...createMemoryDb(), close });

    await user.click(await screen.findByRole("button", { name: "Restore from file…" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Restore and restart" }));

    expect(
      await screen.findByText(/Restore failed: not a LearningList backup/),
    ).toBeInTheDocument();
    expect(close).not.toHaveBeenCalled();
    expect(backupCommands.restart).not.toHaveBeenCalled();
  });

  it("cancelling the restore does nothing", async () => {
    const user = userEvent.setup();
    vi.mocked(dialogs.pickBackupFile).mockResolvedValueOnce("E:\\old.db");
    renderApp("/settings");

    await user.click(await screen.findByRole("button", { name: "Restore from file…" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(backupCommands.stageRestore).not.toHaveBeenCalled();
  });
});
