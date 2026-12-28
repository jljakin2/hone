"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { KindIcon } from "@/components/shell/icons";
import { MarkdownField, type MarkdownFieldHandle } from "@/components/editor/markdown-field";
import { KeptAside } from "@/components/saving/kept-aside";
import { vaultImages } from "@/components/editor/vault-images";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { kindLabels, sourceTypeLabels, thingOf, type SourceType } from "@/lib/notes/kinds";
import type { NoteLinks } from "@/lib/editor/live-preview";
import { findLinkedNotes } from "@/lib/notes/actions";
import { titleMax } from "@/lib/notes/note-input";
import { goneRefusal, type NoteFields } from "@/lib/notes/note-save";
import type { CountedTag, SourceNote, SourceSummary, Tag } from "@/lib/notes/queries";
import { linkKeysIn } from "@/lib/notes/wikilinks";
import { saveBeforeLeaving } from "@/lib/save-before-leaving";
import type { OpenedEmbeds } from "@/lib/vault/embeds";
import { joinScaffold, scaffoldDate, shapeOf, sourceAsWritten, splitScaffold, withSource, withTag, withTitle, type Scaffold } from "@/lib/vault/scaffold";

import { KindMenu } from "./kind-menu";
import { useDetailsToggle, useNoteHandle } from "./note-page";
import { noteStore, openNote } from "./note-store";
import { SourcePicker } from "./source-picker";
import { TagPicker } from "./tag-picker";

/** Typing is sent this long after the last key, as in the inbox. */
const saveAfter = 300;

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
// On a phone, where the line it stands in is short of room.
const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Said here only when the server refused the words for good, and why. Whether they are saved is said in one place for the whole app. */
function saveStatus(id: string): string | null {
  return noteStore.refusalOf(id) ?? null;
}

/**
 * A filed note, set as a page: its title, one quiet line saying what kind of
 * thing it is, where it came from and when, its tags as small chips, then the
 * writer's words at reading width. Nothing else is on the page until it is
 * asked for.
 *
 * A file from a vault opens with lines that say those same things (the day,
 * "Tags:", a heading repeating the title) and may close with a "Source"
 * section. They are kept out of sight and never out of the text: the words
 * are edited between them, a tag or source changed here is rewritten in
 * them as the vault writes one, and every save sends the whole text.
 *
 * There is no save step (decision 0016). Every change is kept in this browser
 * at once and sent behind it; leaving, reloading or losing the connection
 * loses nothing. If the note changed somewhere else while words waited on
 * this device, that copy is shown and this device's words wait beside it:
 * neither is overwritten. Whether the words are saved is said in the page's
 * bar; only a save refused for good is said here, with why.
 */
