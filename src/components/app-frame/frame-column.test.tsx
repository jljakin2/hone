import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let pathname = "/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

const { FrameColumn } = await import("./frame-column");
const { frameColumnClass, wideColumnClass } = await import("./frame-skeleton");

afterEach(cleanup);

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
