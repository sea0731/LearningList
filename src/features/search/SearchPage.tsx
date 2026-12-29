import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { SearchIcon } from "lucide-react";
import { useData } from "@/app/DataProvider";
import { Input } from "@/components/ui/input";
import type { SearchHit } from "@/data/search";
import { searchWords } from "@/data/search";
import { watchPath } from "@/features/watch/paths";
import { highlightParts, snippet } from "./highlight";

/** Waits this long after the last key before searching. */
export const SEARCH_DELAY_MS = 200;

/** Search across all notes and video titles. The search is kept in the address (`?q=`). */
export function SearchPage() {
  const { search } = useData();
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const [text, setText] = useState(query);
  const [result, setResult] = useState<{ query: string; hits: SearchHit[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Typing updates the address a moment later; the address decides what is searched
  useEffect(() => {
    if (text === query) return;
    const timer = window.setTimeout(
      () => setParams(text.trim() ? { q: text } : {}, { replace: true }),
      SEARCH_DELAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, [text, query, setParams]);

  useEffect(() => {
    if (!query.trim()) return;
    let current = true;
    search.find(query).then(
      (hits) => {
        if (!current) return;
        setResult({ query, hits });
        setError(null);
      },
      (e: unknown) => current && setError(String(e)),
    );
    return () => {
      current = false;
    };
  }, [search, query]);

  const words = searchWords(query);
  const hits = query.trim() && result?.query === query ? result.hits : null;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
      <h1 className="text-2xl font-semibold">Search</h1>
      <div className="relative">
        <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input
          type="search"
          aria-label="Search notes and video titles"
          placeholder="Search notes and video titles…"
          className="pl-9"
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoFocus
        />
      </div>

      {error && <p className="text-destructive text-sm">Couldn't search: {error}</p>}

      {!query.trim() && (
        <p className="text-muted-foreground text-sm">
          Finds words anywhere in your notes and video titles, in every lesson. Several words: all
          of them must be there.
        </p>
      )}

      {hits?.length === 0 && (
        <p className="text-muted-foreground text-sm">Nothing found for “{query.trim()}”.</p>
      )}

      {hits && hits.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="Results">
          {hits.map((hit) => (
            <li key={hit.itemId}>
              <Link
                to={`${watchPath(hit.lessonId, hit.itemId)}?q=${encodeURIComponent(query.trim())}`}
                className="bg-card hover:border-foreground/20 flex flex-col gap-1 rounded-lg border p-3 transition-colors"
              >
                <span className="text-muted-foreground text-xs">{hit.lessonTitle}</span>
                <span className="font-medium">
                  <Highlighted text={hit.videoTitle} words={words} />
                </span>
                <span className="text-muted-foreground text-sm">
                  <Highlighted text={snippet(hit.noteMarkdown, words)} words={words} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Highlighted({ text, words }: { text: string; words: string[] }) {
  return highlightParts(text, words).map((part, i) =>
    part.hit ? (
      <mark key={i} className="text-foreground rounded-sm bg-yellow-200 px-0.5 dark:bg-yellow-700">
        {part.text}
      </mark>
    ) : (
      <span key={i}>{part.text}</span>
    ),
  );
}
