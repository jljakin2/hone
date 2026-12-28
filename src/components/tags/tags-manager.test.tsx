import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { closeScope, openScope } from "@/lib/kept-store";
import { heldTagChanges, holdTagChange, tagChangeSaved } from "@/lib/notes/tag-changes";

import { TagsManager } from "./tags-manager";

const actions = vi.hoisted(() => ({ mergeTags: vi.fn(async () => ({ moved: 1, already: 0, items: 2, file: null, undo: null })), countInCommon: vi.fn(async () => ({ count: 0 })) }));
// The bar's own button asks for the app's sidebar, which is not what is tried here.
vi.mock("@/components/app-frame/sidebar-toggle", () => ({ SidebarToggle: () => null }));
vi.mock("@/lib/tags/actions", () => actions);
vi.mock("next/navigation", () => ({ usePathname: () => "/tags", useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }) }));

const tag = (id: string, name: string) => ({ id, name, items: 1, filePath: null, fileHasText: false });
const [craft, making] = [tag("7c9e6679-7425-40de-944b-e07fc1f90ae7", "craft"), tag("8c9e6679-7425-40de-944b-e07fc1f90ae7", "making")];

beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = () => {};
  openScope("u1:w1");
});
afterEach(() => {
  cleanup();
  closeScope("u1:w1");
  vi.unstubAllGlobals();
});

// A note opened within half a minute showed the merged tag again, and changing it there would have made it anew.
it("does not bring back a tag merged away on a note it was just put on", async () => {
  tagChangeSaved("n1", holdTagChange("n1", { id: craft.id, name: craft.name, on: true }));
  tagChangeSaved("n1", holdTagChange("n1", { id: making.id, name: making.name, on: true }));
  render(<TagsManager tags={[craft, making]}>{null}</TagsManager>);
  fireEvent.click(screen.getAllByRole("button", { name: "More for craft" })[0]);
  fireEvent.click(await screen.findByRole("menuitem", { name: /Merge/ }));
  fireEvent.click(await screen.findByRole("option", { name: /making/ }));
  const confirm = await screen.findByRole("button", { name: /^Merge/ });
  await act(async () => fireEvent.click(confirm));
  expect(actions.mergeTags).toHaveBeenCalledWith(craft.id, making.id);
  expect(heldTagChanges("n1").map((one) => one.name)).toEqual(["making"]);
});
