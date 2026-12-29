"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { PlusIcon, ShapesIcon } from "lucide-react";

import { warmEditor } from "@/components/editor/load";
import { showStatus } from "@/components/shell/bar-status";
import { BarAction, type ListChoice, ListControls, type ListQuery } from "@/components/shell/list-controls";
import { useNow } from "@/components/shell/use-now";
import { useDeleteUndo } from "@/components/library/delete-undo";
import { Count } from "@/components/shell/count";
import { Page } from "@/components/shell/page";
import type { RowAction, RowItem } from "@/components/shell/row";
import { kindLabels, kinds } from "@/lib/notes/kinds";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import {
  dropImage,
  fileCapture,
  holdCapture,
  recordImage,
  removeCapture,
  removeImage as deleteImage,
  type LinkPreview,
  type Upload,
} from "@/lib/notes/capture-actions";
import { LoadFailedLine } from "@/components/saving/load-failed";
import { aboutToMove, sendTo, sidebarPlace } from "@/lib/motion";
import type { PileCard } from "@/lib/notes/pile";

import { CaptureCard } from "./capture-card";
import {
  currentScope,
  hasAside,
  isRetrying,
  keptCaptures,
  refusalOf,
  save,
  seen,
  stop,
  whenSaved,
  writerOf,
} from "./capture-store";
import { imageFiles, isEditable, onOpenCapture, typeIntoCapture } from "./editable";
import { heldImages, holdImage, releaseImage, warmImages, type HeldImage } from "./image-store";
import { showInboxCount, useServedInboxCount } from "./inbox-count";
import { captureTitle, inboxColumns, InboxList } from "./inbox-list";
import { PileContext, type Card, type CardImage, type PileActions } from "./pile-context";
import { doneSending, prepareImage, startSending, uploadImage } from "./upload";

/** How long an undo stays offered. */
const undoFor = 6000;

const imageStayed = "That image wasn't removed. Try again.";

/** Deletes the file of an image taken out for good. One that stays behind holds nothing up. */
const dropFile = (image: Upload | undefined) => (image ? dropImage(image.path).catch(() => undefined) : undefined);

/**
 * `restored` changes when words kept in the browser replace what the server
 * sent. `partial` marks a card made here from what the browser kept, before
 * the server's pile came: it is filled in from the server's copy when that
 * comes, keeping the words typed here if `ownWords`.
 */
type Entry = { removed: boolean; card: Card; restored?: number; partial?: boolean; ownWords?: boolean };

/** A card with no id yet: ids are made in the browser, when first needed. */
const empty: Card = { id: "", title: "", body: "", createdAt: "", images: [], previews: [] };

const newestFirst = (a: Entry, b: Entry) => b.card.createdAt.localeCompare(a.card.createdAt);

function deferred<T>(value?: T) {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  if (value !== undefined) resolve(value);
  return { promise, resolve };
}

const PileData = createContext<((cards: PileCard[], workspaceId: string) => void) | null>(null);

/**
 * The server's pile, handed to the inbox when it arrives. The empty space
 * above does not wait for it.
 */
export function PileFromServer({ initial, workspaceId }: { initial: PileCard[]; workspaceId: string }) {
  const receive = useContext(PileData);
  useLayoutEffect(() => receive?.(initial, workspaceId), [initial, receive, workspaceId]);
  return null;
}

type InboxState = ReturnType<typeof useInboxState>;

const InboxContext = createContext<InboxState | null>(null);

/**
 * The inbox: a table of what was caught, newest first, and a capture that Add
 * or N opens, to take words, links and images in one box (decision 0019).
 * Nothing here asks to be saved, named or sorted until the writer files a
 * capture, and nothing the writer does waits on the server. The pile streams
 * in as `children` on the inbox, or comes as `initial` for one capture on its
 * own note's page. Inside `InboxCapture`, the app's, it shows that; on its
 * own, it keeps its own.
 */
export function Pile({
  initial = [],
  workspaceId,
  alone = false,
  children,
}: {
  initial?: PileCard[];
  workspaceId?: string;
  /** One capture on its own note's page, with no table or capture to open. */
  alone?: boolean;
  children?: React.ReactNode;
}) {
  const inbox = useContext(InboxContext);
  if (alone) return <AlonePile initial={initial} workspaceId={workspaceId} />;
  if (inbox) return <InboxView>{children}</InboxView>;
  return (
    <InboxCapture workspaceId={workspaceId}>
      <InboxView>{children}</InboxView>
    </InboxCapture>
  );
}

/**
 * The inbox's captures and its capture, on every page of the app, so N opens
 * the capture where the writer is and what they catch lands in the inbox.
 * Away from the inbox, the sidebar shows the server's count plus what was
 * caught here since.
 */
