"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

import { Highlight } from "@/components/brand/highlight";
import { curve, motionNow, onScreen, pace } from "@/lib/motion";

// Outside React, as the bar's status is: an essay is marked done from its own
// bar, from the list of essays and from the sidebar.
type Done = { id: string; travels: boolean };
let current: Done | null = null;
/** The last mark made on an essay, done or taken back up. */
let latest: object | null = null;
const listeners = new Set<() => void>();

function show(next: typeof current) {
  current = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Call it as an essay is marked done or taken back up, and what it hands back
 * once that is saved: a done that did not save, or was taken back before it
 * had, gets no moment.
 */
export function markedEssay(id: string, done: boolean): () => void {
  const mark = (latest = {});
  const travels = motionNow() === "travel";
  return () => {
    if (done && latest === mark && typeof Element.prototype.animate === "function") show({ id, travels });
  };
}

/** In the app's frame: the one big moment in Hone (decision 0065), when an atomic essay is done. */
export function DoneMoment() {
  const moment = useSyncExternalStore(subscribe, () => current, () => null);
  return moment && <Moment moment={moment} />;
}

/**
 * Hone says "Done", its own word on its own ground, and the logo's pass is
 * drawn behind it, once. Then it goes to the essay's bar, which has said Done
 * since the press, or fades where that essay is not open. Nothing under it stops: a press goes through it, and any
 * press, key or scroll sends it away. From the keyboard, or with motion turned
 * down, it comes and goes in place with the pass already there.
 */
function Moment({ moment }: { moment: Done }) {
  const card = useRef<HTMLParagraphElement>(null);
  const { travels } = moment;

  useEffect(() => {
    const word = card.current!;
    const quick = { duration: pace("pace"), easing: curve("land"), fill: "both" } as const;
    const moves = [word.animate([travels ? { opacity: 0, transform: "scale(0.96)" } : { opacity: 0 }, {}], quick)];
    const pass = word.querySelector("[data-pass]");
    if (travels && pass) {
      // Uncovered from its start to its end: the frame slides in as what is in it slides back, so the pass itself stays still.
      const drawn = { duration: pace("pace-pass"), delay: pace("pace"), easing: curve("travel"), fill: "both" } as const;
      moves.push(
        pass.animate([{ transform: "translateX(-100%)" }, { transform: "none" }], drawn),
        pass.firstElementChild!.animate([{ transform: "translateX(100%)" }, { transform: "none" }], drawn),
      );
    }

    let leaving = false;
    const leave = (early: boolean) => {
      if (leaving) return;
      leaving = true;
      const end: Keyframe = { opacity: 0 };
      const bar = travels && !early ? onScreen(`[data-done="${moment.id}"]`)?.getBoundingClientRect() : undefined;
      if (bar) {
        const at = word.getBoundingClientRect();
        const x = bar.left + bar.width / 2 - at.left - at.width / 2;
        const y = bar.top + bar.height / 2 - at.top - at.height / 2;
        end.transform = `translate(${x}px, ${y}px) scale(0.3)`;
      }
      const out = word.animate([{}, end], bar ? { ...quick, easing: curve("travel") } : quick);
      moves.push(out);
      out.onfinish = () => {
        if (current === moment) show(null);
      };
    };
    const away = () => leave(true);
    const timer = setTimeout(() => leave(false), pace("pace-moment"));
    const signs = ["pointerdown", "keydown", "wheel"] as const;
    for (const sign of signs) window.addEventListener(sign, away, { capture: true, passive: true });
    return () => {
      clearTimeout(timer);
      for (const sign of signs) window.removeEventListener(sign, away, { capture: true });
      for (const move of moves) move.cancel();
    };
  }, [moment, travels]);

  return (
    <div aria-hidden="true" data-done-moment="" className="pointer-events-none fixed inset-x-0 top-1/3 z-50 flex justify-center">
      <p ref={card} className="rounded-2xl bg-popover px-step-7 py-step-6 text-5xl font-semibold tracking-tight text-popover-foreground shadow-lg ring-1 ring-foreground/10">
        <Highlight>Done</Highlight>
      </p>
    </div>
  );
}
