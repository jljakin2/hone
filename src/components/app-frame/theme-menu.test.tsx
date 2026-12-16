import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "next-themes";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Button } from "@/components/ui/button";
import { SidebarProvider, useSidebar } from "@/components/ui/sidebar";
import { stubMatchMedia } from "@/test/match-media";

import { ThemeMenu } from "./theme-menu";

beforeEach(() => {
  stubMatchMedia(false);
  localStorage.clear();
  document.documentElement.className = "";
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderMenu() {
  render(
    <ThemeProvider attribute="class">
      <SidebarProvider>
        <ThemeMenu />
      </SidebarProvider>
    </ThemeProvider>,
  );
}

function SheetState() {
  const { openMobile } = useSidebar();
  return <p>{openMobile ? "sheet open" : "sheet closed"}</p>;
}

async function openMenu() {
  fireEvent.click(screen.getByRole("button", { name: "Theme" }));
  return screen.findByRole("menu");
}

describe("ThemeMenu", () => {
  it("offers Light, Dark and System, with System picked until the writer chooses", async () => {
    renderMenu();
    await openMenu();
    const items = screen.getAllByRole("menuitemradio");
    expect(items.map((item) => item.textContent)).toEqual(["Light", "Dark", "System"]);
    expect(screen.getByRole("menuitemradio", { name: "System" }).getAttribute("aria-checked")).toBe("true");
  });

  it("keeps the choice on this device and applies it to the page", async () => {
    renderMenu();
    await openMenu();
    await act(async () => fireEvent.click(screen.getByRole("menuitemradio", { name: "Dark" })));

    expect(localStorage.getItem("theme")).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

    await openMenu();
    expect(screen.getByRole("menuitemradio", { name: "Dark" }).getAttribute("aria-checked")).toBe("true");
    await act(async () => fireEvent.click(screen.getByRole("menuitemradio", { name: "Light" })));
    expect(localStorage.getItem("theme")).toBe("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("closes the phone's menu sheet once the writer has picked", async () => {
    stubMatchMedia(true);
    function OpenSheet() {
      const { setOpenMobile } = useSidebar();
      return (
        <Button type="button" onClick={() => setOpenMobile(true)}>
          Open the sheet
        </Button>
      );
    }
    render(
      <ThemeProvider attribute="class">
        <SidebarProvider>
          <OpenSheet />
          <SheetState />
          <ThemeMenu />
        </SidebarProvider>
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Open the sheet" }));
    expect(screen.getByText("sheet open")).toBeTruthy();
    await openMenu();
    await act(async () => fireEvent.click(screen.getByRole("menuitemradio", { name: "Dark" })));
    expect(screen.getByText("sheet closed")).toBeTruthy();
  });
});
