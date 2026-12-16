"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";

export type AuthState = { error?: string; email?: string; checkEmail?: string };

function credentials(formData: FormData) {
  const email = formData.get("email");
  const password = formData.get("password");
  if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
    return null;
  }
  return { email: email.trim(), password };
}

const missing = { error: "Enter your email and a password." };
const unexpected = "Something went wrong. Try again.";
const tooMany = "Too many tries for now. Wait a few minutes and try again.";

function signInMessage(code: string | undefined) {
  if (code === "invalid_credentials") return "That email and password don't match.";
  if (code === "email_not_confirmed") return "Confirm your email first. The link is in your inbox.";
  if (code === "over_request_rate_limit") return tooMany;
  return unexpected;
}

function signUpMessage(code: string | undefined) {
  if (code === "user_already_exists") {
    return "There is already an account with that email. Sign in instead.";
  }
  if (code === "email_address_invalid") {
    return "We can't send mail to that address. Check it, or use another.";
  }
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit") return tooMany;
  return unexpected;
}

export async function signIn(_state: AuthState, formData: FormData): Promise<AuthState> {
  const input = credentials(formData);
  if (!input) return missing;

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(input);
  if (error) return { error: signInMessage(error.code), email: input.email };

  revalidatePath("/", "layout");
  redirect("/");
}

export async function signUp(_state: AuthState, formData: FormData): Promise<AuthState> {
  const input = credentials(formData);
  if (!input) return missing;

  const supabase = await createClient();
  const origin = await requestOrigin();
  const { data, error } = await supabase.auth.signUp({
    ...input,
    options: origin ? { emailRedirectTo: `${origin}/auth/confirm` } : undefined,
  });
  if (error) {
    const message = error.code === "weak_password" ? error.message : signUpMessage(error.code);
    return { error: message, email: input.email };
  }

  // With email confirmation on there is no session until the link is opened.
  if (!data.session) return { checkEmail: input.email };

  revalidatePath("/", "layout");
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/sign-in");
}

// The confirmation link must come back to the deploy the person signed up on,
// so it is built from the request, never from a fixed address.
async function requestOrigin() {
  const h = await headers();
  const origin = h.get("origin");
  if (origin) return origin;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return null;
  const protocol = h.get("x-forwarded-proto") ?? "https";
  return `${protocol}://${host}`;
}
