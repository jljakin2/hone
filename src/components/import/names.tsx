"use client";

import { Children, useId, useState } from "react";

import { Button } from "@/components/ui/button";

const number = (n: number) => n.toLocaleString("en-GB");

/** Past this many, a list of names shows its first ones and a way to the rest. */
const namesShown = 20;

/** Names under the row that counts them: one line on what they are, then each with why. A long list opens in full when asked. */
export function Names({ hint, children, ...list }: { hint?: string; children: React.ReactNode } & React.ComponentProps<"ul">) {
  const [all, setAll] = useState(false);
  const items = Children.toArray(children);
  const shown = all ? items : items.slice(0, namesShown);
  return (
    <div className="flex flex-col gap-step-2">
      {hint && <p className="text-ui text-pretty text-muted-foreground">{hint}</p>}
      <ul {...list} className="flex flex-col text-ui">
        {shown}
      </ul>
      {items.length > shown.length && (
        <div>
          <Button variant="outline" size="sm" onClick={() => setAll(true)}>
            Show all {number(items.length)}
          </Button>
        </div>
      )}
    </div>
  );
}

/** One named file: its path in the vault, then what is said about it. Paths are long and unbroken, so they wrap anywhere. */
export function Name({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <li className="flex flex-col gap-step-1 border-t border-dashed py-step-2 first:border-t-0">
      <span className="font-mono text-caption wrap-anywhere">{name}</span>
      <span className="break-words text-muted-foreground">{children}</span>
    </li>
  );
}

/** A list of names that stands by itself on the page, under its own heading. */
export function Listing({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-step-2">
      <h3 id={id} className="text-ui font-medium text-balance">
        {title}
      </h3>
      <Names hint={hint} aria-labelledby={id}>
        {children}
      </Names>
    </div>
  );
}
