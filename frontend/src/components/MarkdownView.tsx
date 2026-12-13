/**
 * A game's description, rendered from Markdown (F8.24). Rich formatting only: raw HTML is
 * shown as text (no `rehype-raw`), images show their alt text instead of loading anything,
 * and links open in a new tab without passing on the page. Loaded on demand (`lazy`).
 */
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { cx } from "@/utils/cx";

const components: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow">
      {children}
    </a>
  ),
  img: ({ alt }) => <span>{alt}</span>,
};

export default function MarkdownView({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cx("markdown", className)}>
      <Markdown remarkPlugins={[remarkGfm]} components={components}>
        {text}
      </Markdown>
    </div>
  );
}
