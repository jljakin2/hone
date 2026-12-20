"use client";

import Link from "next/link";
import { useActionState } from "react";

import { Logo } from "@/components/brand/logo";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { AuthState } from "@/lib/auth/actions";

type Action = (state: AuthState, formData: FormData) => Promise<AuthState>;

const copy = {
  "sign-in": {
    heading: "Sign in to Hone",
    submit: "Sign in",
    prompt: "No account?",
    switchLabel: "Create one",
    switchHref: "/sign-up",
    passwordAutoComplete: "current-password",
  },
  "sign-up": {
    heading: "Create your Hone account",
    submit: "Create account",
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
  const text = copy[mode];

  if (state.checkEmail) {
    return (
      <AuthFrame heading="Check your email">
        <p className="text-sm text-muted-foreground text-pretty">
          We sent a link to <span className="font-medium text-foreground">{state.checkEmail}</span>.
          Open it to finish making your account.
        </p>
        <Link href="/sign-in" className={buttonVariants({ variant: "link" })}>
          Back to sign in
        </Link>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame heading={text.heading}>
      <form action={formAction} className="flex w-full flex-col gap-4">
        <FieldGroup className="gap-3">
          <Field>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              defaultValue={state.email}
              required
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={text.passwordAutoComplete}
              required
            />
          </Field>
        </FieldGroup>
        {state.error ? <FormAlert>{state.error}</FormAlert> : notice}
        <Button type="submit" size="lg" disabled={pending}>
          {text.submit}
        </Button>
      </form>
      <p className="text-sm text-muted-foreground">
        {text.prompt}{" "}
        <Link href={text.switchHref} className="font-medium text-foreground hover:underline">
          {text.switchLabel}
        </Link>
      </p>
    </AuthFrame>
  );
}

export function FormAlert({ children }: { children: React.ReactNode }) {
  return (
    <Alert variant="destructive">
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

function AuthFrame({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="flex w-full max-w-xs flex-col items-center gap-6 text-center">
        {/* The door is where the rebellion is loud; inside the app it is quiet (docs/brand.md). */}
        <div className="flex flex-col items-center gap-3">
          <Logo variant="wordmark" className="h-12" />
          <p className="font-brand text-2xl leading-tight">Join the rebellion.</p>
        </div>
        <div className="flex flex-col items-center gap-2">
          <h1 className="text-xl font-medium tracking-tight text-balance">{heading}</h1>
          <p className="text-sm text-muted-foreground text-pretty">
            A writing tool for people who want to keep thinking for themselves.
          </p>
        </div>
        {children}
      </div>
    </main>
  );
}
