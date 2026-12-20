"use client";

import { EditorView } from "@codemirror/view";
import {
  BoldIcon,
  Heading2Icon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListTodoIcon,
  SquareCodeIcon,
  TextQuoteIcon,
  type LucideIcon,
} from "lucide-react";
import { memo, useLayoutEffect, useRef, useSyncExternalStore } from "react";

import { isMac, Keys } from "@/components/command-menu/keys";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerTitle, usePhoneWhileOpen } from "@/components/ui/drawer";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { useIsMobile } from "@/hooks/use-mobile";
import { activeFormats, insertLink, toggleBlock, toggleInline, type Format, type StateCommand } from "@/lib/editor/format";
import type { BlockKind } from "@/lib/editor/format";
import { lineKey, noteKeys } from "@/lib/editor/keys";
import { closeSlash, matchingBlocks, pickBlock, slashIds, slashOf } from "@/lib/editor/slash";
import { cn } from "@/lib/utils";

import type { LiveEditor } from "./live-editor";

type Tool = { format: Format; label: string; icon: LucideIcon; run: StateCommand; key: string };

/**
 * What the toolbar offers, in Dropbox Dash's order: the span's formats, then
 * the line's. Each has a key, so the keyboard reaches all six: Notion's and
 * Google Docs' Cmd+Option+2 for a heading, and Slack's and Google Docs'
 * Cmd+Shift+8 for a list and Slack's Cmd+Shift+9 for a quote.
 */
export const tools: Tool[][] = [
  [
    { format: "bold", label: "Bold", icon: BoldIcon, run: toggleInline("**"), key: noteKeys.bold.keys },
    { format: "italic", label: "Italic", icon: ItalicIcon, run: toggleInline("*"), key: noteKeys.italic.keys },
    { format: "link", label: "Link", icon: LinkIcon, run: insertLink, key: noteKeys.link.keys },
  ],
  [
    { format: "heading", label: "Heading", icon: Heading2Icon, run: toggleBlock("heading"), key: lineKey("heading", 2) },
    { format: "list", label: "List", icon: ListIcon, run: toggleBlock("list"), key: noteKeys.list.keys },
    { format: "quote", label: "Quote", icon: TextQuoteIcon, run: toggleBlock("quote"), key: noteKeys.quote.keys },
  ],
];

/** A key as CodeMirror writes it, `Mod-Shift-8`, in its parts for this computer. */
function keyParts(key: string, mac: boolean): { aria: string[]; shown: string[] } {
  const parts = key.split("-");
  const aria = parts.map((part) => ({ Mod: mac ? "Meta" : "Control", Alt: "Alt", Shift: "Shift" })[part] ?? part.toUpperCase());
  const shown = parts.map((part) => ({ Mod: mac ? "⌘" : "Ctrl", Alt: mac ? "⌥" : "Alt", Shift: mac ? "⇧" : "Shift" })[part] ?? part.toUpperCase());
  return { aria, shown };
}

const blockIcons: Record<BlockKind, LucideIcon> = {
  heading: Heading2Icon,
  list: ListIcon,
  checklist: ListTodoIcon,
  quote: TextQuoteIcon,
  code: SquareCodeIcon,
};

/** Room kept between the selection or the cursor and what floats beside it, and from the window's edge. */
const gap = 8;

function useEditor(editor: LiveEditor) {
  useSyncExternalStore(editor.subscribe, editor.version, editor.version);
  return editor.view;
}

/**
 * The foot of a header pinned to the top of the page, such as the essay's
 * claim, which the toolbar keeps below and the cursor is kept out from under;
 * 0 without one.
 */
export function pinnedFoot(document: Document): number {
  return document.querySelector("[data-pinned-header]")?.getBoundingClientRect().bottom ?? 0;
}

/** Where a box floats in its field: the field's corner is 0, 0. */
function place(element: HTMLElement, left: number, top: number) {
  const field = element.parentElement!.getBoundingClientRect();
  const x = Math.max(0, Math.min(left - field.left, field.width - element.offsetWidth));
  element.style.transform = `translate(${Math.round(x)}px, ${Math.round(top - field.top)}px)`;
  element.style.visibility = "visible";
}

