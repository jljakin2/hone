import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Input } from "@/components/ui/input";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const { CaptureKey } = await import("./capture-key");
const { earlyKeyScript } = await import("./early-key");
const { onOpenCapture } = await import("./editable");

/** Runs the script the page's head runs before anything else has loaded. */
function loadEarly() {
  new Function(earlyKeyScript)();
}

beforeEach(() => {
  push.mockReset();
  // An inbox that came and went takes any opening an earlier test left waiting.
  onOpenCapture(() => undefined)();
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  (window as { honeEarlyKey?: { stop(): void } }).honeEarlyKey?.stop();
  delete (window as { honeEarlyKey?: unknown }).honeEarlyKey;
});

describe("CaptureKey", () => {
  it("opens the inbox with its capture open on N from any other page", () => {
    render(<CaptureKey />);
    fireEvent.keyDown(window, { key: "n" });
    expect(push).toHaveBeenCalledWith("/inbox");
  });

  it("opens the capture in place when the inbox is open", () => {
    const open = vi.fn();
    const stop = onOpenCapture(open);
    render(<CaptureKey />);
    fireEvent.keyDown(window, { key: "N" });
    expect(open).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
    stop();
  });

  it("on the inbox before it has loaded, opens the capture once it has", () => {
    window.history.replaceState(null, "", "/inbox");
    render(<CaptureKey />);
    fireEvent.keyDown(window, { key: "n" });
    expect(push).not.toHaveBeenCalled();
    const open = vi.fn();
    const stop = onOpenCapture(open);
    expect(open).toHaveBeenCalledTimes(1);
    stop();
  });

  it("leaves N alone while typing, with another key held, or with a menu or dialog open", () => {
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
    expect(push).not.toHaveBeenCalled();
  });

  it("catches an N pressed while the page is still loading, and acts on it once it has", () => {
    loadEarly();
    fireEvent.keyDown(document.body, { key: "n" });
    expect(push).not.toHaveBeenCalled();
    render(<CaptureKey />);
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/inbox");

    // Once loaded, the page's own handler is the only one.
    fireEvent.keyDown(document.body, { key: "n" });
    expect(push).toHaveBeenCalledTimes(2);
    cleanup();
    render(<CaptureKey />);
    expect(push).toHaveBeenCalledTimes(2);
  });

  it("does not act on an early N pressed on a page since left", () => {
    loadEarly();
    window.history.pushState(null, "", "/sign-in");
    fireEvent.keyDown(document.body, { key: "n" });
    window.history.pushState(null, "", "/");
    render(<CaptureKey />);
    expect(push).not.toHaveBeenCalled();
  });

  it("does not act later on an early key that was typing, held with another, or not N", () => {
    loadEarly();
    const field = document.createElement("input");
    document.body.append(field);
    fireEvent.keyDown(field, { key: "n" });
    fireEvent.keyDown(document.body, { key: "n", ctrlKey: true });
    fireEvent.keyDown(document.body, { key: "m" });
    render(<CaptureKey />);
    expect(push).not.toHaveBeenCalled();
  });
});
