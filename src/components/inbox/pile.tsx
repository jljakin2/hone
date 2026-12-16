"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  fileCapture,
  holdCapture,
  removeCapture,
  removeImage as deleteImage,
  type LinkPreview,
} from "@/lib/notes/capture-actions";
import type { PileCard } from "@/lib/notes/pile";

import { CaptureCard } from "./capture-card";
import {
  currentScope,
  isRetrying,
  keptCaptures,
  refusalOf,
  save,
  stop,
  whenSaved,
  writerOf,
} from "./capture-store";
import { imageFiles, isEditable } from "./editable";
import { heldImages, holdImage, releaseImage, type HeldImage } from "./image-store";
import { showInboxCount } from "./inbox-count";
import { PileContext, type Card, type CardImage, type PileActions } from "./pile-context";
import { doneSending, prepareImage, startSending, uploadImage } from "./upload";

/** How long an undo stays offered. */
const undoFor = 6000;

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

/**
 * The inbox: an empty space to write in, and the pile of what was caught, as
 * a loose wall of cards, newest first (decision 0015). Nothing here asks to be
 * saved, named or sorted until the writer files a card, and nothing the
 * writer does waits on the server. The pile streams in as `children` on the
 * inbox, or comes as `initial` for one capture on its own note's page.
 */
