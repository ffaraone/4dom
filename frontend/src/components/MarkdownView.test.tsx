import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import MarkdownView from "./MarkdownView";

const html = (text: string) => renderToStaticMarkup(<MarkdownView text={text} />);

describe("MarkdownView", () => {
  it("renders rich formatting", () => {
    const out = html(
      "# Title\n\n**bold** *it* ~~old~~\n\n- a\n- [x] done\n\n| a | b |\n|---|---|\n| 1 | 2 |",
    );
    expect(out).toContain("<h1>Title</h1>");
    expect(out).toContain("<strong>bold</strong>");
    expect(out).toContain("<del>old</del>");
    expect(out).toContain("<table>");
    expect(out).toContain('type="checkbox"');
  });

  it("never renders raw HTML", () => {
    const out = html('<script>alert(1)</script>\n\n<img src="x" onerror="alert(1)">');
    expect(out).not.toContain("<script");
    expect(out).not.toContain("<img");
    expect(out).toContain("&lt;script&gt;");
  });

  it("loads no images and opens links safely", () => {
    const out = html("![the board](https://example.com/x.png) [rules](https://example.com)");
    expect(out).not.toContain("<img");
    expect(out).toContain("the board");
    expect(out).toContain('rel="noopener noreferrer nofollow"');
    expect(out).toContain('target="_blank"');
  });

  it("drops javascript: links", () => {
    expect(html("[x](javascript:alert(1))")).not.toContain("javascript:");
  });
});
