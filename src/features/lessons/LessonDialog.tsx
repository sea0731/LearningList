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
import { Textarea } from "@/components/ui/textarea";

export interface LessonFields {
  title: string;
  description: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Values to edit; empty for a new lesson. */
  initial?: LessonFields;
  onSave: (fields: LessonFields) => Promise<void>;
}

/** Dialog to create a lesson or change its title and description. */
export function LessonDialog({ open, onOpenChange, initial, onSave }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* Mounted only while open, so the fields start fresh every time */}
        {open && (
          <LessonForm initial={initial} onSave={onSave} onCancel={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function LessonForm({
  initial,
  onSave,
  onCancel,
}: {
  initial?: LessonFields;
  onSave: Props["onSave"];
  onCancel: () => void;
}) {
  const editing = initial !== undefined;
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError("Give the lesson a title");
      return;
    }
    setSaving(true);
    try {
      await onSave({ title, description });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{editing ? "Edit lesson" : "New lesson"}</DialogTitle>
        <DialogDescription>
          {editing
            ? "Change the title or description."
            : "A lesson is a list of videos with notes."}
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-2">
        <Label htmlFor="lesson-title">Title</Label>
        <Input
          id="lesson-title"
          value={title}
          autoFocus
          onChange={(e) => {
            setTitle(e.target.value);
            setError(null);
          }}
          placeholder="e.g. Rust for beginners"
          aria-invalid={error !== null}
        />
        {error && <p className="text-destructive text-sm">{error}</p>}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="lesson-description">Description (optional)</Label>
        <Textarea
          id="lesson-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
        />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {editing ? "Save" : "Create"}
        </Button>
      </DialogFooter>
    </form>
  );
}
