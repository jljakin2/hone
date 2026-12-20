import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Input } from "@/components/ui/input";

const { CaptureKey } = await import("./capture-key");
const { earlyKeyScript } = await import("./early-key");
const { onOpenCapture } = await import("./editable");

/** Runs the script the page's head runs before anything else has loaded. */
function loadEarly() {
  new Function(earlyKeyScript)();
}

const open = vi.fn();
let stop = () => {};
beforeEach(() => {
  open.mockReset();
  // Takes any opening an earlier test left waiting.
  onOpenCapture(() => undefined)();
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  stop();
  arrive().remove();
});

/** The capture's field arriving with the cursor in it, which ends any keys held for it. */
function arrive() {
  const field = document.createElement("textarea");
  field.id = "capture";
  document.body.append(field);
  field.focus();
  return field;
}

/** The app, ready to open its capture. */
function ready() {
  stop = onOpenCapture(open);
}
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  (window as { honeEarlyKey?: { stop(): void } }).honeEarlyKey?.stop();
  delete (window as { honeEarlyKey?: unknown }).honeEarlyKey;
});

describe("CaptureKey", () => {
  it("opens the capture in place on N, on any page", () => {
    ready();
    window.history.replaceState(null, "", "/notecards");
    render(<CaptureKey />);
    fireEvent.keyDown(window, { key: "n" });
    expect(open).toHaveBeenCalledTimes(1);
    arrive().remove();
    fireEvent.keyDown(window, { key: "N" });
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("opens the capture again while it is still closing", () => {
    ready();
    const closing = document.createElement("div");
    closing.setAttribute("role", "dialog");
    closing.setAttribute("data-capture-dialog", "");
    document.body.append(closing);
    render(<CaptureKey />);
    fireEvent.keyDown(window, { key: "n" });
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("before the app is ready, opens the capture once it is", () => {
    render(<CaptureKey />);
    fireEvent.keyDown(window, { key: "n" });
    expect(open).not.toHaveBeenCalled();
    ready();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("leaves N alone while typing, with another key held, or with a menu or dialog open", () => {
    ready();
    const { container } = render(
      <>
        <CaptureKey />
        <Input aria-label="Search" />
      </>,
    );
    fireEvent.keyDown(window, { key: "m" });
    fireEvent.keyDown(window, { key: "n", metaKey: true });
    fireEvent.keyDown(window, { key: "n", repeat: true });
    fireEvent.keyDown(container.querySelector("input")!, { key: "n" });
    container.querySelector("input")!.blur();
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    document.body.append(menu);
    fireEvent.keyDown(window, { key: "n" });
    expect(open).not.toHaveBeenCalled();
  });

  it("catches an N pressed while the page is still loading, and the words typed after it", async () => {
    ready();
    loadEarly();
    fireEvent.keyDown(document.body, { key: "n" });
    for (const key of ["H", "i"]) expect(fireEvent.keyDown(document.body, { key })).toBe(false);
    expect(open).not.toHaveBeenCalled();
    render(<CaptureKey />);
    expect(open).toHaveBeenCalledTimes(1);
    const field = arrive();
    await waitFor(() => expect(field.value).toBe("Hi"));

    // Once loaded, the page's own handler is the only one.
    field.remove();
    fireEvent.keyDown(document.body, { key: "n" });
    expect(open).toHaveBeenCalledTimes(2);
    cleanup();
    render(<CaptureKey />);
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("does not act on an early N pressed on a page since left", () => {
    loadEarly();
    window.history.pushState(null, "", "/sign-in");
    fireEvent.keyDown(document.body, { key: "n" });
    window.history.pushState(null, "", "/");
    ready();
    render(<CaptureKey />);
    expect(open).not.toHaveBeenCalled();
  });

  it("holds no key on the sign-in pages, which have no capture", () => {
    for (const page of ["/sign-in", "/sign-up"]) {
      window.history.replaceState(null, "", page);
      loadEarly();
      for (const key of ["n", "Enter", " ", "a"]) expect(fireEvent.keyDown(document.body, { key })).toBe(true);
      (window as { honeEarlyKey?: { stop(): void } }).honeEarlyKey?.stop();
    }
  });

  it("holds no key on the landing page, at its own address or at the home address", () => {
    const landing = document.createElement("div");
    landing.setAttribute("data-landing", "");
    document.body.append(landing);
    for (const page of ["/welcome", "/"]) {
      window.history.replaceState(null, "", page);
      loadEarly();
      for (const key of ["n", "Enter", " ", "a"]) expect(fireEvent.keyDown(document.body, { key })).toBe(true);
      (window as { honeEarlyKey?: { stop(): void } }).honeEarlyKey?.stop();
    }
    landing.remove();
  });

  it("does not act later on an early key that was typing, held with another, or not N", () => {
    loadEarly();
    const field = document.createElement("input");
    document.body.append(field);
    fireEvent.keyDown(field, { key: "n" });
    fireEvent.keyDown(document.body, { key: "n", ctrlKey: true });
    fireEvent.keyDown(document.body, { key: "m" });
    ready();
    render(<CaptureKey />);
    expect(open).not.toHaveBeenCalled();
  });
});
