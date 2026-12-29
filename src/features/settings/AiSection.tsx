import { useEffect, useRef, useState, type FormEvent } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "sonner";
import { useData } from "@/app/DataProvider";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { aiCommands, type KeyStatus, type ModelInfo } from "@/lib/aiCommands";
import { describeAiError, sortModels } from "@/lib/aiErrors";

const AI_STUDIO_URL = "https://aistudio.google.com/apikey";
const TEST_QUESTION = "Say hello and name the model you are, in one short sentence.";

interface TestState {
  running: boolean;
  text: string;
  note: string | null;
  error: string | null;
}

/** Settings → AI assistant: the Gemini key (kept in Credential Manager) and the model. */
export function AiSection() {
  const { settings } = useData();
  const [status, setStatus] = useState<KeyStatus | null>(null);
  const [keyText, setKeyText] = useState("");
  const [checking, setChecking] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [models, setModels] = useState<ModelInfo[] | null>(null);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [model, setModel] = useState<string | null>(null);
  const [test, setTest] = useState<TestState | null>(null);
  const testId = useRef<string | null>(null);

  // Stop a test answer when Settings closes
  useEffect(
    () => () => {
      if (testId.current) void aiCommands.cancel(testId.current);
    },
    [],
  );

  useEffect(() => {
    aiCommands
      .keyStatus()
      .then(setStatus)
      .catch((e: unknown) => toast.error(describeAiError(e)));
    settings
      .get("aiModel")
      .then(setModel)
      .catch(() => {});
  }, [settings]);

  // The model list needs the key; load it once a key is saved
  const keySet = status?.set ?? false;
  useEffect(() => {
    if (!keySet) return;
    let current = true;
    aiCommands
      .models()
      .then((list) => current && setModels(sortModels(list)))
      .catch((e: unknown) => current && setModelsError(describeAiError(e)));
    return () => {
      current = false;
    };
  }, [keySet]);

  async function onSaveKey(e: FormEvent) {
    e.preventDefault();
    setChecking(true);
    setKeyError(null);
    try {
      setStatus(await aiCommands.saveKey(keyText));
      setKeyText("");
      setModels(null);
      setModelsError(null);
      toast.success("Gemini API key saved");
    } catch (err) {
      setKeyError(describeAiError(err));
    } finally {
      setChecking(false);
    }
  }

  async function onRemoveKey() {
    setConfirmRemove(false);
    try {
      setStatus(await aiCommands.removeKey());
      setModels(null);
      toast.success("Key removed");
    } catch (err) {
      toast.error(describeAiError(err));
    }
  }

  function onPickModel(id: string) {
    setModel(id);
    settings.set("aiModel", id).catch((e: unknown) => toast.error(String(e)));
  }

  async function onTest(modelId: string) {
    const requestId = crypto.randomUUID();
    testId.current = requestId;
    setTest({ running: true, text: "", note: null, error: null });
    try {
      const done = await aiCommands.ask(
        { requestId, model: modelId, messages: [{ role: "user", text: TEST_QUESTION }] },
        (event) =>
          setTest((t) =>
            t === null
              ? t
              : event.kind === "text"
                ? { ...t, text: t.text + event.text, note: null }
                : { ...t, note: `Gemini is busy, trying again in ${event.afterSecs} s…` },
          ),
      );
      setTest((t) =>
        t === null
          ? t
          : {
              ...t,
              running: false,
              note: done.cancelled
                ? "Stopped."
                : done.outputTokens !== null
                  ? `Done (${done.inputTokens ?? "?"} tokens in, ${done.outputTokens} out).`
                  : "Done.",
            },
      );
    } catch (err) {
      setTest((t) => ({
        text: t?.text ?? "",
        running: false,
        note: null,
        error: describeAiError(err),
      }));
    } finally {
      testId.current = null;
    }
  }

  const chosen = models?.some((m) => m.id === model) ? model : (models?.[0]?.id ?? null);

  return (
    <Card>
      <CardHeader>
        <CardTitle>AI assistant</CardTitle>
        <CardDescription>
          Answers questions about your lessons with Google Gemini. Its free tier needs only an API
          key (no card). On the free tier, Google may use what you send (your questions and notes)
          to improve its products, so keep private things out of notes you ask about.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {status?.set ? (
          <div className="flex flex-wrap items-center gap-3">
            <span>
              Gemini API key saved: <code data-testid="key-last4">…{status.last4}</code>
            </span>
            <span className="text-muted-foreground">(in Windows Credential Manager)</span>
            <Button variant="outline" size="sm" onClick={() => setConfirmRemove(true)}>
              Remove key
            </Button>
          </div>
        ) : (
          <form onSubmit={onSaveKey} className="flex flex-col gap-2">
            <Label htmlFor="gemini-key">Gemini API key</Label>
            <div className="flex gap-2">
              <Input
                id="gemini-key"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="AIza…"
                value={keyText}
                onChange={(e) => setKeyText(e.target.value)}
                aria-invalid={keyError !== null}
              />
              <Button type="submit" disabled={checking || keyText.trim() === ""}>
                {checking ? "Checking…" : "Save key"}
              </Button>
            </div>
            {keyError && (
              <p role="alert" className="text-destructive">
                {keyError}
              </p>
            )}
            <p className="text-muted-foreground">
              Get a free key at{" "}
              <button
                type="button"
                className="text-foreground underline"
                onClick={() => void openUrl(AI_STUDIO_URL)}
              >
                aistudio.google.com
              </button>
              . The key is checked with Google, then kept in Windows Credential Manager, never in
              the app&apos;s database.
            </p>
          </form>
        )}

        {status?.set && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="ai-model">Model</Label>
            {modelsError ? (
              <p className="text-destructive">{modelsError}</p>
            ) : models === null ? (
              <p className="text-muted-foreground">Loading the models…</p>
            ) : (
              <select
                id="ai-model"
                className="border-input bg-background h-9 rounded-md border px-2"
                value={chosen ?? ""}
                onChange={(e) => onPickModel(e.target.value)}
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName} ({m.id})
                  </option>
                ))}
              </select>
            )}
            {chosen && (
              <div className="flex flex-col gap-2">
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={test?.running}
                    onClick={() => void onTest(chosen)}
                  >
                    Test the model
                  </Button>
                  {test?.running && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => testId.current && void aiCommands.cancel(testId.current)}
                    >
                      Stop
                    </Button>
                  )}
                </div>
                {test && (
                  <div aria-live="polite" data-testid="ai-test" className="flex flex-col gap-1">
                    {test.text && <p className="bg-muted rounded-md p-2">{test.text}</p>}
                    {test.running && !test.text && !test.note && (
                      <p className="text-muted-foreground">Asking…</p>
                    )}
                    {test.note && <p className="text-muted-foreground">{test.note}</p>}
                    {test.error && (
                      <p role="alert" className="text-destructive">
                        {test.error}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
            <p className="text-muted-foreground">
              Flash models are fast and have the most free requests per day. Pro models usually
              aren&apos;t free.
            </p>
          </div>
        )}
      </CardContent>

      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title="Remove the Gemini key?"
        confirmLabel="Remove key"
        destructive
        onConfirm={() => void onRemoveKey()}
      >
        The assistant stops working until you add a key again. The key itself stays valid in Google
        AI Studio; delete it there if you don&apos;t need it any more.
      </ConfirmDialog>
    </Card>
  );
}
