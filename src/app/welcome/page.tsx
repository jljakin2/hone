import type { Metadata } from "next";
import Link from "next/link";

import { Highlight } from "@/components/brand/highlight";
import { Logo } from "@/components/brand/logo";
import { buttonVariants } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";

// Shown at the home address to anyone not signed in (src/lib/supabase/proxy.ts).
// It reads nothing from any workspace.
export const metadata: Metadata = { title: "Hone: do your own thinking" };

const nevers = [
  {
    rule: "It never writes a sentence for you.",
    why: "Every word in an atomic essay is yours. That is how you get better at writing.",
  },
  {
    rule: "It never rewrites yours.",
    why: "When a sentence is weak, you write the second try and keep the better one.",
  },
  {
    rule: "It never picks your claim or your outline.",
    why: "Deciding what an atomic essay says, and in what order, is the thinking.",
  },
  {
    rule: "It never adds a primitive or a link on its own.",
    why: "You decide what connects. What you collect stays the shape of your mind.",
  },
];

const steps = [
  {
    name: "Ideas",
    text: "Make a first guess at what the atomic essay says, then jot down loose ideas in any order.",
  },
  {
    name: "Gather",
    text: "Pick what could help from your primitives: by tag, by title, or by walking from one to the next.",
  },
  {
    name: "Arrange",
    text: "Drag your ideas and primitives around a whiteboard. Draw arrows between them until the order holds.",
  },
  {
    name: "Write",
    text: "Write on a plain page. Put the cursor in a sentence to try it a second way, and keep the better one.",
  },
];

const joinClasses = buttonVariants({ size: "tap", className: "md:h-10 md:px-4 md:text-base" });

export default function WelcomePage() {
  return (
    // data-landing tells the early N key there is no capture here.
    <div data-landing className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-5 py-4 md:px-8 md:py-6">
        <Link href="/" aria-label="Hone" className="rounded-sm">
          <Logo variant="wordmark" className="h-6 md:h-7" />
        </Link>
        <nav className="flex items-center gap-1 md:gap-3">
          <Link href="/sign-in" className={buttonVariants({ variant: "ghost", size: "tap" })}>
            Sign in
          </Link>
          <Link href="/sign-up" className={buttonVariants({ size: "tap", className: "max-sm:hidden" })}>
            Join the rebellion
          </Link>
        </nav>
      </header>

      <main className="flex-1">
        <section className="mx-auto flex max-w-3xl flex-col gap-6 px-5 pt-12 pb-20 md:items-center md:px-8 md:pt-24 md:pb-28 md:text-center">
          <h1 className="font-brand text-5xl leading-[1.05] font-normal tracking-tight text-balance md:text-7xl">
            Do your <Highlight>own</Highlight> thinking.
          </h1>
          <p className="max-w-xl text-lg text-muted-foreground text-pretty md:text-xl">
            Hone keeps the ideas you collect and walks you from a first guess to a finished atomic
            essay. It never writes a word for you.
          </p>
          <Link href="/sign-up" className={joinClasses}>
            Join the rebellion
          </Link>
        </section>

        <section aria-labelledby="against" className="mx-auto max-w-5xl px-5 pb-20 md:px-8 md:pb-28">
          <h2 id="against" className="max-w-2xl font-brand text-3xl leading-tight text-balance md:text-4xl">
            Thinking is getting rare. Hone is for people who keep doing it.
          </h2>
          <p className="mt-4 max-w-2xl text-muted-foreground text-pretty">
            Tools that write for you make it easy to stop thinking. Hone helps you think, and
            leaves the writing to you.
          </p>
          <dl className="mt-10 border-t">
            {nevers.map(({ rule, why }) => (
              <div key={rule} className="grid gap-1 border-b py-5 md:grid-cols-2 md:gap-8">
                <dt className="font-medium">{rule}</dt>
                <dd className="text-muted-foreground text-pretty">{why}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="steps" className="mx-auto max-w-5xl px-5 pb-20 md:px-8 md:pb-28">
          <h2 id="steps" className="font-brand text-3xl leading-tight text-balance md:text-4xl">
            One atomic essay, four steps
          </h2>
          <p className="mt-4 max-w-2xl text-muted-foreground text-pretty">
            You collect primitives as you go, each a single idea, question, quote, story or
            experiment, and tie them to each other. When you write, you take one atomic essay, about
            the size of an index card, through four steps, and move between them whenever you like.
          </p>
          <ol className="mt-10 grid gap-x-8 gap-y-8 border-t pt-8 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(({ name, text }, index) => (
              <li key={name} className="flex flex-col gap-2">
                <span className="text-sm text-muted-foreground tabular-nums">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h3 className="font-medium">{name}</h3>
                <p className="text-muted-foreground text-pretty">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mx-auto flex max-w-3xl flex-col gap-5 px-5 pb-24 md:items-center md:px-8 md:pb-32 md:text-center">
          <h2 className="font-brand text-4xl leading-tight md:text-5xl">Join the rebellion.</h2>
          <Link href="/sign-up" className={joinClasses}>
            Join the rebellion
          </Link>
          <p className="text-sm text-muted-foreground text-pretty">
            Have an account?{" "}
            <Link href="/sign-in" className="font-medium text-foreground hover:underline">
              Sign in
            </Link>
          </p>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-5xl px-5 pb-8 md:px-8">
        <Separator />
        <div className="flex flex-col gap-4 pt-8 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-col gap-3">
            <Logo variant="wordmark" className="h-8 self-start" />
            <p className="max-w-xs text-sm text-muted-foreground text-pretty">
              A writing tool that makes you think. It never writes for you.
            </p>
          </div>
          <p className="text-sm text-muted-foreground text-pretty">© 2026 Hone. Open source, MIT licence.</p>
        </div>
      </footer>
    </div>
  );
}