export function Pile({
  initial = [],
  workspaceId,
  alone = false,
  children,
}: {
  initial?: PileCard[];
  workspaceId?: string;
  /** One capture on its own note's page, with no empty space above it. */
  alone?: boolean;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const [entries, setEntries] = useState<Entry[]>(() => initial.map((card) => ({ removed: false, card })));
  const [composer, setComposer] = useState<Card>(empty);
  const [composerKey, setComposerKey] = useState(0);
  const [active, setActive] = useState<string | null>(null);
  const [status, setStatus] = useState<React.ReactNode>(null);
  const [error, setError] = useState<string | null>(null);
  const [removedImages, setRemovedImages] = useState<{ cardId: string; image: CardImage }[]>([]);
  const [workspace] = useState(() => deferred(workspaceId));
  const imageTimers = useRef(new Map<string, { cardId: string; timer: ReturnType<typeof setTimeout> }>());
  // Captures being deleted, so an undo saves only once the delete is done.
  const removals = useRef(new Map<string, Promise<unknown>>());
  const handlers = useRef(new Map<Element, (files: File[]) => void>());
  // Each card's words as typed, which the pile's own copy does not follow.
  const typed = useRef(new Map<string, () => string>());
  // Cards an image could not be kept in, to see whether anything is left in them.
  const failed = useRef(new Set<string>());
  // Cards filed or emptied here, which a slower server may still send.
  const gone = useRef(new Set<string>());
  const composerRef = useRef(composer);
  const entriesRef = useRef(entries);
  useLayoutEffect(() => {
    composerRef.current = composer;
    entriesRef.current = entries;
  }, [composer, entries]);

  // Whether the server's pile has come, so the inbox's count can be told.
  const [arrived, setArrived] = useState(false);
  const receive = useCallback(
    (cards: PileCard[], id: string) => {
      workspace.resolve(id);
      setArrived(true);
      setEntries((current) => {
        const sent = new Map(cards.map((card) => [card.id, card]));
        const filled = current.map((entry) => {
          const server = entry.partial ? sent.get(entry.card.id) : undefined;
          if (!server) return entry;
          // An image still on its way that the server has already recorded is shown once.
          const pending = entry.card.images.filter(
            (image) => image.pending && !server.images.some((other) => other.path.includes(image.id)),
          );
          const card = {
            ...server,
            body: entry.ownWords ? entry.card.body : server.body,
            images: [...server.images, ...pending],
          };
          return { removed: entry.removed, card, restored: Date.now() };
        });
        const known = new Set(current.map((entry) => entry.card.id));
        const fresh = cards.filter(
          (card) => !known.has(card.id) && !gone.current.has(card.id) && card.id !== composerRef.current.id,
        );
        if (!fresh.length && filled.every((entry, i) => entry === current[i])) return current;
        return [...filled, ...fresh.map((card) => ({ removed: false, card }))].sort(newestFirst);
      });
    },
    [workspace],
  );

  const update = useCallback((id: string, change: (card: Card) => Card) => {
    if (id === composerRef.current.id) setComposer((card) => (card.id === id ? change(card) : card));
    setEntries((current) =>
      current.map((entry) => (entry.card.id === id ? { ...entry, card: change(entry.card) } : entry)),
    );
  }, []);

  /**
   * Deletes a capture left with nothing in it: any image taken out of it goes
   * now rather than when its undo runs out, then the capture itself.
   */
  const remove = useCallback((id: string) => {
    stop(id);
    const images = [...imageTimers.current].filter(([, pending]) => pending.cardId === id);
    for (const [imageId, { timer }] of images) {
      clearTimeout(timer);
      imageTimers.current.delete(imageId);
    }
    setRemovedImages((current) => current.filter((removed) => removed.cardId !== id));
    const removal = Promise.all([whenSaved(id), ...images.map(([imageId]) => deleteImage(imageId))]).then(() =>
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
  const send = useCallback(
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
      if (files.length) addFiles(card.id, files, () => saving);
    },
    [addFiles],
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
        setRemovedImages((current) => [...current, { cardId, image }]);
        imageTimers.current.set(image.id, {
          cardId,
          timer: setTimeout(() => {
            imageTimers.current.delete(image.id);
            setRemovedImages((current) => current.filter((removed) => removed.image.id !== image.id));
            void deleteImage(image.id);
          }, undoFor),
        });
      },
      undoRemoveImage: (imageId) => {
        clearTimeout(imageTimers.current.get(imageId)?.timer);
        imageTimers.current.delete(imageId);
        setRemovedImages((current) => {
          const removed = current.find((item) => item.image.id === imageId);
          if (removed) update(removed.cardId, (card) => ({ ...card, images: [...card.images, removed.image] }));
          return current.filter((item) => item.image.id !== imageId);
        });
      },
      settle: (id, body, createdAt, saved) => {
        const card = composerRef.current;
        if (card.id !== id) return;
        if (body.trim() || card.images.length) {
          setEntries((current) => [{ removed: false, card: { ...card, body, createdAt } }, ...current]);
        } else if (saved) {
          remove(id);
        } else {
          return;
        }
        composerRef.current = empty;
        setComposer(empty);
        setComposerKey((key) => key + 1);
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
        if (!alone) setEntries((current) => current.filter((item) => item.card.id !== id));
        setStatus("Filed to Notes.");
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
                Filed to Notes.{" "}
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
    [addFiles, alone, remove, router, update],
  );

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
    if (alone || restoring.current) return;
    restoring.current = true;
    const kept = keptCaptures();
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
    }
    const scope = currentScope();
    if (scope) void heldImages(scope).then((held) => held.forEach((image) => resume(image, writerOf(scope))));

    function resume({ key, noteId, createdAt, file }: HeldImage, writer: string) {
      const local = URL.createObjectURL(file);
      const image: CardImage = { id: key, path: "", url: local, width: 0, height: 0, pending: true };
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
      void send(noteId, key, file, local, () => holdCapture(writer, noteId, createdAt));
    }
  }, [alone, router, send]);

  // The sidebar's count moves with the pile.
  const waiting = entries.filter((entry) => !entry.removed).length;
  useEffect(() => {
    if (alone || !arrived) return;
    showInboxCount(waiting);
  }, [alone, arrived, waiting]);
  useEffect(() => {
    if (!alone) return () => showInboxCount(null);
  }, [alone]);

  // Landing on the inbox puts the cursor in the empty space.
  useEffect(() => {
    if (!alone) document.getElementById("capture")?.focus();
  }, [alone]);

  // Pasting or dropping anywhere on the page.
  useEffect(() => {
    if (alone) return;
    const target = (event: Event) => {
      if (!(event.target instanceof Node)) return undefined;
      for (const [element, handler] of handlers.current) if (element.contains(event.target)) return handler;
      return undefined;
    };
    const paste = (event: ClipboardEvent) => {
      if (isEditable(event.target)) return;
      const files = imageFiles(event.clipboardData?.files);
      const text = event.clipboardData?.getData("text/plain") ?? "";
      if (!files.length && !text.trim()) return;
      event.preventDefault();
      newCard(files.length ? text.trim() : text, files);
    };
    const over = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      const files = imageFiles(event.dataTransfer?.files);
      if (!files.length) return;
      event.preventDefault();
      const handler = target(event);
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

  const listRef = useRef<HTMLUListElement>(null);
  useMasonry(listRef, entries);
  const inset = useKeyboardInset();
  const writingInPile = active !== null && active !== "composer";

  return (
    <PileContext.Provider value={actions}>
      <PileData.Provider value={receive}>
        <div className="flex flex-col gap-6 max-md:pb-32">
          {!alone && (
            <div
              data-hidden={writingInPile}
              style={inset ? { bottom: inset } : undefined}
              className="md:max-w-measure max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-20 max-md:border-t max-md:bg-background max-md:px-4 max-md:py-3 max-md:data-[hidden=true]:hidden"
            >
              <CaptureCard
                key={composerKey}
                card={composer}
                composer
                active={active === "composer"}
                removedImages={removedImages.filter((item) => item.cardId === composer.id).map((item) => item.image)}
              />
            </div>
          )}

          <div className="flex flex-col gap-2">
            {/* One line, its room always kept, so a message never moves the pile. */}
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

            <ul
              ref={listRef}
              aria-label="Captures"
              className={
                alone
                  ? "grid grid-cols-1"
                  : "grid grid-cols-2 items-start gap-x-3 gap-y-3 data-[measured=true]:auto-rows-1 data-[measured=true]:gap-y-0 lg:grid-cols-3 lg:gap-x-4"
              }
            >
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
            {/* The pile as it streams in: its place kept until it comes, then nothing to show. */}
            {children}
          </div>
        </div>
      </PileData.Provider>
    </PileContext.Provider>
  );
}

/**
 * Cards keep their own heights and pack into columns, read across then down:
 * each card spans as many small grid rows as it is tall. A card is given its
 * column the first time it is placed, the shortest one then, and keeps it, so
 * a card growing as it is picked up moves only the cards below it.
 */
function useMasonry(listRef: React.RefObject<HTMLUListElement | null>, entries: Entry[]) {
  const placed = useRef({ columns: 0, columnOf: new Map<string, number>() });
  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const items = [...list.children].filter((child): child is HTMLElement => child instanceof HTMLElement);
    const fit = () => {
      const style = getComputedStyle(list);
      const row = parseFloat(style.gridAutoRows) || 4;
      const columns = style.gridTemplateColumns.split(" ").filter(Boolean).length || 1;
      // A different number of columns, as the window is resized, starts again.
      if (columns !== placed.current.columns) placed.current = { columns, columnOf: new Map() };
      const { columnOf } = placed.current;
      const heights = Array<number>(columns).fill(0);
      for (const item of items) {
        const content = item.firstElementChild;
        if (!content) continue;
        const span = Math.max(1, Math.ceil(content.getBoundingClientRect().height / row));
        const id = item.dataset.card ?? "";
        let column = columnOf.get(id);
        if (column === undefined) {
          column = heights.indexOf(Math.min(...heights));
          columnOf.set(id, column);
        }
        item.style.gridColumn = `${column + 1}`;
        item.style.gridRow = `${heights[column] + 1} / span ${span}`;
        heights[column] += span;
      }
    };
    list.dataset.measured = "true";
    const observer = new ResizeObserver(fit);
    for (const item of items) if (item.firstElementChild) observer.observe(item.firstElementChild);
    fit();
    return () => observer.disconnect();
  }, [entries, listRef]);
}

/** How far a phone's keyboard covers the bottom of the page, where the browser does not move it. */
function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const measure = () => setInset(Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)));
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    return () => {
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
    };
  }, []);
  return inset;
}
