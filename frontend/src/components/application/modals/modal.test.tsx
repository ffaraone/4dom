import { isValidElement } from "react";
import type { ModalOverlayProps } from "react-aria-components";
import { describe, expect, it } from "vitest";
import { ModalOverlay } from "./modal";

/** The props the shared overlay hands to React Aria. */
const overlayProps = (props: ModalOverlayProps) => {
  const element = ModalOverlay(props);
  if (!isValidElement<ModalOverlayProps>(element)) throw new Error("not an element");
  return element.props;
};

// the tests run in Node: any object stands for the element clicked
const clicked = {} as Element;

describe("ModalOverlay", () => {
  it("never closes with a click outside, even when asked to", () => {
    const props = overlayProps({ isOpen: true, isDismissable: true });
    expect(props.isDismissable).toBe(false);
    expect(props.shouldCloseOnInteractOutside?.(clicked)).toBe(false);
  });

  it("still closes with Esc", () => {
    expect(overlayProps({ isOpen: true }).isKeyboardDismissDisabled).not.toBe(true);
  });
});
