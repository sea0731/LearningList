import { useRef, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { clampSplit, splitAt, SPLIT_MAX, SPLIT_MIN, SPLIT_STEP } from "./split";

interface Props {
  /** The box the split is measured in. */
  containerRef: RefObject<HTMLElement | null>;
  value: number;
  /** While dragging, on every move. */
  onChange: (value: number) => void;
  /** When dragging ends or after a key press: time to save. */
  onCommit: (value: number) => void;
  /** Dragging started (true) or ended (false). */
  onDragging?: (dragging: boolean) => void;
}

/** The bar between video and note. Drag it, or focus it and use ← → (Home resets to half). */
export function SplitDivider({ containerRef, value, onChange, onCommit, onDragging }: Props) {
  const dragging = useRef(false);
  const last = useRef(value);

  function valueAt(e: PointerEvent) {
    const box = containerRef.current?.getBoundingClientRect();
    return box ? splitAt(e.clientX, box) : value;
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    // Keep getting the moves even over the video's iframe
    e.currentTarget.setPointerCapture(e.pointerId);
    dragging.current = true;
    last.current = value;
    onDragging?.(true);
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!dragging.current) return;
    last.current = valueAt(e);
    onChange(last.current);
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    if (!dragging.current) return;
    dragging.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    onDragging?.(false);
    onCommit(last.current);
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    let next: number | null = null;
    if (e.key === "ArrowLeft") next = value - SPLIT_STEP;
    else if (e.key === "ArrowRight") next = value + SPLIT_STEP;
    else if (e.key === "Home") next = 0.5;
    if (next === null) return;
    e.preventDefault();
    next = clampSplit(next);
    onChange(next);
    onCommit(next);
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize video and note"
      aria-valuemin={Math.round(SPLIT_MIN * 100)}
      aria-valuemax={Math.round(SPLIT_MAX * 100)}
      aria-valuenow={Math.round(value * 100)}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      className={cn(
        "group relative z-10 w-2 shrink-0 cursor-col-resize touch-none outline-none",
        "focus-visible:bg-ring/40",
      )}
    >
      <div className="bg-border group-hover:bg-ring absolute inset-y-0 left-1/2 w-px -translate-x-1/2 transition-colors" />
    </div>
  );
}
