import type {
  DialogProps as AriaDialogProps,
  ModalOverlayProps as AriaModalOverlayProps,
} from "react-aria-components";
import {
  Dialog as AriaDialog,
  DialogTrigger as AriaDialogTrigger,
  Modal as AriaModal,
  ModalOverlay as AriaModalOverlay,
} from "react-aria-components";
import { cx } from "@/utils/cx";
import { trackVisualViewport } from "./visual-viewport";

trackVisualViewport();

export const DialogTrigger = AriaDialogTrigger;

/**
 * A modal closes only from its own buttons (Cancel, ✕) or Esc, never with a click outside:
 * a stray click would lose what was typed in it.
 *
 * The overlay covers the *visual* viewport, not the page: with a phone's keyboard open it
 * ends above the keyboard, so the modal stays in sight (see `visual-viewport.ts`).
 */
export const ModalOverlay = (props: AriaModalOverlayProps) => {
  return (
    <AriaModalOverlay
      {...props}
      isDismissable={false}
      shouldCloseOnInteractOutside={() => false}
      className={(state) =>
        cx(
          "fixed top-(--visual-viewport-top,0px) left-0 z-50 flex h-(--visual-viewport-height,100dvh) w-full items-end justify-center overscroll-contain bg-overlay/70 px-4 outline-hidden backdrop-blur-[6px] sm:items-center sm:justify-center sm:px-8",
          // Vertical padding; with the keyboard open, no gap above it
          "pt-(--modal-pt) pb-(--modal-pb) [--modal-pb:clamp(16px,8vh,64px)] [--modal-pt:16px] sm:[--modal-pb:32px] sm:[--modal-pt:32px]",
          "in-data-keyboard:[--modal-pb:8px] in-data-keyboard:[--modal-pt:8px]",
          // Animations
          state.isEntering && "duration-300 ease-out animate-in fade-in",
          state.isExiting && "duration-200 ease-in animate-out fade-out",
          typeof props.className === "function" ? props.className(state) : props.className,
        )
      }
    />
  );
};

export const Modal = (props: AriaModalOverlayProps) => (
  <AriaModal
    {...props}
    className={(state) =>
      cx(
        "w-full rounded-xl bg-primary align-middle shadow-xl outline-hidden sm:rounded-2xl",
        // Max height based on parent's vertical padding
        "max-h-[calc(var(--visual-viewport-height)-var(--modal-pt)-var(--modal-pb))]",
        // Animations
        state.isEntering && "duration-300 ease-out animate-in zoom-in-95",
        state.isExiting && "duration-200 ease-in animate-out zoom-out-95",
        typeof props.className === "function" ? props.className(state) : props.className,
      )
    }
  />
);

export const Dialog = (props: AriaDialogProps) => (
  <AriaDialog
    {...props}
    className={cx(
      // the one scrolling part: the modal around it does not scroll
      "relative max-h-[inherit] w-full overflow-y-auto overscroll-contain outline-hidden",
      props.className,
    )}
  />
);
