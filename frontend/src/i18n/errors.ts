/**
 * Turns errors into text in the current language.
 *
 * Backend errors carry a stable code (`error-codes.json`, exported by
 * `backend/scripts/export_error_codes.py`) translated as `errors.<code>`. Unknown codes fall
 * back to the server's English message. Keep error objects in state and call `errorMessage`
 * while rendering, so a language change re-translates them.
 */
import { ApiError } from "../api/client";
import { SEAT_KEYS, type Tile } from "../api/types";
import i18next from "./index";
import { formatters } from "./format";

type LooseT = (key: string, options?: Record<string, unknown>) => string;
const t = (key: string, options?: Record<string, unknown>) =>
  (i18next.t as unknown as LooseT)(key, options);

/** An error raised by the UI itself, translated as `errors.<code>`. */
export class UiError extends Error {
  constructor(
    public code: string,
    public params: Record<string, unknown> = {},
  ) {
    super(code);
  }
}

const isTile = (v: unknown): v is Tile =>
  Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === "number");

const seatName = (v: unknown) =>
  typeof v === "number" && SEAT_KEYS[v] ? t(`seats.${SEAT_KEYS[v]}`) : String(v);

/** Params as the translations expect them: seat names, "6-4" tiles, joined lists. */
export function localizeParams(params: Record<string, unknown>): Record<string, unknown> {
  const { list } = formatters(i18next.language);
  const out: Record<string, unknown> = { ...params };
  for (const key of ["seat", "other_seat", "current"]) {
    if (key in params) out[key] = seatName(params[key]);
  }
  if (isTile(params.tile)) out.tile = `${params.tile[0]}-${params.tile[1]}`;
  if (Array.isArray(params.tiles))
    out.tiles = list(params.tiles.filter(isTile).map(([a, b]) => `${a}-${b}`));
  if (typeof params.provider === "string" && params.provider)
    out.provider = params.provider[0].toUpperCase() + params.provider.slice(1);
  if (Array.isArray(params.fields))
    out.fields = list(
      params.fields.map((f) => {
        const key = `fields.${String(f)}`;
        return i18next.exists(key) ? t(key) : String(f);
      }),
    );
  if (typeof params.reason === "string") {
    // the reason is itself a code using the same params (games.invalid_setup → domino.*)
    const { reason, ...rest } = params;
    out.reason = translateCode(reason, rest) ?? reason;
  }
  return out;
}

/** `errors.<code>` filled with `params`, or null when the catalogue has no such code. */
export function translateCode(code: string, params: Record<string, unknown> = {}): string | null {
  const key = `errors.${code}`;
  if (!i18next.exists(key)) return null;
  return t(key, localizeParams(params));
}

/** Text for any error thrown by the API client or the UI. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError || err instanceof UiError) {
    const text = err.code ? translateCode(err.code, err.params) : null;
    if (text) return text;
    if (err instanceof ApiError && err.message) return err.message;
  }
  if (err instanceof TypeError) return t("errors.network"); // fetch could not reach the server
  return t("errors.generic");
}
