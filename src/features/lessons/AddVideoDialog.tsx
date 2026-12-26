import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Adds the video; returns an error message, or null when it was added. */
  onAdd: (link: string) => Promise<string | null>;
}

export function AddVideoDialog({ open, onOpenChange, onAdd }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {open && <AddVideoForm onAdd={onAdd} onCancel={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function AddVideoForm({ onAdd, onCancel }: { onAdd: Props["onAdd"]; onCancel: () => void }) {
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setAdding(true);
    const problem = await onAdd(link);
    setAdding(false);
    if (problem) setError(problem);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Add a video</DialogTitle>
        <DialogDescription>
          Paste a YouTube link. The video gets its own note, which starts from a template.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-2">
        <Label htmlFor="video-link">YouTube link</Label>
        <Input
          id="video-link"
          value={link}
          autoFocus
          placeholder="https://www.youtube.com/watch?v=…"
          onChange={(e) => {
            setLink(e.target.value);
            setError(null);
          }}
          aria-invalid={error !== null}
        />
        {error && <p className="text-destructive text-sm">{error}</p>}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={adding || !link.trim()}>
          {adding ? "Adding…" : "Add video"}
        </Button>
      </DialogFooter>
    </form>
  );
}
