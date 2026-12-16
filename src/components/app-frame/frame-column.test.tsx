import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let pathname = "/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

const { FrameColumn, isWidePath } = await import("./frame-column");
const { frameColumnClass, wideColumnClass } = await import("./frame-skeleton");

afterEach(cleanup);

describe("isWidePath", () => {
  it("is wide for the inbox's pile, an open note and every page of a piece, and reading width elsewhere", () => {
    for (const path of ["/inbox", "/notes/n1", "/pieces/new", "/pieces/p1", "/pieces/p1/gather", "/pieces/p1/write"]) {
      expect(isWidePath(path), path).toBe(true);
    }
    for (const path of ["/", "/notecards", "/essays", "/import", "/export"]) {
      expect(isWidePath(path), path).toBe(false);
    }
  });
});

describe("FrameColumn", () => {
  it("takes its width from the address, whatever the page holds", () => {
    pathname = "/";
    render(<FrameColumn><p>Home</p></FrameColumn>);
    expect(screen.getByText("Home").parentElement?.className).toBe(frameColumnClass);
    cleanup();

    pathname = "/pieces/p1/write";
    render(<FrameColumn><p>Write</p></FrameColumn>);
    expect(screen.getByText("Write").parentElement?.className).toBe(wideColumnClass);
  });
});
