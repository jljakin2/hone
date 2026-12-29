"use client";

import { ChevronDownIcon } from "lucide-react";
import { useId } from "react";

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Kbd, KbdGroup } from "@/components/ui/kbd";

import type { Device } from "./device";

// How to find the vault, written into the import page. Every Obsidian label
// here is checked against Obsidian's help; see docs/decisions/0018.

const icloudFolder = "~/Library/Mobile Documents/iCloud~md~obsidian/Documents";

const steps = "flex list-decimal flex-col gap-step-2 ps-step-5 text-sm text-pretty marker:text-muted-foreground";

function Keys({ keys }: { keys: string[] }) {
  return (
    <KbdGroup>
      {keys.map((key, index) => (
        <span key={key} className="contents">
          {index > 0 && " "}
          <Kbd>{key}</Kbd>
        </span>
      ))}
    </KbdGroup>
  );
}

// The server cannot see the writer's computer, so it draws both names of the
// menu item; this, run as the page is parsed, leaves the one for this computer
// before anything is painted. The line is then as long as it will stay, and
// does not rewrap when the page wakes up. It reads the computer as osOf does.
const keepOwnName = `(function (both) {
  var mac = /Macintosh/.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1);
  both.querySelector(mac ? "[data-os=other]" : "[data-os=mac]").hidden = true;
  both.querySelector("[data-os=or]").hidden = true;
})(document.currentScript.parentElement);`;

function revealItem(os: Device["os"] | undefined) {
  if (os === "mac") return <strong className="font-medium">Reveal in Finder</strong>;
  if (os) return <strong className="font-medium">Show in system explorer</strong>;
  return (
    <span>
      <strong data-os="mac" suppressHydrationWarning className="font-medium">
        Reveal in Finder
      </strong>
      <span data-os="or" suppressHydrationWarning>
        {" or "}
      </span>
      <strong data-os="other" suppressHydrationWarning className="font-medium">
        Show in system explorer
      </strong>
      <script dangerouslySetInnerHTML={{ __html: keepOwnName }} />
    </span>
  );
}

/** The fastest way in, always in view. */
export function QuickSteps({ device }: { device: Device | null }) {
  if (device?.phone) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm text-pretty">A computer is the surest way to bring in a vault.</p>
        <ol aria-label="The fastest way in" className={steps}>
          <li>
            Press <strong className="font-medium">Choose a folder</strong>.
          </li>
          <li>
            Pick the folder with your vault’s name.
            {device.os === "ios" && (
              <>
                {" "}
                A vault synced with iCloud is in <strong className="font-medium">iCloud Drive → Obsidian</strong>.
              </>
            )}
          </li>
        </ol>
      </div>
    );
  }
  return (
    <ol aria-label="The fastest way in" className={steps}>
      <li>In Obsidian, right-click any file and choose {revealItem(device?.os)}.</li>
      <li>
        Drag your vault folder onto this page, or press <strong className="font-medium">Choose a folder</strong> and
        pick it. <span className="text-muted-foreground">It has your vault’s name, shown at the bottom left of Obsidian.</span>
      </li>
    </ol>
  );
}

/** On a phone whose browser cannot pick a folder: no picker that would pick nothing. */
export function NeedsAComputer() {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-dashed px-step-5 py-step-7 text-center">
      <p className="text-sm font-medium text-balance">Bringing in a vault needs a computer.</p>
      <p className="text-sm text-muted-foreground text-pretty">
        This browser can’t pick a folder. Open Hone on your computer and come back to this page.
      </p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{title}</h3>
      <ol className={steps}>{children}</ol>
    </div>
  );
}

const fromObsidian = (
  <Section key="obsidian" title="From inside Obsidian">
    <li>
      Right-click any file in the file list, choose <strong className="font-medium">Copy path</strong>, then the one
      from the system root.
    </li>
    <li>
      Paste it anywhere. The vault is the part up to and including your vault’s name, which Obsidian shows in the{" "}
      <strong className="font-medium">Vault profile</strong> at the bottom left.
    </li>
  </Section>
);

const onAMac = (
  <Section key="mac" title="On a Mac">
    <li>
      Press <strong className="font-medium">Choose a folder</strong>.
    </li>
    <li>
      Press <Keys keys={["⌘", "Shift", "G"]} />, paste the vault’s path, and press <Kbd>Return</Kbd>.
    </li>
    <li>Pick the vault folder and confirm.</li>
  </Section>
);

const onWindows = (
  <Section key="windows" title="On Windows">
    <li>
      Press <strong className="font-medium">Choose a folder</strong>.
    </li>
    <li>
      Click the address bar at the top of the window, paste the vault’s path, and press <Kbd>Enter</Kbd>.
    </li>
    <li>Pick the vault folder and confirm.</li>
  </Section>
);

const inICloud = (
  <Section key="icloud" title="Synced with iCloud">
    <li>
      Press <strong className="font-medium">Choose a folder</strong>, then go to{" "}
      <strong className="font-medium">iCloud Drive → Obsidian</strong> in the sidebar and pick your vault.
    </li>
    <li>
      On disk that folder is hidden. To go straight there, press <Keys keys={["⌘", "Shift", "G"]} /> in the picker and
      paste <code className="font-mono text-xs break-words">{icloudFolder}</code>.
    </li>
    <li>
      If files are missing, right-click the Obsidian folder in iCloud Drive, choose{" "}
      <strong className="font-medium">Keep Downloaded</strong> (macOS 15 and later), then pick the vault again.
    </li>
  </Section>
);

/** Exact steps, opened in place. The writer's own computer comes first. */
export function WhereIsMyVault({ device }: { device: Device | null }) {
  const triggerId = useId();
  const computers = device?.os === "windows" ? [onWindows, onAMac] : [onAMac, onWindows];

  return (
    <Collapsible className="flex flex-col gap-3">
      <CollapsibleTrigger
        id={triggerId}
        render={<Button variant="ghost" size="sm" className="group/trigger -ms-2.5 self-start" />}
      >
        Where is my vault?
        <ChevronDownIcon
          data-icon="inline-end"
          aria-hidden="true"
          className="transition-transform group-aria-expanded/trigger:rotate-180 motion-reduce:transition-none"
        />
      </CollapsibleTrigger>
      <CollapsibleContent role="region" aria-labelledby={triggerId} className="flex flex-col gap-step-5 pb-step-1">
        {fromObsidian}
        {computers}
        {inICloud}
      </CollapsibleContent>
    </Collapsible>
  );
}
