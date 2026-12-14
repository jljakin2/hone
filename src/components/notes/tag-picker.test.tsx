import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const addTag = vi.fn();
const createTag = vi.fn();
const removeTag = vi.fn();
vi.mock("@/lib/notes/actions", () => ({
  addTag: (...args: unknown[]) => addTag(...args),
  createTag: (...args: unknown[]) => createTag(...args),
  removeTag: (...args: unknown[]) => removeTag(...args),
}));

const { TagPicker } = await import("./tag-picker");

const paper = { id: "t1", name: "paper" };
const writing = { id: "t2", name: "writing" };

beforeEach(() => {
  addTag.mockReset().mockResolvedValue({});
  createTag.mockReset();
  removeTag.mockReset().mockResolvedValue({});
});
afterEach(cleanup);

function renderPicker(noteTags = [writing]) {
  render(
    <>
      <span id="tags-label">Tags</span>
      <TagPicker noteId="n1" noteTags={noteTags} allTags={[paper, writing]} labelledBy="tags-label" />
    </>,
  );
  return screen.getByRole("combobox", { name: "Tags" });
}

// Opens the list from the keyboard, then filters it, as typing would.
function type(input: HTMLElement, value: string) {
  input.focus();
  fireEvent.keyDown(input, { key: "ArrowDown" });
  fireEvent.change(input, { target: { value } });
}

async function choose(name: string) {
  const option = await screen.findByRole("option", { name });
  fireEvent.pointerDown(option, { pointerType: "mouse" });
  fireEvent.pointerUp(option, { pointerType: "mouse" });
  fireEvent.click(option);
}

function chips() {
  return screen.queryAllByRole("button", { name: /^Remove / }).map((button) => button.getAttribute("aria-label"));
}

describe("TagPicker", () => {
  it("shows the note's tags as chips", () => {
    renderPicker([paper, writing]);
    expect(chips()).toEqual(["Remove paper", "Remove writing"]);
  });

  it("adds one of the writer's existing tags", async () => {
    const input = renderPicker();
    type(input, "pap");
    await choose("paper");

    await waitFor(() => expect(addTag).toHaveBeenCalledWith("n1", "t1"));
    expect(chips()).toEqual(["Remove writing", "Remove paper"]);
  });

  it("makes a new tag from what was typed", async () => {
    createTag.mockResolvedValue({ tag: { id: "t3", name: "Thinking" } });
    const input = renderPicker();
    type(input, "Thinking");
    await choose('Create “Thinking”');

    await waitFor(() => expect(createTag).toHaveBeenCalledWith("n1", "Thinking"));
    await waitFor(() => expect(chips()).toEqual(["Remove writing", "Remove Thinking"]));

    type(input, "thinking");
    expect(await screen.findByRole("option", { name: "Thinking" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /Create/ })).toBeNull();
  });

  it("removes a tag", async () => {
    renderPicker([paper, writing]);
    fireEvent.click(screen.getByRole("button", { name: "Remove paper" }));

    await waitFor(() => expect(removeTag).toHaveBeenCalledWith("n1", "t1"));
    expect(chips()).toEqual(["Remove writing"]);
  });

  it("puts the tags back and says so when saving fails", async () => {
    removeTag.mockResolvedValue({ error: "That didn't save. Try again." });
    renderPicker([paper, writing]);
    fireEvent.click(screen.getByRole("button", { name: "Remove paper" }));

    expect((await screen.findByRole("alert")).textContent).toBe("That didn't save. Try again.");
    expect(chips()).toEqual(["Remove paper", "Remove writing"]);
  });

  it("keeps the chips as they were when a new tag cannot be made", async () => {
    createTag.mockResolvedValue({ error: "Tags need a name under 60 characters." });
    const input = renderPicker();
    type(input, "x");
    await choose('Create “x”');

    expect((await screen.findByRole("alert")).textContent).toBe("Tags need a name under 60 characters.");
    expect(chips()).toEqual(["Remove writing"]);
  });

  it("undoes only the change that failed", async () => {
    let failAdd: (result: { error: string }) => void = () => {};
    addTag.mockReturnValue(new Promise((resolve) => (failAdd = resolve)));
    const input = renderPicker();
    type(input, "pap");
    await choose("paper");
    await waitFor(() => expect(addTag).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: "Remove writing" }));
    await waitFor(() => expect(removeTag).toHaveBeenCalledWith("n1", "t2"));
    failAdd({ error: "That didn't save. Try again." });

    expect((await screen.findByRole("alert")).textContent).toBe("That didn't save. Try again.");
    expect(chips()).toEqual([]);
  });

  it("keeps every tag when Escape is pressed with the list closed", async () => {
    const input = renderPicker([paper, writing]);
    input.focus();
    fireEvent.keyDown(input, { key: "Escape" });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(removeTag).not.toHaveBeenCalled();
    expect(chips()).toEqual(["Remove paper", "Remove writing"]);
  });

  it("takes off the last tag with Backspace", async () => {
    const input = renderPicker([paper, writing]);
    input.focus();
    // Backspace in an empty input takes off the last chip, one at a time.
    fireEvent.keyDown(input, { key: "Backspace" });
    await waitFor(() => expect(removeTag).toHaveBeenCalledWith("n1", "t2"));
    expect(chips()).toEqual(["Remove paper"]);
  });
});
