import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { PieceList } from "./piece-list";

afterEach(cleanup);

describe("PieceList", () => {
  it("says when there are no pieces", () => {
    render(<PieceList pieces={[]} />);
    expect(screen.getByText(/No pieces yet/)).toBeTruthy();
  });
});
