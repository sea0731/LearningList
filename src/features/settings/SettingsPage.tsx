import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useData, type Data } from "@/app/DataProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { getAppInfo, type AppInfo } from "@/lib/appInfo";
import { backupCommands, type BackupFile } from "@/lib/backup";
import { dialogs } from "@/lib/dialogs";
import { AiSection } from "./AiSection";
import { AppearanceSection } from "./AppearanceSection";
import { HackmdSection } from "./HackmdSection";
import { McpSection } from "./McpSection";
import { YoutubeSection } from "./YoutubeSection";
import { AUTO_BACKUPS_KEPT, backUpNow, backupFolder } from "./backup";

const formatSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

interface BackupState {
  folder: string;
  customFolder: boolean;
  lastAuto: string | null;
  backups: BackupFile[];
}

async function loadBackupState(data: Data): Promise<BackupState> {
  const folder = await backupFolder(data);
  return {
    folder,
    customFolder: (await data.settings.get("backupFolder")) !== null,
    lastAuto: await data.settings.get("lastAutoBackupAt"),
    backups: await backupCommands.list(folder),
  };
}

export function SettingsPage() {
  const data = useData();
  const [state, setState] = useState<BackupState | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [restorePath, setRestorePath] = useState<string | null>(null);
  const [info, setInfo] = useState<AppInfo | null>(null);

  const reload = () => setReloadKey((k) => k + 1);
  const folder = state?.folder ?? null;
  const customFolder = state?.customFolder ?? false;
  const backups = state?.backups ?? [];
  const lastAuto = state?.lastAuto ?? null;

  useEffect(() => {
    loadBackupState(data)
      .then(setState)
      .catch((e: unknown) => toast.error(`Couldn't read the backups: ${String(e)}`));
  }, [data, reloadKey]);

  useEffect(() => {
    getAppInfo()
      .then(setInfo)
      .catch(() => {});
  }, []);

  async function onBackUpNow() {
    setBusy(true);
    try {
      const path = await backUpNow(data);
      toast.success(`Backup saved: ${path}`);
      reload();
    } catch (e) {
      toast.error(`Backup failed: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  async function onChangeFolder() {
    const chosen = await dialogs.pickFolder("Folder for LearningList backups");
    if (!chosen) return;
    await data.settings.set("backupFolder", chosen);
    reload();
  }

  async function onDefaultFolder() {
    await data.settings.remove("backupFolder");
    reload();
  }

  async function onRestoreFromFile() {
    const chosen = await dialogs.pickBackupFile(folder ?? undefined);
    if (chosen) setRestorePath(chosen);
  }

  async function onConfirmRestore() {
    if (!restorePath) return;
    try {
      // First, so that the database is still open if the file is refused
      await backupCommands.stageRestore(restorePath);
      // Close the database so it can be swapped. Restart even if that fails: the backup is staged
      await data.db.close?.().catch(() => {});
      await backupCommands.restart();
    } catch (e) {
      toast.error(`Restore failed: ${String(e)}`);
      setRestorePath(null);
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
      <h1 className="text-2xl font-semibold">Settings</h1>

      <AppearanceSection />

      <Card>
        <CardHeader>
          <CardTitle>Backup</CardTitle>
          <CardDescription>
            Copies of your lessons and notes. An automatic backup is made once a day when the app
            starts; the last {AUTO_BACKUPS_KEPT} are kept. Choose a folder in OneDrive or Google
            Drive to keep them off this PC.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 text-sm">
          <div>
            <div className="text-muted-foreground">
              Backup folder{customFolder ? "" : " (default)"}
            </div>
            <code className="break-all" data-testid="backup-folder">
              {folder ?? "…"}
            </code>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={onBackUpNow} disabled={busy || !folder}>
              {busy ? "Backing up…" : "Back up now"}
            </Button>
            <Button variant="outline" onClick={onChangeFolder}>
              Change folder…
            </Button>
            {customFolder && (
              <Button variant="ghost" onClick={onDefaultFolder}>
                Use default folder
              </Button>
            )}
            <Button variant="outline" onClick={onRestoreFromFile}>
              Restore from file…
            </Button>
          </div>
          <div className="text-muted-foreground">
            Last automatic backup: {lastAuto ? new Date(lastAuto).toLocaleString() : "none yet"}
          </div>

          {backups.length > 0 && (
            <ul className="divide-y rounded-md border" aria-label="Backups">
              {backups.slice(0, 10).map((b) => (
                <li key={b.path} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate font-mono text-xs">{b.name}</div>
                    <div className="text-muted-foreground text-xs">
                      {b.automatic ? "Automatic" : "Manual"} · {formatSize(b.sizeBytes)}
                    </div>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setRestorePath(b.path)}>
                    Restore
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <AiSection />

      <HackmdSection />

      <YoutubeSection />

      <McpSection />

      <Card>
        <CardHeader>
          <CardTitle>About</CardTitle>
        </CardHeader>
        <CardContent className="text-sm">LearningList {info ? `v${info.version}` : ""}</CardContent>
      </Card>

      <AlertDialog open={restorePath !== null} onOpenChange={(o) => !o && setRestorePath(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore this backup?</AlertDialogTitle>
            <AlertDialogDescription>
              All lessons and notes are replaced by the ones in{" "}
              <span className="font-mono break-all">{restorePath}</span>. The app restarts. Your
              current data is kept next to the database as{" "}
              <span className="font-mono">learninglist.db.before-restore</span>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onConfirmRestore}>Restore and restart</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
