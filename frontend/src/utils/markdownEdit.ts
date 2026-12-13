/**
 * The Markdown editor's toolbar actions (F8.23), as pure functions of the text and the
 * selection: they return the new text and what to select afterwards.
 */

export interface Edit {
  text: string;
  start: number;
  end: number;
}

/**
 * Put `before` and `after` around the selection (bold, italic, link). With nothing selected,
 * `placeholder` is inserted and selected, so typing replaces it. Wrapping again unwraps.
 */
export function wrap(
  { text, start, end }: Edit,
  before: string,
  after: string,
  placeholder: string,
): Edit {
  const selected = text.slice(start, end);
  if (
    selected &&
    text.slice(start - before.length, start) === before &&
    text.slice(end, end + after.length) === after
  ) {
    const from = start - before.length;
    return {
      text: text.slice(0, from) + selected + text.slice(end + after.length),
      start: from,
      end: from + selected.length,
    };
  }
  const inner = selected || placeholder;
  const head = text.slice(0, start) + before;
  return {
    text: head + inner + after + text.slice(end),
    start: head.length,
    end: head.length + inner.length,
  };
}

/** A link around the selection; the URL placeholder is selected, ready to be pasted over. */
export function link(edit: Edit, placeholder: string): Edit {
  const label = edit.text.slice(edit.start, edit.end) || placeholder;
  const head = edit.text.slice(0, edit.start) + "[" + label + "](";
  const url = "https://";
  return {
    text: head + url + ")" + edit.text.slice(edit.end),
    start: head.length,
    end: head.length + url.length,
  };
}

export type LinePrefix = "# " | "## " | "- " | "1. " | "> ";

const PREFIX = /^(#{1,6} |[-*+] |\d+\. |> )/;

/**
 * Start every line of the selection with `prefix` (heading, list, quote); numbered lists
 * count up. If every line already has it, it is taken away instead.
 */
export function prefixLines({ text, start, end }: Edit, prefix: LinePrefix): Edit {
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const toBreak = text.indexOf("\n", end);
  const to = toBreak === -1 ? text.length : toBreak;
  const lines = text.slice(from, to).split("\n");
  const numbered = prefix === "1. ";
  const has = (line: string) => (numbered ? /^\d+\. /.test(line) : line.startsWith(prefix));
  const remove = lines.every(has);
  const block = lines
    .map((line, i) => {
      if (remove) return line.replace(PREFIX, "");
      const bare = line.replace(PREFIX, "");
      return (numbered ? `${i + 1}. ` : prefix) + bare;
    })
    .join("\n");
  return {
    text: text.slice(0, from) + block + text.slice(to),
    start: from,
    end: from + block.length,
  };
}
