"use client";

import { ShuffleIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";

import { drawAgain, readShown } from "./actions";
import type { Memory } from "./memories";
import { MemoryCards, type MenuNeeds } from "./memory-cards";
import { Section } from "./section";

/**
 * A few of the writer's primitives (`of` how many) at random, as cards, and a button for others. The ones
 * shown stay until the others have come, in the same places. The page draws
 * others each time it is read, as after a tag is put on one here: those shown
 * then stay too, read again, and one drawn since fills the place of any gone.
 */
export function Drawn({ first, of, ...menu }: { first: Memory[]; of: number } & MenuNeeds) {
  const [memories, setMemories] = useState(first);
  const [failed, setFailed] = useState(false);
  const [drawing, startDrawing] = useTransition();
  const shown = useRef(first);
  const drawn = useRef(first);
  // How often others have been drawn: a reading of ones since replaced is not shown.
  const draws = useRef(0);

  function show(next: Memory[]) {
    shown.current = next;
    setMemories(next);
  }

  useEffect(() => {
    if (drawn.current === first) return;
    drawn.current = first;
    const at = draws.current;
    readShown(shown.current.map(({ id }) => id)).then(
      (still) => {
        if (draws.current !== at) return;
        const others = first.filter(({ id }) => !still.some((one) => one.id === id));
        show([...still, ...others].slice(0, first.length));
      },
      () => undefined,
    );
  }, [first]);

  function draw() {
    if (drawing) return;
    startDrawing(async () => {
      try {
        const next = await drawAgain(shown.current.map(({ id }) => id));
        draws.current += 1;
        show(next);
        setFailed(false);
      } catch {
        setFailed(true);
      }
    });
  }

  const sections = useMemo(() => [{ id: "home-drawn", items: memories }], [memories]);
  return (
    <Section
      id="home-random"
      title="From your primitives"
      icon="primitive"
      count={of}
      end={
        of > first.length && (
          <>
            <span role="status" className="text-caption text-muted-foreground">
              {failed && "Could not load"}
            </span>
            <Button type="button" variant="muted" size="line" aria-disabled={drawing} onClick={draw} className="-me-step-2">
              <ShuffleIcon aria-hidden="true" data-icon="inline-start" />
              Shuffle
            </Button>
          </>
        )
      }
    >
      <MemoryCards label="From your primitives" sections={sections} {...menu} />
    </Section>
  );
}
