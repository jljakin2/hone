import type { Metadata } from "next";
import { Suspense } from "react";

import { signIn } from "@/lib/auth/actions";
import { AuthForm, FormAlert } from "@/components/auth/auth-form";

export const metadata: Metadata = { title: "Sign in · Hone" };

const confirmFailedNotice =
  "That link didn't sign you in. It may have expired or been opened in another browser. Sign in with your email and password.";

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <AuthForm
      mode="sign-in"
      action={signIn}
      notice={
        <Suspense fallback={null}>
          <ConfirmNotice searchParams={searchParams} />
        </Suspense>
      }
    />
  );
}

async function ConfirmNotice({ searchParams }: Pick<PageProps<"/sign-in">, "searchParams">) {
  const { confirm } = await searchParams;
  return confirm === "failed" ? <FormAlert>{confirmFailedNotice}</FormAlert> : null;
}
