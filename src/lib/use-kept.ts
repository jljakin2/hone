"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import type { keptStore } from "@/lib/kept-store";
import { saveBeforeLeaving } from "@/lib/save-before-leaving";

type Store<T extends object> = ReturnType<typeof keptStore<T>>;

/**
 * One thing the writer types, saved without a save step through a kept store
 * (lib/kept-store.ts). Every change is kept in this browser at once and sent
 * a moment after typing stops. Words this browser kept on an earlier visit
 * are put back and sent. If the server's copy changed somewhere else
 * meanwhile, it is the one shown, and this device's words come back in
 * `aside` for the writer to use or let go.
 */
export function useKept<T extends object>(store: Store<T>, id: string, loaded: T, delay: number) {
  const [value, setValue] = useState(loaded);
  const [aside, setAside] = useState<T[]>([]);
  const latest = useRef(loaded);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const refusal = useSyncExternalStore(
    store.onRetrying,
    () => store.refusalOf(id) ?? null,
    () => null,
  );

  function send() {
    clearTimeout(timer.current);
    timer.current = undefined;
    return store.save(id, latest.current);
  }

  /** Sends a change still waiting on the typing pause, now. */
  function flush() {
    if (timer.current) void send();
  }

  function change(next: T, now = false) {
    latest.current = next;
    setValue(next);
    store.keep(id, next);
    clearTimeout(timer.current);
    if (now) void send();
    else timer.current = setTimeout(send, delay);
  }

  /** Puts words that were set aside back in place of the saved copy, which they replace. */
  function takeAside(words: T, as: T = words) {
    store.dropAside(id, words);
    setAside(store.asideOf(id));
    change(as, true);
  }

  /** Lets words that were set aside go: the saved copy stays as it is. */
  function dropAside(words: T) {
    store.dropAside(id, words);
    setAside(store.asideOf(id));
  }

  useEffect(() => {
    const show = (words: T) => {
      latest.current = words;
      setValue(words);
    };
    const opened = store.open(id, latest.current);
    if (opened.kept) {
      show(opened.kept);
      // Words the server has are only shown; those it refused for good wait for the writer to change them.
      if (!opened.landed && !store.refusalOf(id)) void store.save(id, opened.kept);
    }
    setAside(opened.aside);
    const stopAside = store.onAside(id, (current) => {
      clearTimeout(timer.current);
      timer.current = undefined;
      if (current) show(current);
      setAside(store.asideOf(id));
    });

    // A change still waiting goes now if the page is left, hidden or closed.
    const leave = () => {
      if (timer.current) void send();
    };
    const onHidden = () => {
      if (document.visibilityState === "hidden") leave();
    };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", onHidden);
    // Back or forward by key waits for the words to reach the server, and stays if they do not.
    const stopSaving = saveBeforeLeaving(async () => {
      leave();
      return !(await store.whenSaved(id))?.error;
    });
    return () => {
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", onHidden);
      stopSaving();
      stopAside();
      leave();
    };
    // `send` reads only refs, the store and the id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, id]);

  return { value, change, flush, aside, takeAside, dropAside, refusal };
}
