"use client";

import { useId, useState } from "react";
import { MenuIcon, SearchIcon, SquarePenIcon } from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { sampleWorkspace } from "@/lib/sample-notes";
import { cn } from "@/lib/utils";

import { NotePanes } from "./note-panes";
import { currentSection, sections } from "./sections";
import { useOpenNote } from "./use-open-note";

/** Option A: a full sidebar beside the list and the open note, as in Linear. */
export function ShellA() {
  const { note, view, open, back } = useOpenNote();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div data-testid="shell-a" data-view={view} className="flex h-dvh flex-col md:flex-row">
      <aside
        data-testid="shell-a-sidebar"
        aria-label="Sidebar"
        className="hidden w-72 shrink-0 flex-col border-e bg-sidebar text-sidebar-foreground md:flex"
      >
        <Sidebar />
      </aside>

      <header className="flex h-12 shrink-0 items-center gap-2 border-b px-2 md:hidden">
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger
            render={
              <Button variant="ghost" size="icon-lg" className="size-11" aria-label="Open menu" />
            }
          >
            <MenuIcon />
          </SheetTrigger>
          <SheetContent side="left" className="gap-0">
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <div className="min-h-0 flex-1 pt-12">
              <Sidebar onNavigate={() => setMenuOpen(false)} />
            </div>
          </SheetContent>
        </Sheet>
        <span className="text-sm font-medium">Notecards</span>
      </header>

      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <NotePanes note={note} view={view} onOpen={open} onBack={back} />
      </main>
    </div>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const [owner] = sampleWorkspace.members;
  const membersId = useId();

  return (
    <div className="flex h-full flex-col gap-6 p-2">
      <div className="flex items-center gap-1">
        <Button variant="ghost" className="min-w-0 flex-1 justify-start gap-2">
          <Avatar size="sm">
            <AvatarFallback>{sampleWorkspace.name[0]}</AvatarFallback>
          </Avatar>
          <span className="truncate">{sampleWorkspace.name}</span>
        </Button>
        <Button variant="ghost" size="icon" className="size-11 md:size-8" aria-label="Search">
          <SearchIcon />
        </Button>
        <Button variant="ghost" size="icon" className="size-11 md:size-8" aria-label="New note">
          <SquarePenIcon />
        </Button>
      </div>

      <nav aria-label="Sections">
        <ul className="flex flex-col gap-px">
          {sections.map(({ id, label, icon: Icon }) => {
            const isCurrent = id === currentSection;
            return (
              <li key={id}>
                <a
                  href={`#${id}`}
                  aria-current={isCurrent ? "page" : undefined}
                  onClick={onNavigate}
                  className={cn(
                    "flex h-8 items-center gap-2 rounded-md px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 hover:bg-sidebar-accent",
                    isCurrent && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
                  )}
                >
                  <Icon aria-hidden="true" strokeWidth={1.5} className="size-4 text-muted-foreground" />
                  {label}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>

      <section aria-labelledby={membersId} className="mt-auto flex flex-col gap-1">
        <h2 id={membersId} className="px-2 text-xs font-medium text-muted-foreground">
          Members
        </h2>
        <ul className="flex flex-col gap-px">
          <li className="flex h-8 items-center gap-2 px-2 text-sm">
            <Avatar size="sm">
              <AvatarFallback>{owner.initials}</AvatarFallback>
            </Avatar>
            {owner.name}
          </li>
          <li className="flex h-8 items-center gap-2 px-2 text-sm text-muted-foreground">
            <span
              aria-hidden="true"
              className="size-6 shrink-0 rounded-full border border-dashed border-muted-foreground/50"
            />
            Room for a second member
          </li>
        </ul>
      </section>
    </div>
  );
}
