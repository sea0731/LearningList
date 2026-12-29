import { useEffect, useState, type FormEvent } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  describeYoutubeError,
  youtubeAccount,
  type YoutubeChannel,
  type YoutubeStatus,
} from "@/lib/youtubeAccount";

const CLOUD_CONSOLE = "https://console.cloud.google.com/apis/credentials";

/** Settings → YouTube: optional Google sign-in, only to import playlists. */
export function YoutubeSection() {
  const [status, setStatus] = useState<YoutubeStatus | null>(null);
  const [channel, setChannel] = useState<YoutubeChannel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingClient, setEditingClient] = useState(false);
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const s = await youtubeAccount.status();
        if (!current) return;
        setStatus(s);
        if (s.connected) {
          const c = await youtubeAccount.channel();
          if (current) setChannel(c);
        }
      } catch (e) {
        if (current) setError(describeYoutubeError(e));
      }
    })();
    return () => {
      current = false;
    };
  }, []);

  async function onSaveClient(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await youtubeAccount.saveClient(clientId, clientSecret);
      setStatus({ clientSet: true, connected: false });
      setChannel(null);
      setEditingClient(false);
      setClientId("");
      setClientSecret("");
    } catch (err) {
      setError(describeYoutubeError(err));
    }
  }

  async function onConnect() {
    setBusy(true);
    setError(null);
    try {
      const c = await youtubeAccount.connect();
      setStatus({ clientSet: true, connected: true });
      setChannel(c);
      toast.success(`Connected to YouTube as ${c.title}`);
    } catch (err) {
      setError(describeYoutubeError(err));
    } finally {
      setBusy(false);
    }
  }

  async function onDisconnect() {
    setConfirmDisconnect(false);
    try {
      await youtubeAccount.disconnect();
      setStatus((s) => (s ? { ...s, connected: false } : s));
      setChannel(null);
    } catch (err) {
      setError(describeYoutubeError(err));
    }
  }

  const showClientForm = status !== null && (!status.clientSet || editingClient);

  return (
    <Card>
      <CardHeader>
        <CardTitle>YouTube</CardTitle>
        <CardDescription>
          Optional: sign in with Google to import your playlists as lessons. The app only asks to
          read your YouTube account, and works without it.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {showClientForm ? (
          <form onSubmit={onSaveClient} className="flex flex-col gap-2">
            <p className="text-muted-foreground">
              Google needs an OAuth client of your own (free):{" "}
              <button
                type="button"
                className="text-foreground underline"
                onClick={() => void openUrl(CLOUD_CONSOLE)}
              >
                Google Cloud console
              </button>{" "}
              → a project with the <strong>YouTube Data API v3</strong> enabled → OAuth consent
              screen (External, Testing, yourself as test user) → Credentials → Create OAuth client
              ID → <strong>Desktop app</strong>. Paste its ID and secret here; they&apos;re kept in
              Windows Credential Manager.
            </p>
            <Label htmlFor="google-client-id">Client ID</Label>
            <Input
              id="google-client-id"
              spellCheck={false}
              placeholder="…apps.googleusercontent.com"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
            />
            <Label htmlFor="google-client-secret">Client secret</Label>
            <Input
              id="google-client-secret"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
            />
            <div className="flex gap-2">
              <Button type="submit" disabled={!clientId.trim() || !clientSecret.trim()}>
                Save client
              </Button>
              {editingClient && (
                <Button type="button" variant="ghost" onClick={() => setEditingClient(false)}>
                  Cancel
                </Button>
              )}
            </div>
          </form>
        ) : status?.connected ? (
          <div className="flex flex-wrap items-center gap-3">
            <span data-testid="youtube-account">
              {channel ? `Connected as ${channel.title}` : "Connected"}
            </span>
            <Button variant="outline" size="sm" onClick={() => setConfirmDisconnect(true)}>
              Disconnect
            </Button>
          </div>
        ) : status?.clientSet ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={busy} onClick={() => void onConnect()}>
              {busy ? "Waiting for the browser…" : "Connect"}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setEditingClient(true)}>
              Change OAuth client
            </Button>
            {busy && (
              <span className="text-muted-foreground">
                Sign in in the browser window that opened, then come back.
              </span>
            )}
          </div>
        ) : null}

        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </CardContent>

      <ConfirmDialog
        open={confirmDisconnect}
        onOpenChange={setConfirmDisconnect}
        title="Disconnect YouTube?"
        confirmLabel="Disconnect"
        destructive
        onConfirm={() => void onDisconnect()}
      >
        The app forgets the sign-in and tells Google. Lessons you imported stay.
      </ConfirmDialog>
    </Card>
  );
}
