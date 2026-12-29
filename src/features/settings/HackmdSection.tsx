import { useEffect, useState, type FormEvent } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { hackmdCommands, type HackmdUser } from "@/lib/hackmdCommands";
import { describeHackmdError } from "@/lib/hackmdErrors";

const TOKEN_PAGE = "https://hackmd.io/settings#api";

type Account =
  | { state: "loading" }
  | { state: "none" }
  | { state: "connected"; user: HackmdUser | null; error: string | null };

/** Settings → HackMD: the personal API token (kept in Credential Manager). */
export function HackmdSection() {
  const [account, setAccount] = useState<Account>({ state: "loading" });
  const [token, setToken] = useState("");
  const [checking, setChecking] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const { connected } = await hackmdCommands.status();
        if (!current) return;
        if (!connected) return setAccount({ state: "none" });
        setAccount({ state: "connected", user: null, error: null });
        // Asks HackMD, so a revoked token shows here
        const user = await hackmdCommands.me();
        if (current) setAccount({ state: "connected", user, error: null });
      } catch (e) {
        if (current)
          setAccount((a) =>
            a.state === "connected" ? { ...a, error: describeHackmdError(e) } : { state: "none" },
          );
      }
    })();
    return () => {
      current = false;
    };
  }, []);

  async function onConnect(e: FormEvent) {
    e.preventDefault();
    setChecking(true);
    setTokenError(null);
    try {
      const user = await hackmdCommands.connect(token);
      setAccount({ state: "connected", user, error: null });
      setToken("");
      toast.success(`Connected to HackMD as ${user.name}`);
    } catch (err) {
      setTokenError(describeHackmdError(err));
    } finally {
      setChecking(false);
    }
  }

  async function onDisconnect() {
    setConfirmDisconnect(false);
    try {
      await hackmdCommands.disconnect();
      setAccount({ state: "none" });
      toast.success("HackMD disconnected");
    } catch (err) {
      toast.error(describeHackmdError(err));
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>HackMD</CardTitle>
        <CardDescription>
          Optional: keep a video&apos;s note in HackMD instead of only in the app. Connect with a
          personal API token; the app then reads and writes the notes you link.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {account.state === "connected" ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <span data-testid="hackmd-account">
                {account.user
                  ? `Connected as ${account.user.name}`
                  : account.error
                    ? "A token is saved"
                    : "Connected…"}
              </span>
              <span className="text-muted-foreground">(token in Windows Credential Manager)</span>
              <Button variant="outline" size="sm" onClick={() => setConfirmDisconnect(true)}>
                Disconnect
              </Button>
            </div>
            {account.error && (
              <p role="alert" className="text-destructive">
                {account.error}
              </p>
            )}
          </div>
        ) : account.state === "none" ? (
          <form onSubmit={onConnect} className="flex flex-col gap-2">
            <Label htmlFor="hackmd-token">HackMD API token</Label>
            <div className="flex gap-2">
              <Input
                id="hackmd-token"
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                aria-invalid={tokenError !== null}
              />
              <Button type="submit" disabled={checking || token.trim() === ""}>
                {checking ? "Checking…" : "Connect"}
              </Button>
            </div>
            {tokenError && (
              <p role="alert" className="text-destructive">
                {tokenError}
              </p>
            )}
            <p className="text-muted-foreground">
              Create a token in{" "}
              <button
                type="button"
                className="text-foreground underline"
                onClick={() => void openUrl(TOKEN_PAGE)}
              >
                HackMD → Settings → API
              </button>
              . It&apos;s checked with HackMD, then kept in Windows Credential Manager, never in the
              app&apos;s database.
            </p>
          </form>
        ) : null}
      </CardContent>

      <ConfirmDialog
        open={confirmDisconnect}
        onOpenChange={setConfirmDisconnect}
        title="Disconnect HackMD?"
        confirmLabel="Disconnect"
        destructive
        onConfirm={() => void onDisconnect()}
      >
        The token is removed from this computer. Linked notes stop syncing until you connect again.
        The token itself stays valid on HackMD; delete it there if you don&apos;t need it any more.
      </ConfirmDialog>
    </Card>
  );
}
