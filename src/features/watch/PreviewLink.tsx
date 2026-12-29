import type { ComponentProps, MouseEvent } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { TIMESTAMP_HREF_PREFIX } from "./rehypeTimestamps";

/**
 * Links in the preview. A timestamp jumps the video; a web link opens in the browser (it would
 * otherwise replace the app in its window); `#…` links stay in the page.
 */
export function PreviewLink({
  href = "",
  children,
  onSeek,
  node,
  ...rest
}: ComponentProps<"a"> & { node?: unknown; onSeek: (seconds: number) => void }) {
  function onClick(e: MouseEvent<HTMLAnchorElement>) {
    if (href.startsWith(TIMESTAMP_HREF_PREFIX)) {
      e.preventDefault();
      onSeek(Number(href.slice(TIMESTAMP_HREF_PREFIX.length)));
    } else if (/^(https?:|mailto:)/i.test(href)) {
      e.preventDefault();
      void openUrl(href);
    } else if (!href.startsWith("#")) {
      e.preventDefault();
    }
  }
  const isTime = href.startsWith(TIMESTAMP_HREF_PREFIX);
  return (
    <a
      {...rest}
      href={href}
      onClick={onClick}
      title={isTime ? "Jump the video to this time" : rest.title}
    >
      {children}
    </a>
  );
}
