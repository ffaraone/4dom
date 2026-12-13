/**
 * Keeps a dialog open after a right-click. React Aria already ignores the right button, but:
 * - on Linux and Windows the left click that closes the browser's context menu also reaches
 *   the page, and on the backdrop it counted as a click outside the dialog;
 * - on a Mac, Ctrl+click is a right-click with the left button.
 * The guard watches the document (capture phase, before React Aria) and tells the overlay to
 * ignore an outside press that is the first one after a context menu, or one with Ctrl held.
 */
export interface OutsideClickGuard {
  /** false while the current press should not close a dialog */
  shouldClose: () => boolean;
}

export function createOutsideClickGuard(target: EventTarget): OutsideClickGuard {
  let menuOpen = false; // a context menu opened and no press has closed it yet
  let ignore = false; // the press in progress closes a menu, or is a Ctrl+click

  target.addEventListener(
    "contextmenu",
    () => {
      menuOpen = true;
    },
    true,
  );
  target.addEventListener(
    "pointerdown",
    (event) => {
      const { button, ctrlKey } = event as PointerEvent;
      if (button > 0) return; // React Aria ignores these presses anyway
      ignore = menuOpen || ctrlKey;
      menuOpen = false;
    },
    true,
  );
  // a menu item was chosen (copy, paste…) or the menu was left with the keyboard
  const menuDone = () => {
    menuOpen = false;
  };
  for (const type of ["copy", "cut", "paste", "keydown"]) {
    target.addEventListener(type, menuDone, true);
  }

  return { shouldClose: () => !ignore };
}

/** The guard on this page's document (none outside a browser, e.g. in tests). */
export const outsideClickGuard: OutsideClickGuard =
  typeof document === "undefined" ? { shouldClose: () => true } : createOutsideClickGuard(document);
