"use client";

import { ArrowUpRightIcon, EllipsisIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { MarkdownField, type MarkdownFieldHandle } from "@/components/editor/markdown-field";
import { KeptAside } from "@/components/saving/kept-aside";
import { vaultImages } from "@/components/editor/vault-images";
import type { OpenedEmbeds } from "@/lib/vault/embeds";
import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { capital, isKind, kindLabels, kinds, sourceTypeLabels, thingOf, type SourceType } from "@/lib/notes/kinds";
import { sourcePageMax, titleMax } from "@/lib/notes/note-input";
import { goneRefusal, type NoteFields } from "@/lib/notes/note-save";
import { pagePrefix } from "@/lib/notes/source";
import { saveBeforeLeaving } from "@/lib/save-before-leaving";

import { useDeleteNote } from "./note-shell";
import { noteStore, openNote } from "./note-store";
import { SourceField } from "./source-field";

const kindItems = kinds.map((kind) => ({ value: kind, label: kindLabels[kind] }));

/** Typing is sent this long after the last key, as in the inbox. */
const saveAfter = 300;

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** Said here only when the server refused the words for good, and why. Whether they are saved is said in one place for the whole app. */
function saveStatus(id: string): string | null {
  return noteStore.refusalOf(id) ?? null;
}

/**
 * A filed note: its title, one quiet line of kind, source, page and date, then the
 * writer's words as plain text at reading width. There is no save step
 * (decision 0016). Every change is kept in this browser at once and sent
 * behind it; leaving, reloading or losing the connection loses nothing.
 * If the note changed somewhere else while words waited on this device, that
 * copy is shown and this device's words wait beside it: neither is
 * overwritten. Deleting is in the "…" menu, with an undo.
 */
export function NoteEditor({
  note,
  opened = null,
  sources = [],
  children,
}: {
  note: NoteFields & {
    id: string;
    createdAt: string;
    sourcePath: string | null;
    sourceId?: string | null;
    sourceType?: SourceType | null;
  };
  /** The images the note embeds, signed as the page opened it. */
  opened?: OpenedEmbeds | null;
  /** The sources the writer has given notes, offered when giving this one its source. */
  sources?: string[];
  /** Shown between the quiet line and the words, such as what came from a source. */
  children?: React.ReactNode;
}) {
  const { id } = note;
  const [images] = useState(() => vaultImages(note.sourcePath, opened));
  const [fields, setFields] = useState<NoteFields>({
    title: note.title,
    kind: note.kind,
    source: note.source,
    sourcePage: note.sourcePage ?? "",
    body: note.body,
    setHere: [],
  });
  // Words set aside on this device because the note changed somewhere else meanwhile.
  const [aside, setAside] = useState<NoteFields[]>([]);
  // An empty title is asked for once the writer has moved on from it.
  const [leftTitle, setLeftTitle] = useState(false);
  const latest = useRef(fields);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const bodyField = useRef<MarkdownFieldHandle>(null);
  const remove = useDeleteNote();
  const router = useRouter();
  const status = useSyncExternalStore(
    noteStore.onRetrying,
    () => saveStatus(id),
    () => null,
  );
  const titleHintId = useId();

  function send() {
    clearTimeout(timer.current);
    timer.current = undefined;
    void noteStore.save(id, latest.current);
  }

  function change(next: Partial<NoteFields>, now = false) {
    const setHere = (["kind", "source"] as const).filter((field) => field in next || latest.current.setHere?.includes(field));
    const value = { ...latest.current, ...next, setHere };
    latest.current = value;
    setFields(value);
    noteStore.keep(id, value);
    clearTimeout(timer.current);
    if (now) send();
    else timer.current = setTimeout(send, saveAfter);
  }

  useEffect(() => {
    const close = openNote(id);
    // Words this browser kept that may not have reached the server: shown, and
    // sent unless the server refused them for good. Those wait for an edit.
    // If the note changed somewhere else meanwhile, they are set aside instead.
    const opened = noteStore.open(id, latest.current);
    const show = (words: NoteFields) => {
      // Words kept before notes had a page leave the page as the server has it.
      const value = { sourcePage: note.sourcePage ?? "", ...words };
      latest.current = value;
      setFields(value);
      return value;
    };
    if (opened.kept) {
      const value = show(opened.kept);
      if (!noteStore.refusalOf(id)) void noteStore.save(id, value);
    }
    setAside(opened.aside);
    const stopAside = noteStore.onAside(id, (current) => {
      clearTimeout(timer.current);
      timer.current = undefined;
      if (current) show(current);
      setAside(noteStore.asideOf(id));
    });

    // A change still waiting goes now if the page is left, hidden or closed.
    // Words for a note that has gone stay on its page to be copied out, and
    // are let go when the writer leaves it.
    const flush = () => {
      if (timer.current) send();
    };
    const leave = () => {
      flush();
      if (noteStore.refusalOf(id) === goneRefusal) noteStore.stop(id);
      // Pages kept for Back show what the server had when they were drawn; once these saves land, redraw them.
      void noteStore.whenSaved(id).then(() => router.refresh());
    };
    const onHidden = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", onHidden);
    // Back or forward by key waits for the words to reach the server, and stays if they do not.
    const stopSaving = saveBeforeLeaving(async () => {
      flush();
      return !(await noteStore.whenSaved(id))?.error;
    });
    return () => {
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", onHidden);
      stopSaving();
      stopAside();
      leave();
      close();
    };
    // `send` reads only refs and the id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const thing = thingOf(fields.kind);
  const needsTitle = leftTitle && !fields.title.trim();
  // The writer types the page; a plain number or range reads as one.
  const pageWord = pagePrefix(fields.sourcePage ?? "");

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-2">
        {/* A title wraps like a heading; it is still one line, so Enter goes on to the words. */}
        <Textarea
          aria-label="Title"
          rows={1}
          value={fields.title}
          onChange={(event) => {
            const title = event.target.value.replace(/\r?\n/g, " ");
            if (title.trim()) setLeftTitle(false);
            change({ title });
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            bodyField.current?.focus();
          }}
          onBlur={() => setLeftTitle(!latest.current.title.trim())}
          placeholder="Untitled"
          maxLength={titleMax}
          aria-invalid={needsTitle || undefined}
          aria-describedby={needsTitle ? titleHintId : undefined}
          variant="heading"
        />
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="icon-sm" aria-label={`${capital(thing)} actions`} className="mt-1 shrink-0" />}
          >
            <EllipsisIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onClick={() => {
                if (timer.current) send();
                remove(thing);
              }}
            >
              <Trash2Icon />
              Delete {thing}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {needsTitle && (
        <p id={titleHintId} className="-mt-2 text-sm text-destructive">
          Needs a title
        </p>
      )}

      <div role="group" aria-label={`About this ${thing}`} className="-ms-1.5 flex flex-wrap items-center gap-x-0.5 gap-y-1 text-sm text-muted-foreground">
        {fields.kind === "source" ? (
          // Its folder in the vault says what it is; there is nothing to pick.
          <span className="px-1.5">{note.sourceType ? sourceTypeLabels[note.sourceType].one : kindLabels.source}</span>
        ) : (
          <Select
            items={kindItems}
            value={fields.kind}
            onValueChange={(value) => {
              if (isKind(value)) change({ kind: value }, true);
            }}
          >
            <SelectTrigger aria-label="Kind" size="sm" variant="quiet">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {kindItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <span aria-hidden="true">·</span>
        <SourceField value={fields.source} sources={sources} onChange={(source) => change({ source })} />
        {/* The server matches the source to one of the writer's own; a source just retyped is matched on the next visit. */}
        {note.sourceId && fields.source === note.source && (
          <Link
            href={`/notes/${note.sourceId}`}
            aria-label={`Open ${note.source}`}
            className={buttonVariants({ variant: "ghost", size: "icon-xs" })}
          >
            <ArrowUpRightIcon aria-hidden="true" />
          </Link>
        )}
        {pageWord && (
          <span aria-hidden="true" className="ps-1">
            {pageWord}
          </span>
        )}
        <Input
          aria-label="Page"
          value={fields.sourcePage ?? ""}
          onChange={(event) => change({ sourcePage: event.target.value })}
          placeholder="Page"
          maxLength={sourcePageMax}
          variant="inline"
        />
        <span aria-hidden="true">·</span>
        <time dateTime={note.createdAt} className="px-1.5">
          {dateFormat.format(new Date(note.createdAt))}
        </time>
        {status && (
          <p role="status" className="ms-1.5 text-destructive text-pretty">
            {status}
          </p>
        )}
      </div>

      {aside.map((words, i) => (
        <KeptAside
          key={i}
          what={`This ${thing}`}
          onUse={() => {
            noteStore.dropAside(id, words);
            setAside(noteStore.asideOf(id));
            change({ title: words.title, body: words.body }, true);
          }}
          onDrop={() => {
            noteStore.dropAside(id, words);
            setAside(noteStore.asideOf(id));
          }}
        >
          {`${words.title}\n\n${words.body}`}
        </KeptAside>
      ))}

      {children}

      <MarkdownField
        ref={bodyField}
        label="Body"
        value={fields.body}
        onChange={(body) => change({ body })}
        placeholder="Write in Markdown"
        variant="bare"
        className="mt-3 min-h-40"
        images={images}
      />
    </div>
  );
}
