/**
 * Write a game's description in Markdown (F8.23): a plain textarea with a small toolbar that
 * edits the text, and a preview. What is stored is the Markdown itself.
 */
import {
  Bold,
  Heading,
  Italic,
  Link2,
  List,
  ListOrdered,
  type LucideIcon,
  TextQuote,
} from "lucide-react";
import { type KeyboardEvent, Suspense, lazy, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ButtonGroup, ButtonGroupItem } from "@/components/base/button-group/button-group";
import { Tooltip, TooltipTrigger } from "@/components/base/tooltip/tooltip";
import { type Edit, link, prefixLines, wrap } from "@/utils/markdownEdit";

const MarkdownView = lazy(() => import("./MarkdownView"));

type Mode = "write" | "preview";
type ToolKey = "bold" | "italic" | "heading" | "bulleted" | "numbered" | "quote" | "link";

export function MarkdownEditor({
  value,
  onChange,
  maxLength,
  label,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  label: string;
  placeholder?: string;
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>("write");
  const area = useRef<HTMLTextAreaElement>(null);

  const apply = (change: (edit: Edit) => Edit) => {
    const el = area.current;
    if (!el) return;
    const next = change({ text: value, start: el.selectionStart, end: el.selectionEnd });
    if (next.text.length > maxLength) return;
    onChange(next.text);
    // put the selection back once React has written the new text
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(next.start, next.end);
    });
  };

  const tools: { key: ToolKey; icon: LucideIcon; run: () => void; shortcut?: string }[] = [
    {
      key: "bold",
      icon: Bold,
      run: () => apply((e) => wrap(e, "**", "**", t("markdown.boldText"))),
      shortcut: "b",
    },
    {
      key: "italic",
      icon: Italic,
      run: () => apply((e) => wrap(e, "_", "_", t("markdown.italicText"))),
      shortcut: "i",
    },
    { key: "heading", icon: Heading, run: () => apply((e) => prefixLines(e, "## ")) },
    { key: "bulleted", icon: List, run: () => apply((e) => prefixLines(e, "- ")) },
    { key: "numbered", icon: ListOrdered, run: () => apply((e) => prefixLines(e, "1. ")) },
    { key: "quote", icon: TextQuote, run: () => apply((e) => prefixLines(e, "> ")) },
    {
      key: "link",
      icon: Link2,
      run: () => apply((e) => link(e, t("markdown.linkText"))),
      shortcut: "k",
    },
  ];

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    const tool = tools.find((x) => x.shortcut === e.key.toLowerCase());
    if (tool) {
      e.preventDefault();
      tool.run();
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-secondary">{label}</span>
        <ButtonGroup
          size="sm"
          aria-label={t("markdown.mode")}
          disallowEmptySelection
          selectedKeys={[mode]}
          onSelectionChange={(keys) => {
            const [next] = [...keys];
            if (next) setMode(next as Mode);
          }}
        >
          <ButtonGroupItem id="write">{t("markdown.write")}</ButtonGroupItem>
          <ButtonGroupItem id="preview">{t("markdown.preview")}</ButtonGroupItem>
        </ButtonGroup>
      </div>
      <div className="overflow-hidden rounded-lg bg-primary shadow-xs ring-1 ring-primary ring-inset focus-within:ring-2 focus-within:ring-brand">
        {mode === "write" ? (
          <>
            <div
              role="toolbar"
              aria-label={t("markdown.toolbar")}
              className="flex flex-wrap gap-0.5 border-b border-secondary px-1.5 py-1"
            >
              {tools.map(({ key, icon: Icon, run }) => (
                <Tooltip key={key} title={t(`markdown.tools.${key}`)} placement="top">
                  <TooltipTrigger
                    aria-label={t(`markdown.tools.${key}`)}
                    onPress={run}
                    className="rounded-md p-1.5 text-fg-quaternary outline-focus-ring hover:bg-primary_hover hover:text-fg-quaternary_hover focus-visible:outline-2"
                  >
                    <Icon className="size-4" aria-hidden />
                  </TooltipTrigger>
                </Tooltip>
              ))}
            </div>
            <textarea
              ref={area}
              aria-label={label}
              className="block min-h-56 w-full resize-y bg-transparent px-3 py-2 font-mono text-sm text-primary outline-hidden placeholder:text-placeholder"
              value={value}
              maxLength={maxLength}
              placeholder={placeholder}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={onKeyDown}
            />
          </>
        ) : (
          <div className="min-h-56 px-4 py-3">
            {value.trim() ? (
              <Suspense fallback={<p className="text-sm text-tertiary">{t("common.loading")}</p>}>
                <MarkdownView text={value} />
              </Suspense>
            ) : (
              <p className="text-sm text-tertiary italic">{t("markdown.nothing")}</p>
            )}
          </div>
        )}
      </div>
      <div className="flex justify-between gap-2 text-xs text-tertiary">
        <span>{t("markdown.help")}</span>
        <span>{t("markdown.count", { count: value.length, max: maxLength })}</span>
      </div>
    </div>
  );
}
