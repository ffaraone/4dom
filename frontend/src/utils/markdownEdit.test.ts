import { describe, expect, it } from "vitest";
import { link, prefixLines, wrap } from "./markdownEdit";

describe("markdown toolbar", () => {
  it("wraps the selection, and unwraps it again", () => {
    const bold = wrap({ text: "a word here", start: 2, end: 6 }, "**", "**", "bold");
    expect(bold).toEqual({ text: "a **word** here", start: 4, end: 8 });
    expect(wrap(bold, "**", "**", "bold")).toEqual({ text: "a word here", start: 2, end: 6 });
  });

  it("inserts a selected placeholder when nothing is selected", () => {
    expect(wrap({ text: "ab", start: 1, end: 1 }, "_", "_", "italic")).toEqual({
      text: "a_italic_b",
      start: 2,
      end: 8,
    });
  });

  it("makes a link and selects its URL", () => {
    const out = link({ text: "see rules", start: 4, end: 9 }, "text");
    expect(out.text).toBe("see [rules](https://)");
    expect(out.text.slice(out.start, out.end)).toBe("https://");
  });

  it("prefixes every selected line, numbering lists", () => {
    const text = "one\ntwo\nthree";
    expect(prefixLines({ text, start: 1, end: 5 }, "- ").text).toBe("- one\n- two\nthree");
    expect(prefixLines({ text, start: 0, end: text.length }, "1. ").text).toBe(
      "1. one\n2. two\n3. three",
    );
    // a heading replaces a list mark, and applying it again removes it
    const heading = prefixLines({ text: "- one", start: 0, end: 0 }, "## ");
    expect(heading.text).toBe("## one");
    expect(prefixLines(heading, "## ").text).toBe("one");
  });
});
