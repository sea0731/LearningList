import { useMemo, type ComponentProps } from "react";
import MDEditor from "@uiw/react-md-editor";
import rehypeSanitize from "rehype-sanitize";
import { useColorMode } from "@/app/colorMode";
import { PreviewLink } from "@/features/watch/PreviewLink";
import { rehypeTimestamps } from "@/features/watch/rehypeTimestamps";

/** An answer shown as Markdown, sanitized like the note's preview; timestamps jump the video. */
export function ChatMarkdown({
  text,
  onSeek,
}: {
  text: string;
  onSeek: (seconds: number) => void;
}) {
  const colorMode = useColorMode();
  const components = useMemo(
    () => ({
      a: (props: ComponentProps<"a"> & { node?: unknown }) => (
        <PreviewLink {...props} onSeek={onSeek} />
      ),
    }),
    [onSeek],
  );
  return (
    <div data-color-mode={colorMode}>
      <MDEditor.Markdown
        source={text}
        // Sanitize first: answers are written by the AI, and the app can call Rust
        rehypePlugins={[rehypeSanitize, rehypeTimestamps]}
        components={components}
        className="bg-transparent! text-sm!"
      />
    </div>
  );
}
