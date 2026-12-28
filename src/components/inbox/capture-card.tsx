"use client";

import { ImageIcon, XIcon } from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { MarkdownField, type MarkdownFieldHandle } from "@/components/editor/markdown-field";
import { vaultImages } from "@/components/editor/vault-images";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { urlsIn } from "@/lib/links/preview-text";
import { firstLine } from "@/lib/notes/label";
import { previewLinks, signImage, type LinkPreview } from "@/lib/notes/capture-actions";
import { saveBeforeLeaving } from "@/lib/save-before-leaving";

import { KeptAside } from "@/components/saving/kept-aside";

import { asideOf, dropAside, keep, onAside, onRetrying, refusalOf, save, whenSaved } from "./capture-store";
import { imageFiles } from "./editable";
import { FileControl } from "./file-control";
import { usePile, type Card, type CardImage } from "./pile-context";

const pause = 300;

function onlyLinks(body: string): boolean {
  const urls = urlsIn(body);
  return urls.length > 0 && !urls.reduce((rest, url) => rest.replaceAll(url, ""), body).trim();
}

/**
 * One capture: the writer's words, their images and the links in them. There
 * is no save and no mode. Typing keeps it; clicking or tabbing away, or
 * Escape, ends it where it is. The inbox's capture is one of these too, with
 * nothing in it yet and no id until it is written in; closing it ends it.
 * Nothing here waits on the server: the screen changes at once and the saves
 * follow behind.
 */