export function NoteEditor({
  note,
  opened = null,
  sources = [],
  tags = [],
  primitives = null,
  links: linksAtOpen,
  preview,
}: {
  note: NoteFields & {
    id: string;
    createdAt: string;
    sourcePath: string | null;
    /** The writer's own source this came from, when its source names one. */
    sourceNote?: SourceNote | null;
    sourceType?: SourceType | null;
    tags?: Tag[];
  };
  /** The images the note embeds, signed as the page opened it. */
  opened?: OpenedEmbeds | null;
  /** The writer's sources, offered when giving this one its source. */
  sources?: SourceSummary[];
  /** Every tag the writer has, with how many things carry each. */
  tags?: CountedTag[];
  /** On a source: how many primitives came from it. */
  primitives?: number | null;
  /** Which notes the words' wikilinks name, as the page opened. */
  links?: NoteLinks;
  /** The words as they read, drawn by the server for the moment before the editor loads. */
  preview?: React.ReactNode;
}) {
  const { id } = note;
  const [images] = useState(() => vaultImages(note.sourcePath, opened));
  const fromVault = note.sourcePath !== null;
  // Which lines are the vault's own: as kept with the note, or read now from a text nothing has been typed into here.
  const [shape] = useState(() => (fromVault ? (note.scaffold ?? shapeOf(note.body, note)) : undefined));
  const [fields, setFields] = useState<NoteFields>({
    title: note.title,
    kind: note.kind,
    source: note.source,
    sourcePage: note.sourcePage ?? "",
    body: note.body,
    setHere: [],
    ...(shape === undefined ? {} : { scaffold: shape }),
  });
  const status = useSyncExternalStore(noteStore.onRetrying, () => saveStatus(id), () => null);
  // Words set aside on this device because the note changed somewhere else meanwhile.
  const [aside, setAside] = useState<NoteFields[]>([]);
  // The text cut into the vault's own lines and the writer's words. The words are what the page edits.
  const [cut, setCut] = useState<Scaffold>(() => splitScaffold(note.body, { title: note.title, source: note.source, fromVault, shape }));
  const [linked, setLinked] = useState<SourceNote | null>(note.sourceNote ?? null);
  // Which note each link in the words names. A link typed here is asked about once the typing pauses.
  const [links, setLinks] = useState<NoteLinks>(linksAtOpen ?? {});
  const asked = useRef(new Set(Object.keys(linksAtOpen ?? {})));
  useEffect(() => {
    if (linksAtOpen === undefined) return;
    const fresh = linkKeysIn(cut.visible).filter((key) => !asked.current.has(key));
    if (!fresh.length) return;
    const timer = setTimeout(() => {
      for (const key of fresh) asked.current.add(key);
      void findLinkedNotes(fresh).then(
        (found) => setLinks((current) => ({ ...current, ...found })),
        // Asked again with the next link typed.
        () => fresh.forEach((key) => asked.current.delete(key)),
      );
    }, 600);
    return () => clearTimeout(timer);
  }, [cut.visible, linksAtOpen]);
  // An empty title is asked for once the writer has moved on from it.
  const [leftTitle, setLeftTitle] = useState(false);
  const latest = useRef(fields);
  const latestCut = useRef(cut);
  // The title the heading in the text repeats, which an emptied title leaves behind.
  const headTitle = useRef(note.title);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const bodyField = useRef<MarkdownFieldHandle>(null);
  const router = useRouter();
  const details = useDetailsToggle();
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

  /** The text with its hidden lines changed: kept, shown and sent with whatever else changed. */
  function recut(next: Scaffold, also: Partial<NoteFields> = {}, now = false) {
    const changed = next.head !== latestCut.current.head || next.visible !== latestCut.current.visible || next.tail !== latestCut.current.tail;
    latestCut.current = next;
    setCut(next);
    if (changed || Object.keys(also).length) change({ ...also, ...(changed ? { body: joinScaffold(next) } : {}) }, now);
  }

  function retitle(title: string) {
    const next = withTitle(latestCut.current, title);
    if (next !== latestCut.current) headTitle.current = title;
    recut(next, { title });
  }

  const flush = useCallback(() => {
    if (timer.current) send();
    // `send` reads only refs and the id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const text = useCallback(() => latestCut.current.visible, []);
  useNoteHandle({ flush, text, thing: thingOf(fields.kind) });

  useEffect(() => {
    const close = openNote(id);
    // Words this browser kept that may not have reached the server: shown, and
    // sent unless the server refused them for good. Those wait for an edit.
    // If the note changed somewhere else meanwhile, they are set aside instead.
    // Words that landed after this page was read are only shown.
    const opened = noteStore.open(id, latest.current);
    const show = (words: NoteFields) => {
      // Words kept before notes had a page leave the page as the server has it.
      const value = { sourcePage: note.sourcePage ?? "", ...(shape === undefined ? {} : { scaffold: shape }), ...words };
      latest.current = value;
      setFields(value);
      const kept = splitScaffold(value.body, { title: value.title, source: value.source, fromVault, shape: value.scaffold });
      latestCut.current = kept;
      setCut(kept);
      headTitle.current = value.title;
      return value;
    };
    if (opened.kept) {
      const value = show(opened.kept);
      if (!opened.landed && !noteStore.refusalOf(id)) void noteStore.save(id, value);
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
  // The day the vault's file says it was written, where it says.
  const written = scaffoldDate(cut.head) ?? note.createdAt;
  const isSource = fields.kind === "source";

  return (
    <article className="flex flex-col">
      {/* A title wraps like a heading; it is still one line, so Enter goes on to the words. */}
      <Textarea
        aria-label="Title"
        rows={1}
        value={fields.title}
        onChange={(event) => {
          const title = event.target.value.replace(/\r?\n/g, " ");
          if (title.trim()) setLeftTitle(false);
          retitle(title);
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
        variant="title"
      />
      {needsTitle && (
        <p id={titleHintId} className="mt-1 text-sm text-destructive">
          Needs a title
        </p>
      )}

      <div
        role="group"
        aria-label={`About this ${thing}`}
        // On a phone the line wraps before any part of it is cut to a stub.
        className="group/reveal mt-3 flex min-h-7 items-center gap-x-step-3 text-sm text-muted-foreground max-md:flex-wrap md:mt-4"
      >
        {isSource ? (
          // Its folder in the vault says what it is; there is nothing to pick.
          <span className="inline-flex shrink-0 items-center gap-step-2">
            <KindIcon name={note.sourceType ?? "source"} className="size-3.5" />
            {note.sourceType ? sourceTypeLabels[note.sourceType].one : kindLabels.source}
          </span>
        ) : (
          <span className="flex shrink-0">
            <KindMenu kind={fields.kind} onChange={(kind) => change({ kind }, true)} />
          </span>
        )}
        {isSource && primitives !== null && (
          <>
            <Dot />
            <Button variant="muted" size="inline" onClick={() => details.toggle()} aria-expanded={details.open} className="-mx-1.5">
              {primitives === 0 ? "No primitives yet" : `${primitives.toLocaleString("en-GB")} ${primitives === 1 ? "primitive" : "primitives"}`}
            </Button>
          </>
        )}
        <Dot />
        <time dateTime={written} className="shrink-0">
          <span className="max-md:hidden">{dateFormat.format(new Date(written))}</span>
          <span className="md:hidden">{shortDate.format(new Date(written))}</span>
        </time>
        {!isSource && (fields.kind !== "atomic_essay" || fields.source) && (
          // On a phone the source has the line under the date to itself: its name is whole, or cut at the screen's width.
          <span className="flex min-w-0 items-center max-md:basis-full md:contents">
            <span className="contents max-md:hidden">
              <Dot />
            </span>
            <SourcePicker
              source={fields.source}
              linked={linked}
              page={fields.sourcePage ?? ""}
              sources={sources}
              onSource={(source, to) => {
                setLinked(to);
                // A source taken off takes its page with it.
                recut(withSource(latestCut.current, sourceAsWritten(source, to !== null)), { source, ...(source ? {} : { sourcePage: "" }) }, true);
              }}
              onPage={(sourcePage) => change({ sourcePage })}
            />
          </span>
        )}
      </div>

      {status && (
        <p role="status" className="mt-2 text-sm text-pretty text-destructive">
          {status}
        </p>
      )}

      {aside.map((words, i) => (
        <KeptAside
          key={i}
          what={`This ${thing}`}
          onUse={() => {
            noteStore.dropAside(id, words);
            setAside(noteStore.asideOf(id));
            // The words chosen, cut as the page shows them, kept and sent at once.
            headTitle.current = words.title;
            recut(
              splitScaffold(words.body, { title: words.title, source: latest.current.source, fromVault, shape: latest.current.scaffold }),
              { title: words.title, body: words.body },
              true,
            );
          }}
          onDrop={() => {
            noteStore.dropAside(id, words);
            setAside(noteStore.asideOf(id));
          }}
        >
          {`${words.title}\n\n${words.body}`}
        </KeptAside>
      ))}

      <div className="mt-step-3">
        <TagPicker
          noteId={id}
          noteTags={note.tags ?? []}
          allTags={tags}
          onChange={(name, on) => recut(withTag(latestCut.current, name, on))}
        />
      </div>

      <MarkdownField
        ref={bodyField}
        label="Body"
        value={cut.visible}
        onChange={(visible) => recut({ ...latestCut.current, visible })}
        placeholder={isSource ? "What this source is, and what you made of it" : "Write, or type / for a heading, a list or a task"}
        variant="bare"
        className="mt-step-6 min-h-40"
        images={images}
        links={linksAtOpen === undefined ? null : links}
        onOpenLink={(noteId, newTab) => {
          flush();
          if (newTab) window.open(`/notes/${noteId}`, "_blank", "noopener");
          else router.push(`/notes/${noteId}`);
        }}
        preview={preview}
      />
    </article>
  );
}

function Dot() {
  return (
    <span aria-hidden="true" className="shrink-0 text-muted-foreground/60">
      ·
    </span>
  );
}