export function InboxCapture({ workspaceId, children }: { workspaceId?: string; children: React.ReactNode }) {
  const inboxCount = useServedInboxCount();
  const inbox = useInboxState({ workspaceId, inboxCount });
  useEffect(warmImages, []);
  // The capture opens straight into the Markdown editor once it has loaded.
  useEffect(warmEditor, []);
  const { actions, open, openComposer, closeComposer, composer, composerKey, endWith, active, removedImages, error } =
    inbox;
  return (
    <InboxContext.Provider value={inbox}>
      <PileContext.Provider value={actions}>
        <PileData.Provider value={inbox.receive}>
          {children}
          <Dialog open={open} onOpenChange={(next) => (next ? openComposer() : closeComposer())}>
            <DialogContent
              data-capture-dialog
              initialFocus={() => document.getElementById("capture")}
              variant="quick"
              onKeyDown={(event) => {
                if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey) || event.nativeEvent.isComposing) return;
                event.preventDefault();
                closeComposer();
              }}
            >
              <DialogTitle className="sr-only">New capture</DialogTitle>
              <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                <CaptureCard
                  key={composerKey}
                  card={composer}
                  composer
                  onEnd={endWith}
                  active={active === "composer"}
                  removedImages={removedImages.filter((item) => item.cardId === composer.id).map((item) => item.image)}
                />
              </div>
              {/* What went wrong in the capture is said where the writer is looking. */}
              {error && (
                <p role="alert" className="text-sm text-destructive text-pretty">
                  {error}
                </p>
              )}
              <LoadFailedLine />
              <CloseHint />
            </DialogContent>
          </Dialog>
        </PileData.Provider>
      </PileContext.Provider>
    </InboxContext.Provider>
  );
}

const inboxSort: ListChoice = {
  key: "sort",
  label: "Sort",
  choices: [
    { value: "added", label: "Date added" },
    { value: "title", label: "Title" },
  ],
};

/** The inbox's own page: its bar, with search and the one action, and the list. */
function InboxView({ children }: { children?: React.ReactNode }) {
  const inbox = useContext(InboxContext)!;
  const { view, openComposer, open, error, status, arrived, shown, openItem, opening, discard, actions } = inbox;
  // What the list is narrowed to. Kept here, not in the address: the captures are in the browser.
  const [query, setQuery] = useState<ListQuery>({});
  const now = useNow();
  useLayoutEffect(view, [view]);

  // Arriving by `?new` opens the capture.
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("new")) return;
    window.history.replaceState(null, "", window.location.pathname);
    openComposer();
  }, [openComposer]);

  // What went wrong outside the capture is said in the bar, which never moves the list.
  const said = error && !open ? error : null;
  useEffect(() => {
    if (!said) return;
    showStatus({ message: said, tone: "error" });
    return () => showStatus(null);
  }, [said]);

  // What was just done, such as a capture filed, with the way to it.
  useEffect(() => {
    if (!status) return;
    showStatus({ message: status });
    const timer = setTimeout(() => showStatus(null), 5000);
    return () => {
      clearTimeout(timer);
      showStatus(null);
    };
  }, [status]);

  // A capture is deleted from its row as a note is from any list, with the same undo.
  const backs = useRef(new Map<string, () => void>());
  const remove = useDeleteUndo({
    hide: (ids) => {
      for (const id of ids) backs.current.set(id, discard(id));
    },
    show: (ids) => {
      for (const id of ids) {
        backs.current.get(id)?.();
        backs.current.delete(id);
      }
    },
  });
  // Filed from its row with the kind picked, under the title it has or its own first line.
  const rowActions = (item: RowItem): RowAction[] => [
    {
      id: "file",
      label: "File as",
      icon: <ShapesIcon aria-hidden="true" />,
      takes: true,
      choices: kinds.map((kind) => ({ value: kind as string, label: kindLabels[kind] })),
      onChoose: (value) => {
        const kind = kinds.find((one) => one === value);
        if (kind) actions.file(item.id, kind, "", () => whenSaved(item.id));
      },
    },
  ];

  const words = query.q?.toLowerCase().split(/\s+/) ?? [];
  const found = words.length
    ? shown.filter((card) => words.every((word) => `${card.title}\n${card.body}`.toLowerCase().includes(word)))
    : shown;

  return (
    <Page
      type="list"
      title="Inbox" icon="inbox"
      count={arrived ? <Count all={shown.length} /> : undefined}
      list={
        <ListControls
          path="/inbox"
          query={query}
          search="Search the inbox"
          sort={inboxSort}
          columns={{ list: "inbox", columns: inboxColumns }}
          found={{ shown: found.length, all: shown.length }}
          onChange={setQuery}
        >
          <BarAction docked label="New capture" icon={<PlusIcon aria-hidden="true" />} keys="N" type="button" onClick={openComposer} />
        </ListControls>
      }
    >
      <InboxList
        cards={found}
        arrived={arrived}
        searched={query.q}
        onOpen={openItem}
        onAdd={openComposer}
        onRemove={remove}
        actions={rowActions}
        opening={opening}
        query={query}
        now={now}
        onSort={(change) => setQuery((asked) => ({ ...asked, ...change }))}
      >
        {children}
      </InboxList>
    </Page>
  );
}

