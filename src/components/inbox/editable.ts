/** Whether keys and pastes aimed at this element are the writer typing into it. */
export function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** The image files in a paste or a drop. */
export function imageFiles(files: FileList | null | undefined): File[] {
  return [...(files ?? [])].filter((file) => file.type.startsWith("image/"));
}

let opener: (() => void) | null = null;
// When the capture was asked for before anything could open it: it opens once
// something can, unless that takes so long the writer has moved on.
let waiting: number | null = null;
const waitFor = 5000;

/** The app says how the capture opens, for as long as it is mounted. */
export function onOpenCapture(open: () => void): () => void {
  opener = open;
  if (waiting !== null && Date.now() - waiting < waitFor) open();
  waiting = null;
  return () => {
    if (opener === open) opener = null;
  };
}

/** Opens the capture, on whatever page the writer is, or as soon as it can be. */
export function openCapture() {
  if (opener) opener();
  else waiting = Date.now();
}

/** A key held while the capture opens: words, a deletion, or a key that closes it. */
export type HeldKey = { key: string; mod?: boolean };

/** The capture's field, once it is there. */
const field = () => {
  const element = document.getElementById("capture");
  return element instanceof HTMLTextAreaElement ? element : null;
};

/** Puts words into the capture where its cursor is, as if typed. */
export function typeIntoCapture(text: string): boolean {
  return typeInto(field(), text);
}

function typeInto(target: HTMLInputElement | HTMLTextAreaElement | null, text: string): boolean {
  if (!target || !text) return false;
  target.setRangeText(text, target.selectionStart ?? target.value.length, target.selectionEnd ?? target.value.length, "end");
  target.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}

/** The field the writer is in, when it takes typed words. */
function focusedField() {
  const active = document.activeElement;
  if (active instanceof HTMLTextAreaElement) return active;
  if (active instanceof HTMLInputElement && ["text", "search", "email", "url", ""].includes(active.type)) return active;
  return null;
}

/** Held words the capture will not take go back to the field the writer is in, if any. */
export function giveBack(held: HeldKey[]) {
  typeInto(
    focusedField(),
    held.map(({ key, mod }) => (mod ? "" : key === "Enter" ? "\n" : key.length === 1 ? key : "")).join(""),
  );
}

/** Whether a key is one the capture takes, so it is held while the capture opens. */
export function isHeld(event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "isComposing">): boolean {
  if (event.isComposing) return false;
  if (event.metaKey || event.ctrlKey) return event.key === "Enter";
  return event.key.length === 1 || ["Enter", "Backspace", "Escape"].includes(event.key);
}

/**
 * Holds every key typed from the moment the capture is asked for until its
 * field has the cursor, then types them there in order, so nothing typed
 * while it opens is lost. `early` are keys a page still loading held.
 */
let holding: HeldKey[] | null = null;

export function holdKeys(early: HeldKey[] = []) {
  // Already holding: the capture is on its way, and these join what waits for it.
  if (holding) {
    holding.push(...early);
    return;
  }
  const held = [...early];
  holding = held;
  const press = (event: KeyboardEvent) => {
    // Keys meant for a field, the capture's or another the writer chose, are theirs.
    if (isEditable(event.target) || !isHeld(event)) return;
    event.preventDefault();
    event.stopPropagation();
    held.push({ key: event.key, mod: event.metaKey || event.ctrlKey });
  };
  const stop = () => {
    holding = null;
    removeEventListener("keydown", press, true);
    document.removeEventListener("focusin", arrived);
    clearTimeout(timer);
  };
  const arrived = (event: Event) => {
    if (event.target !== field()) return;
    stop();
    void replay(held);
  };
  addEventListener("keydown", press, true);
  document.addEventListener("focusin", arrived);
  // Should the capture never take the cursor, it gets it with the words; should
  // it never come, the words go to the field the writer is in, if any.
  const timer = setTimeout(() => {
    stop();
    const target = field();
    if (!target) return giveBack(held);
    target.focus();
    void replay(held);
  }, waitFor);
  if (document.activeElement === field()) {
    stop();
    void replay(held);
  }
}

async function replay(held: HeldKey[]) {
  let text = "";
  const flush = () => {
    typeIntoCapture(text);
    text = "";
  };
  for (const { key, mod } of held) {
    if (key === "Backspace" && text) text = text.slice(0, -1);
    else if (key === "Enter" && !mod) text += "\n";
    else if (key.length === 1) text += key;
    else {
      flush();
      // The words are in before the key that closes the capture reads them.
      await new Promise(requestAnimationFrame);
      const target = field();
      if (key === "Backspace" && target && target.selectionStart > 0) {
        target.setRangeText("", target.selectionStart - 1, target.selectionEnd, "end");
        target.dispatchEvent(new Event("input", { bubbles: true }));
      } else {
        target?.dispatchEvent(
          new KeyboardEvent("keydown", { key, metaKey: mod, ctrlKey: mod, bubbles: true, cancelable: true }),
        );
      }
    }
  }
  flush();
}
