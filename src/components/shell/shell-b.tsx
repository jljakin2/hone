"use client";

import { SearchIcon, SquarePenIcon } from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { sampleWorkspace } from "@/lib/sample-notes";
import { cn } from "@/lib/utils";

import { NotePanes } from "./note-panes";
import { currentSection, sections } from "./sections";
import { useOpenNote } from "./use-open-note";

/**
 * Option B: a narrow icon rail and a command bar, leaving the most room for
 * the work. On a phone the rail becomes a tab bar, as in Linear Mobile.
 */
export function ShellB() {
  const { note, view, open, back } = useOpenNote();

  return (
    <TooltipProvider>
      <div data-testid="shell-b" data-view={view} className="flex h-dvh flex-col md:flex-row">
        <Rail />

        <header
          data-testid="shell-b-phone-header"
          className="flex h-12 shrink-0 items-center gap-2 border-b ps-3 pe-1 md:hidden"
        >
          <Avatar size="sm">
            <AvatarFallback>{sampleWorkspace.name[0]}</AvatarFallback>
          </Avatar>
          <span className="truncate text-sm font-medium">{sampleWorkspace.name}</span>
          <Members className="ms-auto flex-row" />
          <Button variant="ghost" size="icon-lg" className="size-11" aria-label="New note">
            <SquarePenIcon />
          </Button>
        </header>

        <main className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div
            data-testid="shell-b-command-bar"
            className="hidden h-12 shrink-0 items-center gap-2 border-b px-3 md:flex"
          >
            <Button variant="outline" className="w-full max-w-md justify-start">
              <span className="contents text-muted-foreground">
                <SearchIcon data-icon="inline-start" />
                Search or run a command
              </span>
            </Button>
            <Button variant="ghost" className="ms-auto">
              <SquarePenIcon data-icon="inline-start" />
              New note
            </Button>
          </div>
          <NotePanes note={note} view={view} onOpen={open} onBack={back} />
        </main>

        <TabBar />
      </div>
    </TooltipProvider>
  );
}

function Rail() {
  return (
    <div
      data-testid="shell-b-rail"
      className="hidden w-14 shrink-0 flex-col items-center gap-4 border-e bg-sidebar py-2 text-sidebar-foreground md:flex"
    >
      <RailTip label={sampleWorkspace.name}>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon-lg"
              aria-label={`Workspace: ${sampleWorkspace.name}`}
            />
          }
        >
          <Avatar size="sm">
            <AvatarFallback>{sampleWorkspace.name[0]}</AvatarFallback>
          </Avatar>
        </TooltipTrigger>
      </RailTip>

      <nav aria-label="Sections">
        <ul className="flex flex-col gap-1">
          {sections.map(({ id, label, icon: Icon }) => {
            const isCurrent = id === currentSection;
            return (
              <li key={id}>
                <RailTip label={label}>
                  <TooltipTrigger
                    render={
                      <a
                        href={`#${id}`}
                        aria-label={label}
                        aria-current={isCurrent ? "page" : undefined}
                        className={cn(
                          "flex size-9 items-center justify-center rounded-md text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 hover:bg-sidebar-accent",
                          isCurrent && "bg-sidebar-accent text-sidebar-accent-foreground",
                        )}
                      />
                    }
                  >
                    <Icon aria-hidden="true" className="size-4" />
                  </TooltipTrigger>
                </RailTip>
              </li>
            );
          })}
        </ul>
      </nav>

      <Members className="mt-auto flex-col" />
    </div>
  );
}

function RailTip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      {children}
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

/** One member today, and the place a second one takes when they join. */
function Members({ className }: { className?: string }) {
  const [owner] = sampleWorkspace.members;

  return (
    <div role="group" aria-label="Members" className={cn("flex items-center gap-1.5", className)}>
      <Avatar size="sm" role="img" aria-label={owner.name}>
        <AvatarFallback aria-hidden="true">{owner.initials}</AvatarFallback>
      </Avatar>
      <span
        role="img"
        aria-label="Room for a second member"
        title="Room for a second member"
        className="size-6 shrink-0 rounded-full border border-dashed border-muted-foreground/50"
      />
    </div>
  );
}

function TabBar() {
  return (
    <div
      data-testid="shell-b-tab-bar"
      className="flex shrink-0 items-center gap-2 border-t px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] md:hidden"
    >
      <nav aria-label="Sections" className="flex-1">
        <ul className="flex">
          {sections.map(({ id, label, icon: Icon }) => {
            const isCurrent = id === currentSection;
            return (
              <li key={id} className="flex-1">
                <a
                  href={`#${id}`}
                  aria-current={isCurrent ? "page" : undefined}
                  className={cn(
                    "flex h-12 flex-col items-center justify-center gap-0.5 rounded-md text-xs text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    isCurrent && "font-medium text-foreground",
                  )}
                >
                  <Icon aria-hidden="true" strokeWidth={1.5} className="size-5" />
                  {label}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
      <Button variant="outline" size="icon-lg" className="size-11" aria-label="Search">
        <SearchIcon />
      </Button>
    </div>
  );
}
