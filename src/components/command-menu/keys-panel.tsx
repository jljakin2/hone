"use client";

import { EditorView } from "@codemirror/view";
import { CircleHelpIcon } from "lucide-react";
import { Fragment, useEffect, useId, useRef, useState } from "react";

import { appKeys, unlinkedKeys } from "@/components/command-menu/app-keys";
import { Keys, useMac } from "@/components/command-menu/keys";
import { isEditable } from "@/components/inbox/editable";
import { Button } from "@/components/ui/button";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { notLinked } from "@/lib/notes/note-input";
import { lineKeys, markdownMarks, noteKeys, type NoteKey } from "@/lib/editor/keys";

// A phone or a tablet without a mouse: no keyboard to speak of, so no panel.
const touchOnlyQuery = "(hover: none) and (pointer: coarse)";

/** Whether this screen is touched and has no pointer that hovers, as a phone's. */
export function touchOnly() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(touchOnlyQuery).matches;
}

let opener: ((from?: Element | null) => void) | null = null;

/** Opens the keys panel, from the command menu, which says what had the cursor before it opened. */
export function openKeysPanel(from?: Element | null) {
  opener?.(from);
}

export type KeyRow = { label: string; keys: string[] };

const editorRow = (key: NoteKey, mac: boolean, also: string[] = []): KeyRow => ({
  label: key.label,
  keys: [(mac && key.mac) || key.keys, ...also],
});

/** Every key, in three groups, from the same definitions that bind them. `marks` are typed, not pressed. */
export function keyGroups(mac: boolean): { heading: string; rows: KeyRow[]; marks?: boolean }[] {
  return [
    { heading: "Anywhere in Hone", rows: Object.values(appKeys) },
    { heading: notLinked.label, rows: Object.values(unlinkedKeys) },
    {
      heading: "While writing",
      rows: [
        ...[noteKeys.bold, noteKeys.italic, noteKeys.link, noteKeys.strike, noteKeys.code].map((key) => editorRow(key, mac)),
        // The toolbar's Slack key for a bullet sits beside Notion's.
        ...lineKeys.map((line) => editorRow(line, mac, line.kind === "list" ? [noteKeys.list.keys] : [])),
        ...[noteKeys.quote, noteKeys.indent, noteKeys.outdent, noteKeys.slash, noteKeys.openLink, noteKeys.undo, noteKeys.redo].map((key) =>
          editorRow(key, mac),
        ),
      ],
    },
    { heading: "Markdown as you type", rows: markdownMarks.map(({ label, marks }) => ({ label, keys: [...marks] })), marks: true },
  ];
}

/** A row's keys as this computer writes them, with "or" between two ways to the same thing. */
export function RowKeys({ row, marks = false }: { row: KeyRow; marks?: boolean }) {
  return row.keys.map((keys, index) => (
    <Fragment key={keys}>
      {index > 0 && !marks && <span className="text-xs text-muted-foreground">or</span>}
      {marks ? (
        <KbdGroup>
          <Kbd>{keys}</Kbd>
        </KbdGroup>
      ) : (
        <Keys keys={keys} />
      )}
    </Fragment>
  ));
}

/** Whether a menu, or a dialog other than the capture or this panel, is open over the page. */
function overlayOpen() {
  return (
    document.querySelector(
      '[role="dialog"]:not([data-capture-dialog]):not([data-slot="toast"]):not([data-keys-panel]), [role="alertdialog"], [role="menu"]',
    ) !== null
  );
}

/**
 * The "?" at the foot of the sidebar, beside the workspace menu, and the panel it opens above it: every
 * key and what it does (decision 0032). ? pressed outside a field opens it too,
 * as does a command in the command menu; Escape closes it and puts the cursor
 * back where it was. Not shown on a phone.
 */
export function KeysPanel() {
  const [open, setOpen] = useState(false);
  const shown = useRef(false);
  // Where the cursor goes when it closes: the "?" it was opened from, what had
  // the cursor when a key or the menu opened it, or nowhere.
  const returnTo = useRef<HTMLElement | "trigger" | null>(null);
  const triggerId = useId();
  const mac = useMac();

  useEffect(() => {
    shown.current = open;
  }, [open]);

  useEffect(() => {
    const show = (from?: Element | null) => {
      if (touchOnly()) return;
      const active = from ?? document.activeElement;
      returnTo.current = active instanceof HTMLElement && active !== document.body ? active : null;
      setOpen(true);
    };
    opener = show;
    const press = (event: KeyboardEvent) => {
      if (event.key !== "?" || event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      // Mid-word in another language's input, or typed into a field, the ? is the writer's.
      if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return;
      if (isEditable(event.target) || isEditable(document.activeElement)) return;
      if (overlayOpen()) return;
      event.preventDefault();
      if (shown.current) setOpen(false);
      else show();
    };
    window.addEventListener("keydown", press);
    return () => {
      opener = null;
      window.removeEventListener("keydown", press);
    };
  }, []);

  return (
    <Popover
      open={open}
      triggerId={triggerId}
      onOpenChange={(next, details) => {
        if (next && details.reason === "trigger-press") returnTo.current = "trigger";
        setOpen(next);
      }}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              id={triggerId}
              render={
                <Button
                  variant="muted"
                  size="icon-sm"
                  aria-label="Keyboard shortcuts"
                  className="[@media(hover:none)_and_(pointer:coarse)]:hidden"
                />
              }
            />
          }
        >
          <CircleHelpIcon />
        </TooltipTrigger>
        <TooltipContent side="top">
          Keyboard shortcuts
          <Keys keys={appKeys.shortcuts.keys[0]} />
        </TooltipContent>
      </Tooltip>
      <PopoverContent
        data-keys-panel=""
        side="top"
        align="start"
        finalFocus={() => {
          const to = returnTo.current;
          if (to === "trigger") return true;
          // A click elsewhere that took the cursor leaves it there.
          const now = document.activeElement;
          if (now && now !== document.body && !now.closest("[data-keys-panel]")) return false;
          if (!to?.isConnected) return false;
          // An editor is focused through CodeMirror, which puts its own cursor
          // back: a click outside has moved the page's selection away from it.
          const editor = EditorView.findFromDOM(to);
          if (!editor) return to;
          editor.focus();
          return false;
        }}
        className="max-h-[min(36rem,var(--available-height))] w-80 gap-1 overflow-y-auto overscroll-contain"
      >
        <PopoverTitle>Keyboard shortcuts</PopoverTitle>
        {keyGroups(mac).map(({ heading, rows, marks }) => (
          <section key={heading} aria-label={heading} className="flex flex-col">
            <h3 className="pt-2 pb-1 text-xs font-medium text-muted-foreground">{heading}</h3>
            <dl className="flex flex-col">
              {rows.map((row) => (
                <div key={row.label + row.keys.join()} className="flex min-h-7 items-center justify-between gap-4">
                  <dt className="min-w-0 text-pretty">{row.label}</dt>
                  <dd className="flex shrink-0 items-center gap-step-2">
                    <RowKeys row={row} marks={marks} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </PopoverContent>
    </Popover>
  );
}
