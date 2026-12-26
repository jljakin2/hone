"use client";

import { ShuffleIcon } from "lucide-react";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";

import { drawAgain } from "./actions";
import type { Memory } from "./memories";
import { MemoryCard } from "./memory-card";
import { Section } from "./section";

/** A few primitives at random, and a button for others. The ones shown stay until the others have come, in the same places. */
export function Drawn({ first, more }: { first: Memory[]; more: boolean }) {
  const [memories, setMemories] = useState(first);
  const [failed, setFailed] = useState(false);
  const [drawing, startDrawing] = useTransition();

  function draw() {
    if (drawing) return;
    startDrawing(async () => {
      try {
        const next = await drawAgain(memories.map(({ id }) => id));
        setMemories(next);
        setFailed(false);
      } catch {
        setFailed(true);
      }
    });
  }

  return (
    <Section
      id="home-random"
      title="From your primitives"
      end={
        more && (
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
      {memories.map((memory) => (
        <MemoryCard key={memory.id} memory={memory} held />
      ))}
    </Section>
  );
}
