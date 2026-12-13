/**
 * Under the table: who made the game (F8.25), its rating (F8.27) and its description (F8.23,
 * F8.24), long ones folded. The owner and editors write the description in a modal.
 */
import { ChevronDown, ChevronUp, FilePen, NotebookPen } from "lucide-react";
import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/base/buttons/button";
import { api } from "../api/client";
import { DESCRIPTION_MAX, type Game } from "../api/types";
import { errorMessage } from "../i18n/errors";
import { AppModal } from "./AppModal";
import { Byline } from "./ContentCards";
import { RatingPanel } from "./StarRating";
import { MarkdownEditor } from "./MarkdownEditor";

const MarkdownView = lazy(() => import("./MarkdownView"));

/** Taller descriptions are folded to this height (px) until "Show more". */
const FOLDED = 240;

export function GameAbout({
  game,
  canEdit,
  onSaved,
}: {
  game: Game;
  canEdit: boolean;
  onSaved: (game: Game) => void;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const text = game.description;

  useEffect(() => setOpen(false), [game.id]);

  // fold only what is really taller, once it is rendered (the view loads lazily)
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const measure = () => setLong(el.scrollHeight > FOLDED + 40);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text]);

  const [rateError, setRateError] = useState<unknown>(null);
  const showRating = game.audience === "public" || game.rating.count > 0;
  const rate = async (stars: number | null) => {
    setRateError(null);
    try {
      onSaved(await api.games.rate(game.id, stars));
    } catch (e) {
      setRateError(e);
    }
  };

  const edit = () => {
    setDraft(text ?? "");
    setError(null);
    setEditing(true);
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.games.update(game.id, { description: draft.trim() || null }));
      setEditing(false);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card flex flex-col gap-3 p-4 sm:p-5" aria-labelledby="game-about">
      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium text-tertiary">
          {t("game.about.by", { count: game.authors.length })}
        </span>
        <Byline people={game.authors} date={null} />
      </div>
      {showRating && (
        <div className="border-t border-secondary pt-3">
          <RatingPanel
            rating={game.rating}
            onRate={rate}
            error={rateError ? errorMessage(rateError) : null}
          />
        </div>
      )}
      <div className="flex items-center justify-between gap-3 border-t border-secondary pt-3">
        <h2 id="game-about" className="text-md font-semibold text-primary">
          {t("game.about.title")}
        </h2>
        {canEdit && text && (
          <Button color="secondary" size="sm" iconLeading={FilePen} onPress={edit}>
            {t("game.about.edit")}
          </Button>
        )}
      </div>
      {text ? (
        <>
          <div
            ref={body}
            className={long && !open ? "relative overflow-hidden" : undefined}
            style={long && !open ? { maxHeight: FOLDED } : undefined}
          >
            <Suspense fallback={<p className="text-sm text-tertiary">{t("common.loading")}</p>}>
              <MarkdownView text={text} />
            </Suspense>
            {long && !open && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-linear-to-t from-bg-primary" />
            )}
          </div>
          {long && (
            <Button
              color="link-gray"
              size="sm"
              className="self-start"
              iconLeading={open ? ChevronUp : ChevronDown}
              onPress={() => setOpen(!open)}
            >
              {open ? t("game.about.less") : t("game.about.more")}
            </Button>
          )}
        </>
      ) : !canEdit ? (
        <p className="text-sm text-tertiary italic">{t("game.about.none")}</p>
      ) : (
        <button
          type="button"
          onClick={edit}
          className="flex items-center gap-3 rounded-lg border border-dashed border-primary px-4 py-3 text-left text-sm text-tertiary outline-focus-ring hover:bg-primary_hover focus-visible:outline-2"
        >
          <NotebookPen className="size-5 shrink-0 text-fg-quaternary" aria-hidden />
          {t("game.about.empty")}
        </button>
      )}
      <AppModal
        isOpen={editing}
        onClose={() => setEditing(false)}
        icon={NotebookPen}
        title={t("game.about.editTitle")}
        description={t("game.about.editDescription")}
        submitLabel={t("common.save")}
        onSubmit={save}
        busy={busy}
        error={error}
        wide
      >
        <MarkdownEditor
          label={t("game.about.label")}
          value={draft}
          onChange={setDraft}
          maxLength={DESCRIPTION_MAX}
          placeholder={t("game.about.placeholder")}
        />
      </AppModal>
    </section>
  );
}
