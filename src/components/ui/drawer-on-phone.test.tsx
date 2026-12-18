import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { stubMatchMedia } from "@/test/match-media";
import { pick } from "@/test/pick";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./alert-dialog";
import { Button } from "./button";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "./combobox";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "./dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Fields the writer can type in, leaving out the one Base UI keeps for forms. */
const fields = "input:not([aria-hidden=true])";
/** The search field in a combobox's drawer, once it is open. */
function searchField() {
  const field = document.querySelector<HTMLInputElement>(`[data-slot=combobox-content] ${fields}`);
  if (!field) throw new Error("No search field open");
  return field;
}
const inDrawer = (element: Element) => element.closest("[data-slot=drawer-popup]") !== null;
const tapOutside = () => fireEvent.click(document.querySelector("[data-slot=drawer-overlay]")!);

function Menu() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button />}>Note menu</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuGroup>
          <DropdownMenuItem>Delete</DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Theme</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem>Dark</DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const kinds = [
  { value: "idea", label: "Idea" },
  { value: "quote", label: "Quote" },
];

function KindPicker() {
  const [kind, setKind] = useState("idea");
  return (
    <Select items={kinds} value={kind} onValueChange={(next) => setKind(next ?? "idea")}>
      <SelectTrigger aria-label="Kind">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {kinds.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const notes = ["Gardens", "Paper"];

function LinkANote() {
  const [query, setQuery] = useState("");
  return (
    <>
      <label htmlFor="link">Link a note</label>
      <Combobox items={notes} value={null} inputValue={query} onInputValueChange={setQuery}>
        <ComboboxInput id="link" placeholder="Search your notes" showTrigger={false} />
        <ComboboxContent>
          <ComboboxList>{(note: string) => <ComboboxItem key={note} value={note}>{note}</ComboboxItem>}</ComboboxList>
        </ComboboxContent>
      </Combobox>
    </>
  );
}

function Tags() {
  const anchor = useComboboxAnchor();
  const [picked, setPicked] = useState(["Gardens"]);
  return (
    <Combobox items={notes} multiple value={picked} onValueChange={setPicked}>
      <ComboboxChips ref={anchor} aria-label="Tags on this note">
        <ComboboxValue>
          {(value: string[]) => value.map((tag) => <ComboboxChip key={tag}>{tag}</ComboboxChip>)}
        </ComboboxValue>
        <ComboboxChipsInput aria-label="Tags" placeholder={picked.length ? "" : "Add a tag"} />
      </ComboboxChips>
      <ComboboxContent anchor={anchor} searchPlaceholder="Add a tag">
        <ComboboxList>{(tag: string) => <ComboboxItem key={tag} value={tag}>{tag}</ComboboxItem>}</ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

function Capture() {
  return (
    <Dialog>
      <DialogTrigger render={<Button />}>Add</DialogTrigger>
      <DialogContent>
        <DialogTitle>New capture</DialogTitle>
        <textarea aria-label="Words" />
      </DialogContent>
    </Dialog>
  );
}

function Confirm() {
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button />}>Delete note</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>Delete this note?</AlertDialogTitle>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <AlertDialogAction>Delete</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Each kind of menu: how to open it, and what shows once it is open. */
/** Opens a menu as the writer does: a tap, or on a computer typing in a combobox's field. */
function open(opener: HTMLElement) {
  if (opener instanceof HTMLInputElement) {
    fireEvent.keyDown(opener, { key: "ArrowDown" });
    fireEvent.change(opener, { target: { value: "a" } });
  }
  else fireEvent.click(opener);
}

const button = (name: string) => () => screen.getByRole("button", { name });
const labelled = (name: string) => () => screen.getByLabelText(name, { selector: "button, input" });
const menus = [
  { kind: "a dropdown menu", ui: <Menu />, opener: button("Note menu"), shown: () => screen.getByRole("menu") },
  { kind: "a select", ui: <KindPicker />, opener: labelled("Kind"), shown: () => screen.getByRole("listbox") },
  {
    kind: "a combobox",
    ui: <LinkANote />,
    opener: labelled("Link a note"),
    // On a phone its search field sits beside the list, in the same popup.
    shown: () => screen.getByRole("listbox").closest<HTMLElement>("[data-slot=combobox-content]")!,
  },
  { kind: "a dialog", ui: <Capture />, opener: button("Add"), shown: () => screen.getByRole("dialog") },
  { kind: "a confirmation", ui: <Confirm />, opener: button("Delete note"), shown: () => screen.getByRole("alertdialog") },
];

describe("menus and dialogs on a phone", () => {
  it.each(menus)("opens $kind as a drawer from the bottom on a phone", async ({ ui, opener, shown }) => {
    stubMatchMedia(true);
    render(ui);
    open(opener());
    await waitFor(() => expect(inDrawer(shown())).toBe(true));
  });

  it.each(menus)("opens $kind as before on a computer", async ({ ui, opener, shown }) => {
    stubMatchMedia(false);
    render(ui);
    open(opener());
    await waitFor(() => expect(shown()).toBeTruthy());
    expect(inDrawer(shown())).toBe(false);
    expect(document.querySelector("[data-slot=drawer-popup]")).toBeNull();
  });

  it.each(menus.flatMap((menu) => [true, false].map((phone) => ({ ...menu, phone }))))(
    "closes $kind on Escape and gives focus back to what opened it (phone: $phone)",
    async ({ ui, opener, shown, phone }) => {
      stubMatchMedia(phone);
      render(ui);
      const trigger = opener();
      trigger.focus();
      open(trigger);
      // Focus goes in; a combobox's field in the page keeps it as the list opens.
      const focused = trigger instanceof HTMLInputElement ? trigger : null;
      await waitFor(() => expect((focused ?? shown()).contains(document.activeElement)).toBe(true));
      fireEvent.keyDown(document.activeElement!, { key: "Escape" });
      await waitFor(() => expect(document.activeElement).toBe(trigger));
    },
  );

  it("closes a menu's drawer on a tap outside, keeping what was picked", async () => {
    stubMatchMedia(true);
    render(<KindPicker />);
    await pick("Kind", "Quote");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(screen.getByLabelText("Kind").textContent).toContain("Quote");

    fireEvent.click(screen.getByLabelText("Kind"));
    await screen.findByRole("listbox");
    act(tapOutside);
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(screen.getByLabelText("Kind").textContent).toContain("Quote");
  });

  it("opens a sub-menu in its own drawer over the menu's", async () => {
    stubMatchMedia(true);
    render(<Menu />);
    fireEvent.click(screen.getByRole("button", { name: "Note menu" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Theme" }));
    const dark = await screen.findByRole("menuitem", { name: "Dark" });
    expect(inDrawer(dark)).toBe(true);
    expect(document.querySelectorAll("[data-slot=drawer-popup]")).toHaveLength(2);
  });

  it("puts a combobox's one search field at the top of its drawer, and keeps what was typed when it closes", async () => {
    stubMatchMedia(true);
    render(<LinkANote />);
    // In the page, a button that opens the drawer; the field is in the drawer.
    const opener = screen.getByLabelText("Link a note");
    expect(opener.tagName).toBe("BUTTON");
    expect(document.querySelector(fields)).toBeNull();
    fireEvent.click(opener);
    const field = await waitFor(() => searchField());
    expect(field.getAttribute("aria-label")).toBe("Link a note");
    await waitFor(() => expect(document.activeElement).toBe(field));
    expect(inDrawer(field)).toBe(true);
    expect(document.querySelectorAll(fields)).toHaveLength(1);
    const popup = field.closest("[data-slot=combobox-content]")!;
    expect(popup.querySelector("input")).toBe(field);

    fireEvent.change(field, { target: { value: "Gar" } });
    expect(within(screen.getByRole("listbox")).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Gardens",
    ]);
    act(tapOutside);
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(opener.textContent).toBe("Gar");

    fireEvent.click(opener);
    expect((await waitFor(() => searchField())).value).toBe("Gar");
  });

  it("shows a combobox's picks in the page without opening it", async () => {
    stubMatchMedia(true);
    render(<Tags />);
    expect(within(screen.getByLabelText("Tags on this note")).getByText("Gardens")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Tags"));
    fireEvent.click(await screen.findByRole("option", { name: "Paper" }));
    await waitFor(() => expect(within(screen.getByLabelText("Tags on this note")).getByText("Paper")).toBeTruthy());
  });

  it.each([
    { kind: "a dropdown menu", ui: <Menu />, opener: button("Note menu"), name: "Note menu", inside: "menu" },
    { kind: "a select", ui: <KindPicker />, opener: labelled("Kind"), name: "Kind", inside: "listbox" },
    { kind: "a combobox", ui: <LinkANote />, opener: labelled("Link a note"), name: "Link a note", inside: "listbox" },
    { kind: "a combobox of chips", ui: <Tags />, opener: labelled("Tags"), name: "Tags", inside: "listbox" },
  ])("makes the drawer of $kind a dialog named as its opener is, around the menu", async ({ ui, opener, name, inside }) => {
    stubMatchMedia(true);
    render(ui);
    open(opener());
    const drawer = await screen.findByRole("dialog", { name });
    expect(drawer.getAttribute("data-slot")).toBe("drawer-popup");
    expect(within(drawer).getByRole(inside)).toBeTruthy();
    // One dialog: a combobox's own popup is not a second one inside it.
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("keeps a combobox's opener a combobox before and after it opens", async () => {
    stubMatchMedia(true);
    render(<LinkANote />);
    const opener = screen.getByLabelText("Link a note");
    expect(opener.getAttribute("role")).toBe("combobox");
    fireEvent.click(opener);
    await screen.findByRole("listbox");
    act(tapOutside);
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(opener.getAttribute("role")).toBe("combobox");
  });

  it("puts a sub-menu's drawer beside the menu's, not inside it, so the menu fading out leaves its rows showing", async () => {
    stubMatchMedia(true);
    render(<Menu />);
    fireEvent.click(screen.getByRole("button", { name: "Note menu" }));
    const theme = await screen.findByRole("menuitem", { name: "Theme" });
    fireEvent.click(theme);
    const dark = await screen.findByRole("menuitem", { name: "Dark" });
    const menuDrawer = theme.closest("[data-slot=drawer-popup]")!;
    expect(menuDrawer.contains(dark)).toBe(false);
    expect(dark.closest("[data-slot=drawer-popup]")!.parentElement!.closest("[data-slot=drawer-content]")).toBeNull();
  });

  it("keeps a combobox drawer's handle and search field above the list, which alone scrolls", async () => {
    stubMatchMedia(true);
    render(<Tags />);
    fireEvent.click(screen.getByLabelText("Tags"));
    const list = await screen.findByRole("listbox");
    const drawer = list.closest<HTMLElement>("[data-slot=drawer-popup]")!;
    const handle = drawer.querySelector("[data-slot=drawer-swipe-handle]")!;
    const field = searchField();
    for (const fixed of [handle, field]) {
      expect(list.contains(fixed)).toBe(false);
      expect(fixed.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(list.className).toMatch(/overflow-y-auto/);
    expect(field.closest("[data-slot=combobox-content]")!.className).toMatch(/\boverflow-hidden\b/);
  });

  it("lifts a dialog's drawer above a phone's keyboard, shrinking it to fit", async () => {
    stubMatchMedia(true);
    const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0 });
    vi.stubGlobal("visualViewport", viewport);
    vi.stubGlobal("innerHeight", 844);
    render(<Capture />);
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    const drawer = await screen.findByRole("dialog");
    expect(drawer.style.getPropertyValue("--keyboard-inset")).toBe("0px");
    viewport.height = 508;
    act(() => {
      viewport.dispatchEvent(new Event("resize"));
    });
    expect(drawer.style.getPropertyValue("--keyboard-inset")).toBe("336px");
    expect(drawer.className).toMatch(/bottom-\(--keyboard-inset\)/);
  });

  it.each([
    { kind: "a combobox", ui: <LinkANote />, opener: "Link a note" },
    { kind: "a combobox of chips", ui: <Tags />, opener: "Tags" },
  ])("lifts the drawer of $kind above a phone's keyboard, at the same height whatever the list holds", async ({ ui, opener }) => {
    stubMatchMedia(true);
    const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0 });
    vi.stubGlobal("visualViewport", viewport);
    vi.stubGlobal("innerHeight", 844);
    render(ui);
    fireEvent.click(screen.getByLabelText(opener));
    const drawer = (await screen.findByRole("listbox")).closest<HTMLElement>("[data-slot=drawer-popup]")!;
    viewport.height = 508;
    act(() => {
      viewport.dispatchEvent(new Event("resize"));
    });
    expect(drawer.style.getPropertyValue("--keyboard-inset")).toBe("336px");
    expect(drawer.className).toMatch(/bottom-\(--keyboard-inset\)/);
    // A set height, not the list's: a filter that leaves few rows does not shrink it.
    expect(drawer.className).toMatch(/\[--drawer-content-height:calc\(100dvh-6rem-var\(--keyboard-inset\)\)\]/);
  });

  it("gives the tag picker's drawer field words to show while it is empty", async () => {
    stubMatchMedia(true);
    render(<Tags />);
    fireEvent.click(screen.getByLabelText("Tags"));
    await screen.findByRole("listbox");
    expect(searchField().placeholder).toBe("Add a tag");
  });

  it("gives a dialog drawer's close button a 44px target", async () => {
    stubMatchMedia(true);
    render(<Capture />);
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect((await screen.findByRole("button", { name: "Close" })).className).toMatch(/\bsize-11\b/);
  });

  it("closes a dialog's drawer on a tap outside", async () => {
    stubMatchMedia(true);
    render(<Capture />);
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await screen.findByRole("dialog");
    act(tapOutside);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps a menu open as the kind it opened as when the window crosses the phone's width", async () => {
    const media = stubMatchMedia(false);
    render(<Capture />);
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    const words = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Words" });
    words.focus();
    fireEvent.change(words, { target: { value: "Half a thought" } });
    media.set(true);
    expect(screen.getByRole("textbox", { name: "Words" })).toBe(words);
    expect(document.activeElement).toBe(words);
    expect(words.value).toBe("Half a thought");
    expect(inDrawer(words)).toBe(false);
  });
});
