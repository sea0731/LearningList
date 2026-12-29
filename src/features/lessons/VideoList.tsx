import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CircleCheckIcon,
  CircleIcon,
  ExternalLinkIcon,
  GripVerticalIcon,
  MoreVerticalIcon,
  Trash2Icon,
} from "lucide-react";
import { Link } from "react-router";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { LessonItem } from "@/data/lessonItems";
import { cn } from "@/lib/utils";
import { watchPath } from "@/features/watch/paths";
import { resumeAt } from "@/features/watch/progress";
import { formatTime } from "@/features/watch/timestamps";
import { youtubeThumbnailUrl, youtubeWatchUrl } from "@/lib/youtube/videoId";

interface Props {
  items: LessonItem[];
  /** Move the item at `from` to `to`. */
  onMove: (from: number, to: number) => void;
  /** Mark the video done, or not done any more. */
  onToggleDone: (item: LessonItem) => void;
  onRemove: (item: LessonItem) => void;
}

/** The lesson's videos, in order. Reorder by dragging the handle, or with Move up / down. */
export function VideoList({ items, onMove, onToggleDone, onRemove }: Props) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = items.findIndex((i) => i.id === active.id);
    const to = items.findIndex((i) => i.id === over.id);
    if (from >= 0 && to >= 0) onMove(from, to);
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
        <ol className="flex flex-col gap-2" aria-label="Videos">
          {items.map((item, index) => (
            <VideoRow
              key={item.id}
              item={item}
              index={index}
              last={index === items.length - 1}
              onMove={onMove}
              onToggleDone={onToggleDone}
              onRemove={onRemove}
            />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function VideoRow({
  item,
  index,
  last,
  onMove,
  onToggleDone,
  onRemove,
}: {
  item: LessonItem;
  index: number;
  last: boolean;
  onMove: Props["onMove"];
  onToggleDone: Props["onToggleDone"];
  onRemove: Props["onRemove"];
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "bg-card flex items-center gap-3 rounded-lg border border-l-4 p-2",
        item.done
          ? "border-l-green-600 dark:border-l-green-500"
          : resumeAt(item.lastPosition) > 0
            ? "border-l-blue-500"
            : "border-l-border",
        isDragging && "relative z-10 shadow-lg",
      )}
    >
      <button
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Drag to reorder ${item.videoTitle}`}
        className="text-muted-foreground hover:text-foreground cursor-grab touch-none rounded p-1 active:cursor-grabbing"
      >
        <GripVerticalIcon className="size-4" />
      </button>
      <span className="text-muted-foreground w-6 text-right text-sm tabular-nums">{index + 1}</span>
      <Link
        to={watchPath(item.lessonId, item.id)}
        className="group focus-visible:ring-ring flex min-w-0 flex-1 items-center gap-3 rounded outline-none focus-visible:ring-2"
      >
        <img
          src={youtubeThumbnailUrl(item.youtubeVideoId)}
          alt=""
          className="aspect-video w-32 shrink-0 rounded bg-black object-cover"
          loading="lazy"
        />
        <div className="min-w-0 flex-1">
          <div className="line-clamp-2 font-medium group-hover:underline">{item.videoTitle}</div>
          <div className="text-muted-foreground truncate text-sm">
            {item.metaFetched ? item.channel : "Title not fetched yet (offline?)"}
          </div>
          <Progress item={item} />
        </div>
      </Link>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Options for ${item.videoTitle}`}>
            <MoreVerticalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem disabled={index === 0} onSelect={() => onMove(index, index - 1)}>
            <ArrowUpIcon /> Move up
          </DropdownMenuItem>
          <DropdownMenuItem disabled={last} onSelect={() => onMove(index, index + 1)}>
            <ArrowDownIcon /> Move down
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onToggleDone(item)}>
            {item.done ? <CircleIcon /> : <CircleCheckIcon />}
            {item.done ? "Mark as not done" : "Mark as done"}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void openUrl(youtubeWatchUrl(item.youtubeVideoId))}>
            <ExternalLinkIcon /> Open on YouTube
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => onRemove(item)}>
            <Trash2Icon /> Remove
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

/** "Done", or where the video continues. */
function Progress({ item }: { item: LessonItem }) {
  if (item.done) {
    return (
      <div className="flex items-center gap-1 text-xs text-green-700 dark:text-green-400">
        <CircleCheckIcon className="size-3.5" /> Done
      </div>
    );
  }
  const at = resumeAt(item.lastPosition);
  if (at === 0) return null;
  return (
    <div className="text-xs text-blue-700 dark:text-blue-400">Continues at {formatTime(at)}</div>
  );
}
