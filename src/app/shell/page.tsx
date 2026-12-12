import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { shellOptions, type ShellOption } from "@/components/shell/references";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "App shell options · Hone" };

// Each frame loads the real route at a real viewport width, then is shrunk to
// fit beside the references. The scale is stated on the page.
const frames = [
  { width: "desktop", size: { w: 1280, h: 800 }, scale: 0.5, box: "h-[400px] w-[640px]", fit: "scale-50" },
  { width: "phone", size: { w: 390, h: 844 }, scale: 0.7, box: "h-[591px] w-[273px]", fit: "scale-70" },
] as const;

export default function ShellComparison() {
  return (
    <main className="mx-auto flex w-full max-w-[96rem] flex-col gap-12 px-4 py-10 md:px-8">
      <header className="flex max-w-prose flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">App shell options</h1>
        <p className="text-muted-foreground text-pretty">
          Two frames for every screen, each holding the same sample notes. Each is shown at
          desktop and phone width beside the Mobbin screens it was judged against.
        </p>
      </header>
      {shellOptions.map((option, index) => (
        <div key={option.letter} className="flex flex-col gap-12">
          {index > 0 ? <Separator /> : null}
          <OptionSection option={option} />
        </div>
      ))}
    </main>
  );
}

function OptionSection({ option }: { option: ShellOption }) {
  const headingId = `option-${option.letter}`;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex max-w-prose flex-col gap-2">
          <h2 id={headingId} className="text-xl font-semibold tracking-tight">
            Option {option.letter}: {option.name}
          </h2>
          <p className="text-muted-foreground text-pretty">{option.summary}</p>
        </div>
        <Link href={option.href} className={buttonVariants({ variant: "outline" })}>
          Open option {option.letter} full size
        </Link>
      </div>

      <div className="flex flex-wrap items-start gap-6">
        {frames.map((frame) => (
          <figure key={frame.width} className="flex max-w-full flex-col gap-2 overflow-x-auto">
            <div className={cn(frame.box, "shrink-0 overflow-hidden rounded-lg border")}>
              <iframe
                src={option.href}
                title={`Option ${option.letter} at ${frame.width} width`}
                width={frame.size.w}
                height={frame.size.h}
                className={cn(frame.fit, "origin-top-left")}
              />
            </div>
            <figcaption className="text-xs text-muted-foreground">
              {frame.width === "desktop" ? "Desktop" : "Phone"}, {frame.size.w} px wide, shown at{" "}
              {frame.scale * 100}%
            </figcaption>
          </figure>
        ))}

        <div className="flex min-w-72 flex-1 flex-col gap-3">
          <h3 id={`${headingId}-refs`} className="text-sm font-medium">
            Mobbin references
          </h3>
          <ul aria-labelledby={`${headingId}-refs`} className="flex flex-col gap-4">
            {option.references.map((ref) => (
              <li key={ref.url} className="flex flex-col gap-1">
                <a
                  href={ref.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm font-medium underline underline-offset-4 hover:text-muted-foreground"
                >
                  {ref.app}: {ref.screen}
                </a>
                <p data-testid="taken" className="text-sm text-muted-foreground text-pretty">
                  {ref.taken}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
