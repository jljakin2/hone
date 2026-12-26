"use client";

import Link from "next/link";
import { LoaderCircleIcon } from "lucide-react";
import { useActionState, useId, useState } from "react";

import { Logo } from "@/components/brand/logo";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { AuthState } from "@/lib/auth/actions";

type Action = (state: AuthState, formData: FormData) => Promise<AuthState>;

const copy = {
  "sign-in": {
    heading: "Sign in to Hone",
    submit: "Sign in",
    working: "Signing in",
    about: undefined,
    prompt: "No account?",
    switchLabel: "Create one",
    switchHref: "/sign-up",
    passwordAutoComplete: "current-password",
  },
  "sign-up": {
    heading: "Create your Hone account",
    submit: "Create account",
    working: "Creating your account",
    about: "A writing tool for people who want to keep thinking for themselves.",
    prompt: "Have an account?",
    switchLabel: "Sign in",
    switchHref: "/sign-in",
    passwordAutoComplete: "new-password",
  },
} as const;

export function AuthForm({
  mode,
  action,
  notice,
}: {
  mode: keyof typeof copy;
  action: Action;
  notice?: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [shown, setShown] = useState(false);
  // A field left empty or an email that is not one, caught before anything is sent.
  const [missing, setMissing] = useState<string | null>(null);
  const problemId = useId();
  const text = copy[mode];

  if (state.checkEmail) {
    return (
      <AuthFrame heading="Check your email">
        <p className="text-body text-pretty text-muted-foreground">
          We sent a link to <span className="font-medium wrap-anywhere text-foreground">{state.checkEmail}</span>. Open it to finish
          making your account.
        </p>
        <Link href="/sign-in" className={buttonVariants({ variant: "outline", size: "tap", className: "w-full" })}>
          Back to sign in
        </Link>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame heading={text.heading} about={text.about}>
      <form
        action={formAction}
        aria-busy={pending}
        // The browser's own bubble is turned off: what is missing is said in the page's words, in the line under the fields.
        noValidate
        onSubmit={(event) => {
          const wrong = [...event.currentTarget.querySelectorAll("input")].find((input) => !input.validity.valid);
          setMissing(wrong ? missingWords(wrong) : null);
          if (!wrong) return;
          event.preventDefault();
          wrong.focus();
        }}
        className="flex w-full flex-col gap-step-4"
      >
        <FieldGroup className="gap-step-4">
          <Field>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              defaultValue={state.email}
              aria-describedby={problemId}
              className={fieldSize}
              required
            />
          </Field>
          <div className="relative">
            <Field>
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <Input
                id="password"
                name="password"
                type={shown ? "text" : "password"}
                autoComplete={text.passwordAutoComplete}
                autoCapitalize="none"
                spellCheck={false}
                aria-describedby={problemId}
                className={fieldSize}
                required
              />
            </Field>
            {/* Beside the label, not in the field, where a password manager puts its own button. After the field in the page, so Tab goes from Email to Password. */}
            <Button
              type="button"
              variant="muted"
              size="line"
              aria-pressed={shown}
              aria-controls="password"
              className="absolute -end-2 -top-1 max-md:-end-3 max-md:-top-3"
              onClick={() => setShown(!shown)}
            >
              {shown ? "Hide" : "Show"}
            </Button>
          </div>
        </FieldGroup>
        {/* The line is always there, so what went wrong is said without moving the button. */}
        <div id={problemId} className="-my-step-1 min-h-5">
          {(missing ?? state.error) ? <FormAlert>{missing ?? state.error}</FormAlert> : notice}
        </div>
        <Button type="submit" size="tap" disabled={pending} className="w-full">
          {pending && <LoaderCircleIcon data-icon="inline-start" aria-hidden="true" className="animate-spin motion-reduce:hidden" />}
          {pending ? text.working : text.submit}
        </Button>
      </form>
      <p className="text-ui text-muted-foreground">
        {text.prompt}{" "}
        <Link
          href={text.switchHref}
          className="rounded-sm font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 max-md:inline-flex max-md:h-touch max-md:items-center"
        >
          {text.switchLabel}
        </Link>
      </p>
    </AuthFrame>
  );
}

function missingWords(input: HTMLInputElement) {
  if (input.name === "password") return "Enter your password.";
  return input.validity.valueMissing ? "Enter your email." : "Enter a whole email address, like name@example.com.";
}

// A thumb's height on a phone, where 16px type also keeps the page from zooming in on the field.
const fieldSize = "h-touch md:h-9";

/** What went wrong, in words, under the fields it is about. */
export function FormAlert({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="text-ui text-pretty text-destructive">
      {children}
    </p>
  );
}

/**
 * The door: the logo with its line, the page's name, then one column. It
 * starts a fixed way down the screen, not in its middle, so nothing above the
 * button moves when a line is added under the fields.
 */
function AuthFrame({ heading, about, children }: { heading: string; about?: string; children: React.ReactNode }) {
  return (
    <main className="flex flex-1 justify-center px-step-5 pt-[max(var(--spacing-step-6),14vh)] pb-step-6">
      <div className="flex w-full max-w-80 flex-col gap-step-5">
        {/* The door is where the rebellion is loud; inside the app it is quiet (docs/brand.md). */}
        <div className="flex flex-col items-center gap-step-2">
          <Logo variant="wordmark" className="h-12" />
          <p className="font-brand text-2xl leading-tight">Join the rebellion.</p>
        </div>
        <div className="flex flex-col gap-step-1 pt-step-2">
          <h1 className="text-title text-balance">{heading}</h1>
          {about && <p className="text-ui text-pretty text-muted-foreground">{about}</p>}
        </div>
        {children}
      </div>
    </main>
  );
}
