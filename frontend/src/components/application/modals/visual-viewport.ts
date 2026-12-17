/**
 * Keeps modals on the part of the screen the user sees when a phone or tablet opens its
 * keyboard.
 *
 * Mobile browsers (Safari, and Chrome since 108) do not shrink the page for the keyboard: only
 * the *visual* viewport shrinks, and it may also scroll down. A `fixed inset-0` overlay keeps
 * the size of the whole page, so a modal at its bottom ends up behind the keyboard. React Aria
 * sets `--visual-viewport-height` on the overlay; this module adds, on `<html>`:
 *
 * - `--visual-viewport-top`: how far the visual viewport is scrolled down the page, so the
 *   overlay can follow it;
 * - `data-keyboard`: while the keyboard is open, so the overlay drops its bottom gap.
 *
 * When the keyboard has opened, the focused field is scrolled back into view inside the modal.
 */

/** a viewport this much shorter than the page means the keyboard is open */
const KEYBOARD_MIN = 120;

export interface ViewportState {
  /** px, the visual viewport's offset from the top of the layout viewport */
  top: number;
  keyboard: boolean;
}

/**
 * What the overlay needs, from the layout viewport's height (`window.innerHeight`) and the
 * visual viewport. A pinch zoom (scale > 1) is the user looking closer, not a keyboard.
 */
export function viewportState(
  layoutHeight: number,
  visual: { height: number; offsetTop: number; scale: number },
): ViewportState {
  if (visual.scale > 1.01) return { top: 0, keyboard: false };
  return {
    top: Math.max(0, Math.round(visual.offsetTop)),
    keyboard: layoutHeight - visual.height > KEYBOARD_MIN,
  };
}

let installed = false;

/** Start following the visual viewport (once; does nothing outside a browser). */
export function trackVisualViewport(): void {
  if (installed || typeof window === "undefined" || !window.visualViewport) return;
  installed = true;
  const vv = window.visualViewport;
  const root = document.documentElement;
  let wasOpen = false;
  const update = () => {
    const state = viewportState(window.innerHeight, vv);
    root.style.setProperty("--visual-viewport-top", `${state.top}px`);
    if (state.keyboard) root.setAttribute("data-keyboard", "");
    else root.removeAttribute("data-keyboard");
    // the keyboard has just opened: show the field being typed in
    if (state.keyboard && !wasOpen) {
      const field = document.activeElement;
      if (field instanceof HTMLElement && field.closest("[role=dialog]"))
        requestAnimationFrame(() => field.scrollIntoView({ block: "nearest" }));
    }
    wasOpen = state.keyboard;
  };
  vv.addEventListener("resize", update);
  vv.addEventListener("scroll", update);
  update();
}