/** One capture on its own note's page. */
function AlonePile({ initial, workspaceId }: { initial: PileCard[]; workspaceId?: string }) {
  const { actions, entries, active, status, error, removedImages, undo } = useInboxState({
    initial,
    workspaceId,
    alone: true,
  });
  return (
    <PileContext.Provider value={actions}>
      <div className="flex flex-col gap-6 max-md:pb-32">
        <div className="flex flex-col gap-2">
          {/* One line, its room always kept, so a message never moves the card. */}
          <div className="flex h-5 min-w-0 gap-3 text-sm">
            <p role="status" className="truncate text-muted-foreground text-pretty">
              {status}
            </p>
            {error && (
              <p role="alert" className="truncate text-destructive text-pretty">
                {error}
              </p>
            )}
          </div>

          <ul aria-label="Captures" className="grid grid-cols-1">
            {entries.map(({ removed, card, restored }) => (
              <li key={`${card.id}:${restored ?? 0}`} data-card={card.id}>
                <div className="pb-3 lg:pb-4">
                  {removed ? (
                    <p className="flex items-center gap-2 rounded-xl border border-dashed px-3 py-2 text-sm text-muted-foreground">
                      Removed.
                      <Button type="button" variant="link" size="xs" onClick={() => undo(card)}>
                        Undo
                      </Button>
                    </p>
                  ) : (
                    <CaptureCard
                      card={card}
                      active={active === card.id}
                      removedImages={removedImages.filter((item) => item.cardId === card.id).map((item) => item.image)}
                    />
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </PileContext.Provider>
  );
}

/**
 * The captures and the capture being written, and everything done to them.
 * The inbox's (`alone` false) lives for the whole app and shows its table only
 * while the inbox page is in `view`.
 */
function useInboxState({
  initial = [],
  workspaceId,
  alone = false,
  inboxCount,
}: {
  initial?: PileCard[];
  workspaceId?: string;
  alone?: boolean;
  inboxCount?: number;
}) {
  const router = useRouter();
  const [entries, setEntries] = useState<Entry[]>(() => initial.map((card) => ({ removed: false, card })));
  // A capture on its own page: the store is told the copy the server sent, so a save can tell
  // if it changed somewhere else, and words kept here on an earlier visit are put back.
  useLayoutEffect(() => {
    if (!alone) return;
    const putBack = (id: string, body: string) =>
      setEntries((current) =>
        current.map((entry) => (entry.card.id === id ? { ...entry, card: { ...entry.card, body }, restored: Date.now() } : entry)),
      );
    for (const card of initial) {
      const kept = seen(card.id, card.body, card.createdAt);
      if (kept !== undefined && kept !== card.body) putBack(card.id, kept);
    }
  }, [alone, initial]);
  const [composer, setComposer] = useState<Card>(empty);
  const [composerKey, setComposerKey] = useState(0);
  const [open, setOpen] = useState(false);
  const openRef = useRef(open);
  // Whether the inbox page is showing the table.
  const [viewing, setViewing] = useState(false);
  const viewingRef = useRef(viewing);
  // The row being opened, shown at once while its save lands.
  const [opening, setOpening] = useState<string | null>(null);
  // The row still waited on, so one the writer has since moved away from is not opened.
  const openingRef = useRef<string | null>(null);
  // Captures made in this browser whose save has not landed yet.
  const local = useRef(new Set<string>());
  // Images on their way, by key, so one is never sent twice.
  const sendingKeys = useRef(new Map<string, Promise<void>>());
  // Ends the capture where it is: set by the capture while it is open.
  const ending = useRef<(() => void) | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [status, setStatus] = useState<React.ReactNode>(null);
  const [error, setError] = useState<string | null>(null);
  const [removedImages, setRemovedImages] = useState<{ cardId: string; image: CardImage }[]>([]);
  const [workspace] = useState(() => deferred(workspaceId));
  // Images taken out and still offered back: off the server already, their files kept until the offer is gone.
  const imageTimers = useRef(
    new Map<string, { cardId: string; timer: ReturnType<typeof setTimeout>; taken: Promise<Upload | undefined> }>(),
  );
  // Images on their way, by capture, so opening one waits until they are there.
  const sending = useRef(new Map<string, Set<Promise<unknown>>>());
  // Captures being deleted, so an undo saves only once the delete is done.
  const removals = useRef(new Map<string, Promise<unknown>>());
  const handlers = useRef(new Map<Element, (files: File[]) => void>());
  // Each card's words as typed, which the pile's own copy does not follow.
  const typed = useRef(new Map<string, () => string>());
  // Cards an image could not be kept in, to see whether anything is left in them.
  const failed = useRef(new Set<string>());
  // Cards filed or emptied here, which a slower server may still send.
  const gone = useRef(new Set<string>());
  const removedRef = useRef(removedImages);
  const composerRef = useRef(composer);
  const entriesRef = useRef(entries);
  useLayoutEffect(() => {
    composerRef.current = composer;
    removedRef.current = removedImages;
    entriesRef.current = entries;
    openRef.current = open;
    viewingRef.current = viewing;
  }, [composer, entries, open, removedImages, viewing]);

  /** Kept on the screen whatever the server's pile says, until its save has landed. */
  const markLocal = useCallback((id: string) => {
    local.current.add(id);
    void whenSaved(id).then(() => local.current.delete(id));
  }, []);
  /** A capture the server may not have yet: its save not landed, failing, or an image on its way. */
  const unsure = useCallback(
    (id: string) =>
      local.current.has(id) || isRetrying(id) || refusalOf(id) !== undefined || Boolean(sending.current.get(id)?.size),
    [],
  );

  // Whether the server's pile has come, so the inbox's count can be told.
  const [arrived, setArrived] = useState(false);
  const receive = useCallback(
    (pile: PileCard[], id: string) => {
      workspace.resolve(id);
      setArrived(true);
      // The store is told each copy the server sent, so a save can tell if one changed somewhere else.
      // Where this device's words are newer than the copy sent, they are the ones shown.
      const cards = pile.map((card) => {
        const kept = seen(card.id, card.body, card.createdAt);
        return kept === undefined || kept === card.body ? card : { ...card, body: kept };
      });
      setEntries((current) => {
        const sent = new Map(cards.map((card) => [card.id, card]));
        // Gone from the server's pile, as one filed on its own page is, unless it may not be there yet.
        const kept = current.filter((entry) => sent.has(entry.card.id) || unsure(entry.card.id));
        const filled = kept.map((entry) => {
          // Words set aside because the saved copy changed elsewhere: the row shows the saved copy.
          const aside = hasAside(entry.card.id) && sent.get(entry.card.id)?.body !== entry.card.body;
          const server = entry.partial || aside ? sent.get(entry.card.id) : undefined;
          if (!server) return entry;
          // An image still on its way that the server has already recorded is shown once.
          const pending = entry.card.images.filter(
            (image) => image.pending && !server.images.some((other) => other.path.includes(image.id)),
          );
          const card = {
            ...server,
            body: entry.ownWords && !aside ? entry.card.body : server.body,
            images: [...server.images, ...pending],
          };
          return { removed: entry.removed, card, restored: Date.now() };
        });
        const known = new Set(current.map((entry) => entry.card.id));
        const fresh = cards.filter(
          (card) => !known.has(card.id) && !gone.current.has(card.id) && card.id !== composerRef.current.id,
        );
        if (!fresh.length && filled.length === current.length && filled.every((entry, i) => entry === current[i]))
          return current;
        return [...filled, ...fresh.map((card) => ({ removed: false, card }))].sort(newestFirst);
      });
    },
    [unsure, workspace],
  );

  const update = useCallback((id: string, change: (card: Card) => Card) => {
    if (id === composerRef.current.id) setComposer((card) => (card.id === id ? change(card) : card));
    setEntries((current) =>
      current.map((entry) => (entry.card.id === id ? { ...entry, card: change(entry.card) } : entry)),
    );
  }, []);

  /**
   * Deletes a capture left with nothing in it: the file of any image taken out
   * of it goes now rather than when its undo runs out, then the capture itself.
   */
  const remove = useCallback((id: string) => {
    stop(id);
    const images = [...imageTimers.current].filter(([, pending]) => pending.cardId === id);
    for (const [imageId, { timer }] of images) {
      clearTimeout(timer);
      imageTimers.current.delete(imageId);
    }
    setRemovedImages((current) => current.filter((removed) => removed.cardId !== id));
    const removal = Promise.all([whenSaved(id), ...images.map(([, { taken }]) => taken.then(dropFile))]).then(() =>
      removeCapture(id),
    );
    removals.current.set(id, removal);
  }, []);

  /**
   * Sends one image: made ready, its capture made sure of, uploaded and
   * recorded, and shown from the writer's own file throughout. It is held in
   * this browser until it is recorded, so a reload sends it again. Signing
   * out calls it off.
   */
  const sendNow = useCallback(
    async (id: string, key: string, file: Blob, local: string, ensureSaved: () => Promise<unknown>) => {
      const scope = currentScope();
      if (!scope) return;
      const signal = startSending(key, id);
      const drop = (message: string) => {
        setError(message);
        void releaseImage(key);
        update(id, (card) => ({ ...card, images: card.images.filter((image) => image.id !== key) }));
        failed.current.add(id);
      };
      try {
        const prepared = await prepareImage(file);
        if ("error" in prepared) return drop(prepared.error);
        const url = prepared.blob === file ? local : URL.createObjectURL(prepared.blob);
        update(id, (card) => ({
          ...card,
          images: card.images.map((image) =>
            image.id === key ? { ...image, url, width: prepared.width, height: prepared.height } : image,
          ),
        }));
        await ensureSaved();
        const result = await uploadImage(writerOf(scope), await workspace.promise, id, key, prepared, signal);
        if (result.cancelled) return;
        if (!result.image) return drop(result.error ?? "That image didn't save. Try again.");
        void releaseImage(key);
        const kept = { ...result.image, url };
        update(id, (card) =>
          // Not there if the server's copy, with this image recorded, has replaced it already.
          card.images.some((image) => image.id === key)
            ? {
                ...card,
                images: card.images
                  .filter((image) => image.id !== kept.id)
                  .map((image) => (image.id === key ? kept : image)),
              }
            : card,
        );
      } finally {
        doneSending(key);
      }
    },
    [update, workspace],
  );
  const send = useCallback(
    (id: string, key: string, file: Blob, local: string, ensureSaved: () => Promise<unknown>) => {
      const already = sendingKeys.current.get(key);
      if (already) return already;
      const run = sendNow(id, key, file, local, ensureSaved);
      sendingKeys.current.set(key, run);
      void run.finally(() => sendingKeys.current.delete(key));
      const all = sending.current.get(id) ?? new Set();
      sending.current.set(id, all.add(run));
      void run.finally(() => all.delete(run));
      return run;
    },
    [sendNow],
  );

  // A card in the pile whose image could not be kept, left with nothing in
  // it, goes rather than stay empty.
  useEffect(() => {
    for (const id of failed.current) {
      const entry = entries.find((item) => item.card.id === id);
      if (entry?.removed || entry?.card.images.length) {
        failed.current.delete(id);
        continue;
      }
      if (!entry) continue;
      failed.current.delete(id);
      const words = typed.current.get(id)?.() ?? entry.card.body;
      if (words.trim() || entry.card.title.trim() || active === id) continue;
      gone.current.add(id);
      remove(id);
      setEntries((current) => current.filter((item) => item.card.id !== id));
    }
  }, [active, entries, remove]);

  const addFiles = useCallback(
    (id: string, files: File[], ensureSaved: () => Promise<unknown>) => {
      // Each image shows at once, from the writer's own file; it is made
      // ready and uploaded behind it.
      const shown = files.map((file) => ({ file, key: crypto.randomUUID(), local: URL.createObjectURL(file) }));
      update(id, (card) => ({
        ...card,
        images: [
          ...card.images,
          ...shown.map(({ key, local }) => ({ id: key, path: "", url: local, width: 0, height: 0, pending: true })),
        ],
      }));
      const scope = currentScope();
      const createdAt =
        entriesRef.current.find((entry) => entry.card.id === id)?.card.createdAt || new Date().toISOString();
      void (async () => {
        for (const { file, key, local } of shown) {
          if (scope) await holdImage({ key, scope, noteId: id, createdAt, file });
          await send(id, key, file, local, ensureSaved);
        }
      })();
    },
    [send, update],
  );

  /** A paste or a drop with no capture open is a card of its own. */
  const newCard = useCallback(
    (body: string, files: File[]) => {
      const card = { ...empty, id: crypto.randomUUID(), body, createdAt: new Date().toISOString() };
      setEntries((current) => [{ removed: false, card }, ...current]);
      const saving = save(card.id, body, card.createdAt);
      markLocal(card.id);
      if (files.length) addFiles(card.id, files, () => saving);
    },
    [addFiles, markLocal],
  );

  // Caught away from the inbox: the sidebar counts it at once, and the server's count follows.
  const [away, setAway] = useState({ base: inboxCount, caught: 0 });
  const inboxCountRef = useRef(inboxCount);
  useLayoutEffect(() => {
    inboxCountRef.current = inboxCount;
  }, [inboxCount]);
  const caughtAway = useCallback(
    (id: string) => {
      const base = inboxCountRef.current;
      setAway((current) => ({ base, caught: (current.base === base ? current.caught : 0) + 1 }));
      void whenSaved(id).then(() => router.refresh());
    },
    [router],
  );

  /** Stops offering an image back. */
  const withdrawImage = useCallback((imageId: string) => {
    clearTimeout(imageTimers.current.get(imageId)?.timer);
    imageTimers.current.delete(imageId);
    setRemovedImages((current) => current.filter((item) => item.image.id !== imageId));
  }, []);
  /** Offers back an image just taken out; its file goes when the offer does. */
  const offerImage = useCallback(
    (cardId: string, image: CardImage, taken: Promise<Upload | undefined>) => {
      setRemovedImages((current) => [...current, { cardId, image }]);
      const timer = setTimeout(() => {
        withdrawImage(image.id);
        void taken.then(dropFile);
      }, undoFor);
      imageTimers.current.set(image.id, { cardId, taken, timer });
    },
    [withdrawImage],
  );

  const actions = useMemo<PileActions>(
    () => ({
      setActive,
      claim: () => {
        if (composerRef.current.id) return composerRef.current.id;
        const id = crypto.randomUUID();
        composerRef.current = { ...composerRef.current, id };
        setComposer((card) => (card.id ? card : { ...card, id }));
        return id;
      },
      register: (element, handler) => {
        handlers.current.set(element, handler);
        return () => {
          if (handlers.current.get(element) === handler) handlers.current.delete(element);
        };
      },
      addFiles,
      setPreviews: (id: string, previews: LinkPreview[]) => update(id, (card) => ({ ...card, previews })),
      setImageUrl: (id, imageId, url) =>
        update(id, (card) => ({
          ...card,
          images: card.images.map((image) => (image.id === imageId ? { ...image, url } : image)),
        })),
      removeImage: (cardId, image) => {
        update(cardId, (card) => ({ ...card, images: card.images.filter((other) => other.id !== image.id) }));
        // Sent at once, so a reload while the undo is offered does not bring it back.
        const taken = deleteImage(image.id)
          .catch((): Awaited<ReturnType<typeof deleteImage>> => ({ error: imageStayed }))
          .then((result) => {
            if (!result.error) return result.removed;
            // Not if the writer has taken it back already.
            if (imageTimers.current.has(image.id)) {
              setError(imageStayed);
              withdrawImage(image.id);
              update(cardId, (card) => ({ ...card, images: [...card.images, image] }));
            }
          });
        offerImage(cardId, image, taken);
      },
      undoRemoveImage: (imageId) => {
        const held = imageTimers.current.get(imageId);
        const removed = removedRef.current.find((item) => item.image.id === imageId);
        if (!held || !removed) return;
        const { cardId, image } = removed;
        withdrawImage(imageId);
        // Back on the screen at once, and pending until the server has it again.
        update(cardId, (card) => ({ ...card, images: [...card.images, { ...image, pending: true }] }));
        const scope = currentScope();
        const back = async (): Promise<CardImage | undefined> => {
          const upload = await held.taken;
          // It never left the server.
          if (!upload) return image;
          if (!scope) return undefined;
          const { image: again } = await recordImage(writerOf(scope), cardId, upload);
          return again && { ...again, url: image.url ?? again.url };
        };
        void back()
          .catch(() => undefined)
          .then((again) => {
            update(cardId, (card) => ({
              ...card,
              images: card.images.flatMap((one) => (one.id !== imageId ? [one] : again ? [again] : [])),
            }));
            if (again) return;
            setError("That image didn't come back. Try again.");
            offerImage(cardId, image, held.taken);
          });
      },
      settle: (id, body, createdAt, saved) => {
        const card = composerRef.current;
        if (card.id !== id) return;
        if (body.trim() || card.images.length) {
          markLocal(id);
          setEntries((current) => [{ removed: false, card: { ...card, body, createdAt } }, ...current]);
          if (!viewingRef.current) caughtAway(id);
        } else if (saved) {
          remove(id);
        } else {
          return;
        }
        // The capture is left as it is while its dialog leaves; the next one opens fresh.
        composerRef.current = empty;
        setComposer(empty);
      },
      track: (id, read) => {
        typed.current.set(id, read);
        return () => {
          if (typed.current.get(id) === read) typed.current.delete(id);
        };
      },
      emptied: (id, words) => {
        gone.current.add(id);
        remove(id);
        setEntries((current) =>
          current.map((entry) =>
            entry.card.id === id ? { removed: true, card: { ...entry.card, body: words } } : entry,
          ),
        );
        setTimeout(
          () => setEntries((current) => current.filter((entry) => !(entry.removed && entry.card.id === id))),
          undoFor,
        );
      },
      file: (id, kind, title, flush) => {
        const entry = entriesRef.current.find((item) => item.card.id === id);
        gone.current.add(id);
        setActive(null);
        setError(null);
        const essay = kind === "atomic_essay";
        const to = () => sidebarPlace(essay ? "/essays" : "/notecards");
        if (alone) sendTo(title.trim() || (entry ? captureTitle(entry.card) : ""), to);
        else {
          aboutToMove({ to });
          setEntries((current) => current.filter((item) => item.card.id !== id));
        }
        const section = essay ? "Atomic Essays" : "Primitives";
        setStatus(`Filed to ${section}.`);
        const failed = (message?: string) => {
          gone.current.delete(id);
          setStatus(null);
          setError(message ?? "That didn't file. Try again.");
          if (entry && !alone) setEntries((current) => [...current, entry].sort(newestFirst));
        };
        void flush()
          .then(() =>
            // Words that have not reached the server yet would be left behind.
            refusalOf(id)
              ? { error: refusalOf(id) }
              : isRetrying(id)
                ? { error: "Not saved yet, so not filed. Try again in a moment." }
                : fileCapture(id, kind, title),
          )
          .then((result) => {
            if (!result.filed) return failed(result.error);
            stop(id);
            if (alone) return router.refresh();
            // The way to it, once it is there to open.
            setStatus(
              <>
                Filed to {section}.{" "}
                <Link
                  href={`/notes/${id}`}
                  className="rounded-sm underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  Open it
                </Link>
              </>,
            );
          }, () => failed());
      },
    }),
    [addFiles, alone, caughtAway, markLocal, offerImage, remove, router, update, withdrawImage],
  );

  /** Opens the capture, a fresh one, with the cursor in it. */
  const openComposer = useCallback(() => {
    if (openRef.current) return document.getElementById("capture")?.focus();
    openRef.current = true;
    setError(null);
    setComposerKey((key) => key + 1);
    setOpen(true);
  }, []);

  /** Opens a row the server does not have yet back in the capture, so its words can still be worked on. */
  const reopen = useCallback((id: string) => {
    const entry = entriesRef.current.find((item) => item.card.id === id);
    if (!entry || openRef.current) return;
    openRef.current = true;
    composerRef.current = entry.card;
    setComposer(entry.card);
    setEntries((current) => current.filter((item) => item.card.id !== id));
    setError(refusalOf(id) ?? null);
    setComposerKey((key) => key + 1);
    setOpen(true);
  }, []);

  /**
   * Opens a capture on its own page once it, and any image on its way, is
   * saved there. One the server has not taken opens in the capture instead.
   */
  const openItem = useCallback(
    (id: string) => {
      const unsaved = () => isRetrying(id) || refusalOf(id) !== undefined;
      if (unsaved()) return reopen(id);
      if (openingRef.current === id) return;
      openingRef.current = id;
      setOpening(id);
      void Promise.allSettled([whenSaved(id), ...(sending.current.get(id) ?? [])]).then(() => {
        if (openingRef.current !== id) return;
        openingRef.current = null;
        if (unsaved()) {
          setOpening(null);
          reopen(id);
        } else router.push(`/notes/${id}`);
      });
    },
    [reopen, router],
  );

  /** Closes the capture: what is in it is the top row at once, and an empty one leaves nothing. */
  const endWith = useCallback((end: () => void) => {
    ending.current = end;
    return () => {
      if (ending.current === end) ending.current = null;
    };
  }, []);

  const closeComposer = useCallback(() => {
    if (!openRef.current) return;
    openRef.current = false;
    ending.current?.();
    // Keys pressed while it closes, an N among them, are for the page, not the closing capture.
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused.closest("[data-capture-dialog]")) focused.blur();
    setOpen(false);
  }, []);

  /**
   * The inbox page is showing the table, until the returned cleanup. Leaving
   * it keeps only what the server has not shown yet; the rest comes again.
   */
  const view = useCallback(() => {
    setViewing(true);
    return () => {
      setViewing(false);
      openingRef.current = null;
      setOpening(null);
      setArrived(false);
      setEntries((current) => current.filter((entry) => unsure(entry.card.id)));
    };
  }, [unsure]);

  /** Takes a row off the list for a delete the list asked for. The call it hands back puts the row back. */
  const discard = useCallback((id: string) => {
    const entry = entriesRef.current.find((item) => item.card.id === id);
    gone.current.add(id);
    setEntries((current) => current.filter((item) => item.card.id !== id));
    return () => {
      gone.current.delete(id);
      if (entry) setEntries((current) => [...current.filter((item) => item.card.id !== id), entry].sort(newestFirst));
    };
  }, []);

  const undo = (card: Card) => {
    gone.current.delete(card.id);
    void (removals.current.get(card.id) ?? Promise.resolve()).then(() => save(card.id, card.body, card.createdAt));
    setEntries((current) =>
      current.map((entry) => (entry.card.id === card.id ? { removed: false, card } : entry)),
    );
  };

  // Words and images a reload or a lost connection cut off are shown at once
  // and sent again, once, when the inbox opens.
  const restoring = useRef(false);
  useEffect(() => {
    if (!viewing) restoring.current = false;
  }, [viewing]);
  useEffect(() => {
    if (alone || !viewing || restoring.current) return;
    restoring.current = true;
    // The capture still open is not a row until it closes.
    const kept = keptCaptures().filter(({ id }) => id !== composerRef.current.id);
    if (kept.length) {
      const restored = Date.now();
      const show = () =>
        setEntries((current) => {
          const known = new Map(current.map((entry) => [entry.card.id, entry]));
          for (const { id, body, createdAt } of kept) {
            const entry = known.get(id);
            known.set(
              id,
              entry
                ? { ...entry, removed: false, card: { ...entry.card, body }, restored }
                : { removed: false, card: { ...empty, id, body, createdAt }, restored, partial: true, ownWords: true },
            );
          }
          return [...known.values()].sort(newestFirst);
        });
      show();
      void Promise.all(kept.map(({ id, body, createdAt }) => save(id, body, createdAt))).then(() => router.refresh());
      for (const { id } of kept) markLocal(id);
    }
    const scope = currentScope();
    if (scope) void heldImages(scope).then((held) => held.forEach((image) => resume(image, writerOf(scope))));

    function resume({ key, noteId, createdAt, file }: HeldImage, writer: string) {
      const shown = URL.createObjectURL(file);
      const image: CardImage = { id: key, path: "", url: shown, width: 0, height: 0, pending: true };
      setEntries((current) => {
        const entry = current.find((item) => item.card.id === noteId);
        if (!entry) {
          const card = { ...empty, id: noteId, createdAt, images: [image] };
          return [...current, { removed: false, card, partial: true }].sort(newestFirst);
        }
        if (entry.card.images.some((other) => other.id === key)) return current;
        return current.map((item) =>
          item === entry ? { ...item, card: { ...item.card, images: [...item.card.images, image] } } : item,
        );
      });
      void send(noteId, key, file, shown, () => holdCapture(writer, noteId, createdAt));
    }
  }, [alone, markLocal, router, send, viewing]);

  // The sidebar's count moves with the pile, and with what is caught away from it.
  const waiting = entries.filter((entry) => !entry.removed).length;
  const awayCount = away.caught && away.base === inboxCount && inboxCount !== undefined ? inboxCount + away.caught : null;
  useEffect(() => {
    if (alone) return;
    showInboxCount(viewing ? (arrived ? waiting : null) : awayCount);
  }, [alone, arrived, awayCount, viewing, waiting]);
  useEffect(() => {
    if (!alone) return () => showInboxCount(null);
  }, [alone]);

  // N, Add and New note open the capture, on any page.
  useEffect(() => (alone ? undefined : onOpenCapture(openComposer)), [alone, openComposer]);

  // Pasting or dropping anywhere on the page.
  useEffect(() => {
    if (alone) return;
    const target = (event: Event) => {
      if (!(event.target instanceof Node)) return undefined;
      for (const [element, handler] of handlers.current) if (element.contains(event.target)) return handler;
      return undefined;
    };
    // While the capture is open, what is dropped or pasted on the page joins it.
    const intoCapture = () =>
      openRef.current
        ? [...handlers.current].find(([element]) => element.closest('[role="dialog"]'))?.[1]
        : undefined;
    const paste = (event: ClipboardEvent) => {
      if (isEditable(event.target)) return;
      const files = imageFiles(event.clipboardData?.files);
      const text = event.clipboardData?.getData("text/plain") ?? "";
      if (!files.length && !text.trim()) return;
      if (openRef.current) {
        event.preventDefault();
        if (files.length) intoCapture()?.(files);
        else typeIntoCapture(text);
        return;
      }
      if (!viewingRef.current) return;
      event.preventDefault();
      newCard(files.length ? text.trim() : text, files);
    };
    const over = (event: DragEvent) => {
      if (!(openRef.current || viewingRef.current)) return;
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      const files = imageFiles(event.dataTransfer?.files);
      if (!files.length || !(openRef.current || viewingRef.current)) return;
      event.preventDefault();
      const handler = target(event) ?? intoCapture();
      if (handler) handler(files);
      else newCard("", files);
    };
    document.addEventListener("paste", paste);
    document.addEventListener("dragover", over);
    document.addEventListener("drop", drop);
    return () => {
      document.removeEventListener("paste", paste);
      document.removeEventListener("dragover", over);
      document.removeEventListener("drop", drop);
    };
  }, [alone, newCard]);

  const shown = entries.filter((entry) => !entry.removed).map((entry) => entry.card);

  return {
    actions,
    receive,
    entries,
    shown,
    arrived,
    active,
    status,
    error,
    removedImages,
    undo,
    discard,
    open,
    openComposer,
    closeComposer,
    endWith,
    composer,
    composerKey,
    view,
    openItem,
    opening,
  };
}

/** How to close the capture from the keyboard, on a computer: Escape, or Cmd or Ctrl and Enter. */
function CloseHint() {
  const mac = /Mac|iPhone|iPad/.test(navigator.userAgent);
  return (
    <p className="text-xs text-muted-foreground text-pretty max-md:hidden">
      <Kbd>Esc</Kbd> to close · <Kbd>{mac ? "⌘↵" : "Ctrl+Enter"}</Kbd>
    </p>
  );
}