export function CaptureCard({
  card,
  composer = false,
  onEnd,
  active,
  removedImages = [],
}: {
  card: Card;
  composer?: boolean;
  /** Tells the inbox how to end its capture, for when it is closed. */
  onEnd?: (end: () => void) => () => void;
  active: boolean;
  removedImages?: CardImage[];
}) {
  const pile = usePile();
  const [body, setBody] = useState(card.body);
  const [vaultFiles] = useState(() => vaultImages(card.sourcePath ?? null));
  const bodyRef = useRef(card.body);
  const lastWords = useRef(card.body);
  const createdAt = useRef(card.createdAt);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A card from the pile is already saved; the empty space is not until typed in.
  const saved = useRef(!composer);
  const previewed = useRef(new Set(card.previews.map((preview) => preview.url)));
  const resigned = useRef(new Set<string>());
  const textRef = useRef<MarkdownFieldHandle>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const idRef = useRef(card.id);
  const getId = useCallback(() => idRef.current || (idRef.current = pile.claim()), [pile]);
  // The cursor goes to a capture as it opens, even while the dialog is still
  // closing from the last one and keeps no focus of its own to hand on.
  useEffect(() => {
    if (!composer) return;
    const frame = requestAnimationFrame(() => {
      if (!textRef.current?.hasFocus()) textRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [composer]);
  // This device's words set aside because the saved copy changed somewhere else, one to a line of the snapshot.
  const asideWords = useSyncExternalStore(
    onRetrying,
    () => (card.id ? JSON.stringify(asideOf(card.id)) : "[]"),
    () => "[]",
  );
  const aside: string[] = JSON.parse(asideWords);
  const refusal = useSyncExternalStore(
    onRetrying,
    () => (card.id ? refusalOf(card.id) : undefined),
    () => undefined,
  );

  const askPreviews = useCallback(
    (text: string) => {
      const fresh = urlsIn(text).filter((url) => !previewed.current.has(url));
      if (!fresh.length) return;
      for (const url of fresh) previewed.current.add(url);
      const id = getId();
      void whenSaved(id)
        .then(() => previewLinks(id))
        .then(({ previews }) => pile.setPreviews(id, previews));
    },
    [getId, pile],
  );

  const commit = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!createdAt.current) createdAt.current = new Date().toISOString();
    saved.current = true;
    const text = bodyRef.current;
    void save(getId(), text, createdAt.current).then((result) => {
      if (!result.error) askPreviews(text);
    });
  }, [askPreviews, getId]);

  const flush = useCallback(() => {
    if (timer.current) commit();
    return whenSaved(idRef.current);
  }, [commit]);

  const ensureSaved = useCallback(() => {
    if (!saved.current || timer.current) commit();
    return whenSaved(getId());
  }, [commit, getId]);

  const addFiles = useCallback(
    (files: File[]) => pile.addFiles(getId(), files, ensureSaved),
    [ensureSaved, getId, pile],
  );

  const change = (next: string) => {
    setBody(next);
    bodyRef.current = next;
    if (next.trim()) lastWords.current = next;
    if (!createdAt.current) createdAt.current = new Date().toISOString();
    keep(getId(), next, createdAt.current);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(commit, pause);
  };

  useEffect(() => (boxRef.current ? pile.register(boxRef.current, addFiles) : undefined), [addFiles, pile]);
  useEffect(() => (card.id ? pile.track(card.id, () => bodyRef.current) : undefined), [card.id, pile]);

  // Leaving or hiding the page saves at once; the words kept in the browser
  // cover a save the browser cuts off.
  useEffect(() => {
    const now = () => void flush();
    const hidden = () => {
      if (document.visibilityState === "hidden") now();
    };
    window.addEventListener("pagehide", now);
    document.addEventListener("visibilitychange", hidden);
    // Back or forward by key waits for the words to reach the server, and stays if they do not.
    const stopSaving = saveBeforeLeaving(async () => !(await flush())?.error);
    return () => {
      window.removeEventListener("pagehide", now);
      document.removeEventListener("visibilitychange", hidden);
      stopSaving();
      now();
    };
  }, [flush]);

  // Set aside because the saved copy changed somewhere else: the saved copy is the one shown.
  useEffect(() => {
    if (!card.id) return;
    return onAside(card.id, (saved) => {
      if (saved === undefined) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      bodyRef.current = saved;
      setBody(saved);
    });
  }, [card.id]);

  // Picking a photo, or calling it off, leaves the cursor in the words, not on the button.
  useEffect(() => {
    const input = fileRef.current;
    if (!input) return;
    const back = () => textRef.current?.focus();
    input.addEventListener("cancel", back);
    return () => input.removeEventListener("cancel", back);
  }, []);

  // A card that joined the pile before its links were read asks for them.
  useEffect(() => {
    if (saved.current) askPreviews(bodyRef.current);
  }, [askPreviews]);

  const done = () => {
    pile.setActive(null);
    void flush();
    const words = bodyRef.current;
    if (composer) pile.settle(idRef.current, words, createdAt.current, saved.current);
    else if (!words.trim() && !card.images.length && !card.title.trim()) pile.emptied(idRef.current, lastWords.current);
  };

  useEffect(() => onEnd?.(done));

  const urls = urlsIn(body);
  const previews = new Map(card.previews.map((preview) => [preview.url, preview]));
  const hasImages = card.images.length > 0;
  const quiet = !active && !composer && (body.trim() ? onlyLinks(body) : hasImages);

  return (
    <div
      ref={boxRef}
      data-capture
      className={
        composer
          ? "flex min-h-0 flex-1 flex-col gap-3"
          : "flex cursor-text flex-col gap-3 rounded-xl border bg-card p-3 text-card-foreground focus-within:ring-3 focus-within:ring-ring/50 md:p-4"
      }
      onFocus={() => pile.setActive(composer ? "composer" : card.id)}
      onBlur={(event) => {
        // The inbox's capture ends when it is closed, not when the cursor leaves it.
        if (!composer && !event.currentTarget.contains(event.relatedTarget)) done();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || composer) return;
        event.preventDefault();
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      }}
      onClick={(event) => {
        if (!(event.target as HTMLElement).closest("a, button, input, textarea, .cm-editor")) textRef.current?.focus();
      }}
    >
      {card.title.trim() && <p className="text-sm font-medium text-pretty">{card.title}</p>}

      {/* In the capture, the words leave room for its close button. */}
      <div className={composer ? "flex min-h-0 flex-1 flex-col pe-8 text-reading max-md:pe-10" : "flex flex-col text-reading"}>
        <MarkdownField
          ref={textRef}
          id={composer ? "capture" : undefined}
          label={composer ? "New capture" : "Capture"}
          value={body}
          onChange={change}
          onPasteFiles={addFiles}
          placeholder={composer ? "Start typing, paste a link or drop an image" : undefined}
          quiet={quiet}
          variant={composer ? "sheet" : "card"}
          phoneBar={composer ? "inline" : "fixed"}
          images={vaultFiles}
        />
      </div>

      {hasImages && (
        <div
          className={
            // In the inbox's capture, small, so the words stay in view; on a card, full width.
            composer ? "flex flex-wrap gap-2" : card.images.length > 1 ? "grid grid-cols-2 gap-2" : "flex flex-col"
          }
        >
          {card.images.map((image) => (
            <div key={image.id} className="relative">
              {image.url && (
                <Image
                  src={image.url}
                  width={image.width || 1}
                  height={image.height || 1}
                  unoptimized
                  alt="Image in this capture"
                  className={composer ? "h-24 w-auto rounded-md bg-muted object-cover" : "h-auto w-full rounded-md bg-muted"}
                  onError={() => {
                    if (!image.path || resigned.current.has(image.id)) return;
                    resigned.current.add(image.id);
                    void signImage(image.path).then(({ url }) => url && pile.setImageUrl(card.id, image.id, url));
                  }}
                />
              )}
              {active && !image.pending && (
                <Button
                  type="button"
                  variant="secondary"
                  size="icon-xs"
                  aria-label="Remove image"
                  className="absolute end-1 top-1"
                  onClick={() => pile.removeImage(card.id, image)}
                >
                  <XIcon aria-hidden="true" />
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      {removedImages.map((image) => (
        <p key={image.id} className="flex items-center gap-2 text-xs text-muted-foreground">
          Image removed.
          <Button type="button" variant="link" size="xs" onClick={() => pile.undoRemoveImage(image.id)}>
            Undo
          </Button>
        </p>
      ))}

      {urls.length > 0 && (
        <ul className="flex flex-col gap-2">
          {urls.map((url) => (
            <li key={url}>
              <LinkCard url={url} preview={previews.get(url)} />
            </li>
          ))}
        </ul>
      )}

      {aside.map((words) => (
        <KeptAside
          key={words}
          what="This capture"
          onUse={() => {
            dropAside(card.id, words);
            change(words);
          }}
          onDrop={() => dropAside(card.id, words)}
        >
          {words}
        </KeptAside>
      ))}
      {refusal && (
        <p role="status" className="text-xs text-destructive text-pretty">
          {refusal}
        </p>
      )}

      {composer && (
        // The capture's one action, at its foot: on a phone, above the keyboard.
        <div className="flex items-center border-t pt-3">
          <Button type="button" variant="outline" size="tap" onClick={() => fileRef.current?.click()}>
            <ImageIcon aria-hidden="true" data-icon="inline-start" strokeWidth={1.5} />
            Add a photo
          </Button>
          <Input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              const files = imageFiles(event.target.files);
              event.target.value = "";
              if (files.length) addFiles(files);
              textRef.current?.focus();
            }}
          />
        </div>
      )}

      {active && !composer && (
        <FileControl offered={card.title.trim() || firstLine(body)} onFile={(kind, title) => pile.file(card.id, kind, title, flush)} />
      )}
    </div>
  );
}

/** A link in a capture: the page's site and title once read, the bare address until then. */
function LinkCard({ url, preview }: { url: string; preview?: LinkPreview }) {
  const address = new URL(url);
  const bare = `${address.hostname.replace(/^www\./, "")}${address.pathname === "/" ? "" : address.pathname}`;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-w-0 flex-col gap-step-1 rounded-lg border bg-background px-3 py-2 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="truncate text-xs text-muted-foreground">
        {preview?.siteName ?? address.hostname.replace(/^www\./, "")}
      </span>
      {/* Two lines kept from the start, so the title arriving moves nothing. */}
      <span className="line-clamp-2 h-10 text-sm font-medium break-words text-pretty">{preview?.title ?? bare}</span>
    </a>
  );
}
