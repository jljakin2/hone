import type { Metadata } from "next";

import { signUp } from "@/app/auth/actions";
import { AuthForm } from "@/components/auth/auth-form";

export const metadata: Metadata = { title: "Create an account · Hone" };

export default function SignUpPage() {
  return <AuthForm mode="sign-up" action={signUp} />;
}
