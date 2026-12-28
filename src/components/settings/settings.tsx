"use client";

import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { useId, useState, useSyncExternalStore, useTransition } from "react";

import { type IconName, KindIcon } from "@/components/shell/icons";
import { useMac } from "@/components/command-menu/keys";
import { keyGroups, RowKeys } from "@/components/command-menu/keys-panel";
import { ColourChoice, ResetColours } from "@/components/settings/colour-choice";
import { Button, buttonVariants } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { leave } from "@/lib/auth/leave";
import { cn } from "@/lib/utils";

const themes = [
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
  { value: "system", label: "System", icon: MonitorIcon },
] as const;

const never = () => () => {};

/** One part of the page: its name, then its rows, each under a hairline. No box. */
function Section({ title, icon, className, children }: { title: string; icon: IconName; className?: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn("flex flex-col", className)}>
      <h2 id={id} className="flex items-center gap-step-2 pb-step-2 text-body font-medium">
        <KindIcon name={icon} />
        {title}
      </h2>
      {children}
    </section>
  );
}

/** One setting: what it is, one line on what it does, and its control or its value at the right. */
function Row({ label, help, children }: { label: string; help: React.ReactNode; children: React.ReactNode }) {
  return (
    // On a phone the control sits under its words, at the same edge on every row.
    <div className="flex items-center justify-between gap-x-step-5 gap-y-step-2 border-t py-step-3 max-md:flex-col max-md:items-start">
      <div className="flex min-w-0 flex-1 flex-col gap-step-1">
        <span className="text-ui font-medium">{label}</span>
        <span className="text-ui text-pretty text-muted-foreground">{help}</span>
      </div>
      {children}
    </div>
  );
}

/** A fact the page shows and nothing here changes. */
function Value({ children }: { children: React.ReactNode }) {
  return <span className="min-w-0 shrink-0 text-ui wrap-anywhere text-muted-foreground max-md:shrink">{children}</span>;
}

/** One group of keys: what each does at the left, its keys at the right. */
function KeyGroup({ heading, rows, marks }: ReturnType<typeof keyGroups>[number]) {
  return (
    <section aria-label={heading} className="flex flex-col border-t py-step-3">
      <h3 className="pb-step-1 text-caption text-muted-foreground">{heading}</h3>
      <dl className="flex flex-col">
        {rows.map((row) => (
          <div key={row.label + row.keys.join()} className="flex min-h-control items-center justify-between gap-step-4">
            <dt className="min-w-0 text-ui text-pretty">{row.label}</dt>
            <dd className="flex shrink-0 items-center gap-step-2">
              <RowKeys row={row} marks={marks} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * Settings (decision 0049): everything about the account, this device and the
 * vault that was spread over the workspace menu, on one page in the document
 * column. Each row says what it is and what it does, with its control at the
 * right. Only what exists is here: nothing on this page is a setting that
 * does nothing.
 */
export function Settings({ email, workspaceName, user }: { email: string; workspaceName: string; user: string }) {
  const { theme, setTheme } = useTheme();
  // The server cannot know the theme kept on this device: the choice is marked once the page is in the browser.
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  // In a transition, so a failure reaches the error page instead of vanishing.
  const [signingOut, startSignOut] = useTransition();
  const mac = useMac();
  const themeId = useId();
  const [first, ...rest] = keyGroups(mac);
  const [allKeys, setAllKeys] = useState(false);

  return (
    <div className="flex flex-col gap-step-7 pb-step-7">
      <Section title="Account" icon="account">
        <Row label="Email" help="The account signed in on this device.">
          <Value>{email}</Value>
        </Row>
        <Row label="Workspace" help="Everything you collect and write belongs to it.">
          <Value>{workspaceName}</Value>
        </Row>
        <Row label="Sign out" help="Nothing is deleted. Words not saved yet stay on this device for you.">
          <Button variant="outline" size="tap" disabled={signingOut} onClick={() => startSignOut(leave)}>
            Sign out
          </Button>
        </Row>
      </Section>

      <Section title="Appearance" icon="appearance">
        <Row
          label="Theme"
          help="Light, dark, or whichever this device is set to. Kept on this device."
        >
          <span id={themeId} className="sr-only">
            Theme
          </span>
          <div role="group" aria-labelledby={themeId} className="flex gap-0.5 rounded-lg bg-muted p-0.5">
            {themes.map(({ value, label, icon: Icon }) => (
              <Button
                key={value}
                variant="segment"
                size="tap"
                aria-pressed={inBrowser && theme === value}
                onClick={() => setTheme(value)}
                className="md:h-7"
              >
                <Icon aria-hidden="true" data-icon="inline-start" strokeWidth={1.5} />
                {label}
              </Button>
            ))}
          </div>
        </Row>
      </Section>

      <Section title="Graph colours" icon="graph colours">
        <Row label="Source" help="A square on the graph.">
          <ColourChoice of="source" label="Source" user={user} />
        </Row>
        <Row label="Primitive" help="A dot. Each kind has a colour of its own, or all of them share one.">
          <ColourChoice of="primitive" label="Primitive" user={user} />
        </Row>
        <Row label="Atomic Essay" help="A hexagon.">
          <ColourChoice of="essay" label="Atomic Essay" user={user} />
        </Row>
        <Row label="Hone’s own colours" help="Your colours are kept for you on this device, as the theme is.">
          <ResetColours user={user} />
        </Row>
      </Section>

      <Section title="Vault" icon="vault">
        <Row
          label="Import a vault"
          help="Bring in a folder of Markdown notes, such as an Obsidian vault, with its tags, links and images."
        >
          <Link href="/import" aria-label="Import a vault" className={cn(buttonVariants({ variant: "outline", size: "tap" }))}>
            Import
          </Link>
        </Row>
        <Row
          label="Export a vault"
          help="Take your sources, primitives and captures out as a folder of Markdown files, written the way Obsidian writes them."
        >
          <Link href="/export" aria-label="Export a vault" className={cn(buttonVariants({ variant: "outline", size: "tap" }))}>
            Export
          </Link>
        </Row>
      </Section>

      {/* A phone has no keys. The keys that work anywhere show; the writing keys are one press away. */}
      <Section title="Keyboard shortcuts" icon="keyboard shortcuts" className="[@media(hover:none)_and_(pointer:coarse)]:hidden">
        <KeyGroup {...first} />
        <Collapsible open={allKeys} onOpenChange={setAllKeys}>
          <CollapsibleContent>
            {rest.map((group) => (
              <KeyGroup key={group.heading} {...group} />
            ))}
          </CollapsibleContent>
          <div className="border-t pt-step-3">
            <CollapsibleTrigger render={<Button variant="outline" />}>
              {allKeys ? "Show fewer shortcuts" : "Show all shortcuts"}
            </CollapsibleTrigger>
          </div>
        </Collapsible>
      </Section>
    </div>
  );
}
