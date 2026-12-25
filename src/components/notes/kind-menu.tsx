"use client";

import { LayerMark } from "@/components/graph/shape";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Layer } from "@/lib/graph/graph";
import { isKind, kindLabels, primitiveKinds, type Kind } from "@/lib/notes/kinds";

/** A kind's mark, as the graph draws it: a dot in its colour, a square for a source, a hexagon for an atomic essay. */
export const layerOfKind = (kind: Kind): Layer => (kind === "atomic_essay" ? "essay" : kind);

/**
 * What kind of thing this is, with its mark: the five kinds of primitive,
 * and under a line of its own an atomic essay, which is the writer's own
 * thinking and moves to another section.
 */
export function KindMenu({ kind, onChange }: { kind: Kind; onChange: (kind: Kind) => void }) {
  const pick = (value: unknown) => {
    if (isKind(value) && value !== kind) onChange(value);
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="muted" size="inline" aria-label={`Kind: ${kindLabels[kind]}`} className="-mx-1.5" />}>
        <LayerMark layer={layerOfKind(kind)} className="-mx-0.5 size-4" />
        {kindLabels[kind]}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" alignOffset={-6} className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Primitive</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={kind} onValueChange={pick}>
            {primitiveKinds.map((one) => (
              <DropdownMenuRadioItem key={one} value={one} closeOnClick>
                <LayerMark layer={one} className="size-4" />
                {kindLabels[one]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Your own thinking</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={kind} onValueChange={pick}>
            <DropdownMenuRadioItem value="atomic_essay" closeOnClick>
              <LayerMark layer="essay" className="size-4" />
              {kindLabels.atomic_essay}
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
