"use client";

import { iconName, KindIcon } from "@/components/shell/icons";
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
import { isKind, kindLabels, primitiveKinds, type Kind } from "@/lib/notes/kinds";

/**
 * What kind of thing this is: the five kinds of primitive,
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
        <KindIcon name={iconName(kind)} className="size-3.5" />
        {kindLabels[kind]}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" alignOffset={-6} className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Primitive</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={kind} onValueChange={pick}>
            {primitiveKinds.map((one) => (
              <DropdownMenuRadioItem key={one} value={one} closeOnClick>
                <KindIcon name={one} />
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
              <KindIcon name="atomic essay" />
              {kindLabels.atomic_essay}
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