/** Follows the field's own scrolling and the window's size while `element` is shown. */
function useFollow(view: EditorView, shown: boolean, update: () => void) {
  useLayoutEffect(() => {
    if (!shown) return;
    update();
    view.scrollDOM.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      view.scrollDOM.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  });
}

/**
 * The formatting toolbar, for a selection: over it on a computer, as in
 * Notion and Dropbox Dash; above the keyboard on a phone, as in Apple Notes
 * and Obsidian. Pressing a button leaves the cursor in the words.
 */
function FormatToolbar({ editor, phoneBar }: { editor: LiveEditor; phoneBar: "fixed" | "inline" }) {
  const view = useEditor(editor);
  const phone = useIsMobile();
  const keyboard = useKeyboardInset();
  const bar = useRef<HTMLDivElement>(null);
  const range = view.state.selection.main;
  const shown = !range.empty && view.hasFocus && !editor.selecting() && !slashOf(view.state);
  const on = shown ? activeFormats(view.state) : new Set<Format>();

  useFollow(view, shown && !phone, () => {
    const element = bar.current;
    const start = view.coordsAtPos(range.from, 1);
    const end = view.coordsAtPos(range.to, -1);
    if (!element || !start || !end) return;
    // Over the selection when the field has room above it; under it otherwise,
    // so it never covers what sits over the field, a pinned header included,
    // or leaves a dialog. With the whole selection under the header, it waits.
    const ceiling = Math.max(pinnedFoot(view.dom.ownerDocument) + gap, gap);
    if (end.bottom + gap < ceiling) {
      element.style.visibility = "hidden";
      return;
    }
    const fieldTop = element.parentElement!.getBoundingClientRect().top;
    const above = start.top - element.offsetHeight - gap >= Math.max(fieldTop, ceiling);
    const top = above ? start.top - element.offsetHeight - gap : end.bottom + gap;
    const left = start.top === end.top ? (start.left + end.right - element.offsetWidth) / 2 : start.left;
    place(element, left, top);
  });

  // Over the keyboard, the bar covers the words' last lines: the editor counts
  // it as covered, and brings the selection out from under it as it shows.
  const docked = shown && phone && phoneBar === "fixed";
  useLayoutEffect(() => {
    if (!docked) return;
    const frame = requestAnimationFrame(() => {
      if (view.hasFocus) view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head, { y: "nearest" }) });
    });
    return () => cancelAnimationFrame(frame);
  }, [docked, view, keyboard]);

  if (!shown) return null;
  const mac = isMac();
  return (
    <div
      ref={bar}
      role="toolbar"
      aria-label="Formatting"
      aria-orientation="horizontal"
      data-placement={phone ? phoneBar : "floating"}
      style={phone && phoneBar === "fixed" ? { bottom: keyboard } : undefined}
      className={cn(
        "z-50 flex items-center bg-popover text-popover-foreground",
        phone
          ? "justify-around border-t px-1 data-[placement=fixed]:fixed data-[placement=fixed]:inset-x-0 data-[placement=fixed]:pb-[env(safe-area-inset-bottom)]"
          : "invisible absolute start-0 top-0 h-9 gap-0.5 rounded-lg border p-0.5 shadow-md",
      )}
    >
      {tools.map((group, index) => (
        <div key={index} className="contents">
          {index > 0 && <Separator orientation="vertical" className="my-1.5" />}
          {group.map((tool) => {
            const keys = keyParts(tool.key, mac);
            const button = (
              <Button
                key={tool.format}
                type="button"
                variant="ghost"
                size={phone ? "icon-tap" : "icon-sm"}
                tabIndex={-1}
                aria-label={tool.label}
                aria-pressed={on.has(tool.format)}
                aria-keyshortcuts={keys.aria.join("+")}
                data-pressed={on.has(tool.format) || undefined}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  tool.run(view);
                  view.focus();
                }}
              >
                <tool.icon aria-hidden="true" />
              </Button>
            );
            if (phone) return button;
            return (
              <Tooltip key={tool.format}>
                <TooltipTrigger render={button} />
                <TooltipContent side="bottom">
                  {tool.label}
                  <KbdGroup>
                    {keys.shown.map((part) => (
                      <Kbd key={part}>{part}</Kbd>
                    ))}
                  </KbdGroup>
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/**
 * The blocks a slash at the start of a line offers: a list under the cursor
 * on a computer, each row with the Markdown it writes, as incident.io's; a
 * drawer on a phone, as Obsidian's heading picker.
 */
function SlashMenu({ editor, uid }: { editor: LiveEditor; uid: string }) {
  const view = useEditor(editor);
  const slash = slashOf(view.state);
  const phone = usePhoneWhileOpen(Boolean(slash));
  const list = useRef<HTMLDivElement>(null);
  const ids = slashIds(uid);

  useFollow(view, Boolean(slash) && !phone, () => {
    const element = list.current;
    const at = slash && view.coordsAtPos(slash.from, 1);
    if (!element || !at) return;
    const below = at.bottom + gap + element.offsetHeight <= window.innerHeight - gap;
    place(element, at.left, below ? at.bottom + gap / 2 : at.top - element.offsetHeight - gap / 2);
  });

  const mac = isMac();

  const pick = (kind: BlockKind) => {
    view.dispatch(pickBlock(view.state, kind));
    view.focus();
  };

  if (phone) {
    return (
      <Drawer
        open={Boolean(slash)}
        showSwipeHandle
        onOpenChange={(open) => {
          if (open || !slashOf(view.state)) return;
          view.dispatch({ effects: closeSlash.of(null) });
          view.focus();
        }}
      >
        <DrawerContent>
          <DrawerTitle className="sr-only">Blocks</DrawerTitle>
          <div className="flex flex-col divide-y px-2 pb-[max(--spacing(2),env(safe-area-inset-bottom))]">
            {matchingBlocks(slash?.query ?? "").map((block) => {
              const Icon = blockIcons[block.kind];
              return (
                <Button key={block.kind} type="button" variant="ghost" size="tap" className="w-full justify-start" onClick={() => pick(block.kind)}>
                  <Icon aria-hidden="true" data-icon="inline-start" />
                  <span className="flex-1 text-start">{block.label}</span>
                  <span aria-hidden="true" className="font-mono text-sm text-muted-foreground">
                    {block.mark}
                  </span>
                </Button>
              );
            })}
          </div>
        </DrawerContent>
      </Drawer>
    );
  }

  if (!slash) return null;
  return (
    <div
      ref={list}
      id={ids.list}
      role="listbox"
      aria-label="Blocks"
      className="invisible absolute start-0 top-0 z-50 flex w-56 flex-col rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
    >
      {matchingBlocks(slash.query).map((block, index) => {
        const Icon = blockIcons[block.kind];
        return (
          // The key sits beside the option, not in it, so the option is named by its words alone.
          <div
            key={block.kind}
            role="none"
            className="flex h-8 cursor-default items-center gap-2 rounded-md pe-2 text-sm hover:bg-accent has-[[aria-selected=true]]:bg-accent has-[[aria-selected=true]]:text-accent-foreground"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => pick(block.kind)}
          >
            <div
              id={ids.option(block.kind)}
              role="option"
              aria-selected={index === slash.selected}
              aria-keyshortcuts={keyParts(block.keys, mac).aria.join("+")}
              tabIndex={-1}
              className="flex h-8 min-w-0 flex-1 items-center gap-2 ps-2"
            >
              <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <span className="flex-1">{block.label}</span>
              <span aria-hidden="true" className="font-mono text-xs whitespace-nowrap text-muted-foreground">
                {block.mark}
              </span>
            </div>
            <span aria-hidden="true" className="contents">
              <Keys keys={block.keys} joined className="shrink-0" />
            </span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * The toolbar and the slash menu, floating in the field they belong to. Drawn
 * again when the editor says what they show has changed, not each time the
 * page around the field draws.
 */
export const EditorChrome = memo(function EditorChrome({
  editor,
  uid,
  phoneBar,
}: {
  editor: LiveEditor;
  uid: string;
  phoneBar: "fixed" | "inline";
}) {
  return (
    <>
      <FormatToolbar editor={editor} phoneBar={phoneBar} />
      <SlashMenu editor={editor} uid={uid} />
    </>
  );
});
