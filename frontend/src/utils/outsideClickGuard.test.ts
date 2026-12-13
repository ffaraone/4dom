import { describe, expect, it } from "vitest";
import { createOutsideClickGuard } from "./outsideClickGuard";

/** an event with the fields the guard reads (the tests run without a DOM) */
const fire = (target: EventTarget, type: string, fields: Record<string, unknown> = {}) =>
  target.dispatchEvent(Object.assign(new Event(type), { button: 0, ctrlKey: false, ...fields }));

describe("outside click guard", () => {
  it("lets a plain click close the dialog", () => {
    const target = new EventTarget();
    const guard = createOutsideClickGuard(target);
    fire(target, "pointerdown");
    expect(guard.shouldClose()).toBe(true);
  });

  it("ignores the click that closes a context menu, then closes again", () => {
    const target = new EventTarget();
    const guard = createOutsideClickGuard(target);
    fire(target, "pointerdown", { button: 2 });
    fire(target, "contextmenu", { button: 2 });
    fire(target, "pointerdown"); // closes the browser's menu
    expect(guard.shouldClose()).toBe(false);
    fire(target, "pointerdown");
    expect(guard.shouldClose()).toBe(true);
  });

  it("ignores Ctrl+click (a right-click on a Mac)", () => {
    const target = new EventTarget();
    const guard = createOutsideClickGuard(target);
    fire(target, "pointerdown", { ctrlKey: true });
    expect(guard.shouldClose()).toBe(false);
  });

  it("forgets the menu once one of its items was chosen", () => {
    const target = new EventTarget();
    const guard = createOutsideClickGuard(target);
    fire(target, "contextmenu", { button: 2 });
    fire(target, "paste");
    fire(target, "pointerdown");
    expect(guard.shouldClose()).toBe(true);
  });
});
