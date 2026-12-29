import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { ListVideoIcon, LoaderCircleIcon } from "lucide-react";
import { useData } from "@/app/DataProvider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseYouTubePlaylistId } from "@/lib/youtube/playlistId";
import { describeYoutubeError, youtubeAccount } from "@/lib/youtubeAccount";
import { useAsync } from "@/lib/useAsync";
import { importPlaylist, type ImportResult } from "./importPlaylist";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: (result: ImportResult) => void;
}

/** Imports a YouTube playlist as a lesson: one of the user's own, or a pasted link. */
export function ImportPlaylistDialog({ open, onOpenChange, onImported }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Import a playlist</DialogTitle>
          <DialogDescription>
            Makes a lesson with the playlist's videos in order, each with a new note. Importing the
            same playlist again adds only the videos that are new.
          </DialogDescription>
        </DialogHeader>
        {/* Mounted only while open, so it loads fresh every time */}
        {open && <ImportForm onImported={onImported} />}
      </DialogContent>
    </Dialog>
  );
}

function ImportForm({ onImported }: { onImported: Props["onImported"] }) {
  const data = useData();
  const status = useAsync(() => youtubeAccount.status(), []);
  const connected = status.data?.connected === true;
  const playlists = useAsync(
    () => (connected ? youtubeAccount.playlists() : Promise.resolve([])),
    [connected],
  );
  const [link, setLink] = useState("");
  /** The playlist being imported (id), while it runs */
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(playlistId: string) {
    setBusy(playlistId);
    setError(null);
    try {
      const playlist = await youtubeAccount.playlist(playlistId);
      if (playlist.videos.length === 0) {
        setError("This playlist has no videos that can be played.");
        setBusy(null);
        return;
      }
      onImported(await importPlaylist(data, playlist));
    } catch (e) {
      setError(describeYoutubeError(e));
      setBusy(null);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const id = parseYouTubePlaylistId(link);
    if (!id) {
      setError("That's not a YouTube playlist link (it has list=… in it).");
      return;
    }
    void run(id);
  }

  if (status.loading) {
    return <p className="text-muted-foreground text-sm">Checking the YouTube account…</p>;
  }
  if (!connected) {
    return (
      <p className="text-sm">
        Connect your YouTube account first, in{" "}
        <Link to="/settings" className="underline">
          Settings → YouTube
        </Link>
        .
      </p>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <form onSubmit={submit} className="flex flex-col gap-2">
        <Label htmlFor="playlist-link">Playlist link</Label>
        <div className="flex gap-2">
          <Input
            id="playlist-link"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://www.youtube.com/playlist?list=…"
            disabled={busy !== null}
          />
          <Button type="submit" disabled={busy !== null || !link.trim()}>
            Import
          </Button>
        </div>
      </form>

      <section className="flex flex-col gap-2" aria-label="Your playlists">
        <h3 className="text-sm font-medium">Your playlists</h3>
        {playlists.loading && <p className="text-muted-foreground text-sm">Loading…</p>}
        {playlists.error !== undefined && (
          <p className="text-destructive text-sm">{describeYoutubeError(playlists.error)}</p>
        )}
        {playlists.data?.length === 0 && (
          <p className="text-muted-foreground text-sm">You have no playlists on YouTube.</p>
        )}
        {playlists.data && playlists.data.length > 0 && (
          <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
            {playlists.data.map((p) => (
              <li key={p.id} className="flex items-center gap-2 rounded-md border px-3 py-2">
                <ListVideoIcon className="text-muted-foreground size-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate text-sm">{p.title}</span>
                <span className="text-muted-foreground shrink-0 text-xs">
                  {p.videoCount} {p.videoCount === 1 ? "video" : "videos"}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy !== null}
                  onClick={() => void run(p.id)}
                  aria-label={`Import ${p.title}`}
                >
                  Import
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {busy !== null && (
        <p className="text-muted-foreground flex items-center gap-2 text-sm" role="status">
          <LoaderCircleIcon className="size-4 animate-spin" /> Importing…
        </p>
      )}
      {error && (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
