import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = {
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
};
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth }) }));

const requestHeaders = new Map<string, string>();
vi.mock("next/headers", () => ({
  headers: async () => ({ get: (name: string) => requestHeaders.get(name) ?? null }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));

const { signIn, signOut, signUp } = await import("./actions");

function form(email: string | null = "you@example.com", password: string | null = "a password") {
  const data = new FormData();
  if (email !== null) data.set("email", email);
  if (password !== null) data.set("password", password);
  return data;
}

beforeEach(() => {
  Object.values(auth).forEach((fn) => fn.mockReset());
  requestHeaders.clear();
});

describe("signIn", () => {
  it("opens the workspace when the email and password match", async () => {
    auth.signInWithPassword.mockResolvedValue({ error: null });

    await expect(signIn({}, form(" you@example.com "))).rejects.toThrow("redirect /");
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: "you@example.com",
      password: "a password",
    });
  });

  it("asks for both fields", async () => {
    expect(await signIn({}, form(null))).toEqual({ error: "Enter your email and a password." });
    expect(await signIn({}, form("you@example.com", ""))).toEqual({
      error: "Enter your email and a password.",
    });
  });

  it.each([
    ["invalid_credentials", "That email and password don't match."],
    ["email_not_confirmed", "Confirm your email first. The link is in your inbox."],
    ["over_request_rate_limit", "Too many tries for now. Wait a few minutes and try again."],
    ["unexpected_failure", "Something went wrong. Try again."],
  ])("explains the %s error and keeps the email", async (code, message) => {
    auth.signInWithPassword.mockResolvedValue({ error: { code } });

    expect(await signIn({}, form())).toEqual({ error: message, email: "you@example.com" });
  });
});

describe("signUp", () => {
  it("sends the confirmation link back to the deploy the person is on", async () => {
    requestHeaders.set("origin", "https://hone-preview.example.com");
    auth.signUp.mockResolvedValue({ data: { session: null }, error: null });

    expect(await signUp({}, form())).toEqual({ checkEmail: "you@example.com" });
    expect(auth.signUp).toHaveBeenCalledWith({
      email: "you@example.com",
      password: "a password",
      options: { emailRedirectTo: "https://hone-preview.example.com/auth/confirm" },
    });
  });

  it("builds the address from the forwarded host when there is no origin", async () => {
    requestHeaders.set("x-forwarded-host", "hone.example.com");
    requestHeaders.set("x-forwarded-proto", "https");
    auth.signUp.mockResolvedValue({ data: { session: null }, error: null });

    await signUp({}, form());

    expect(auth.signUp.mock.calls[0][0].options.emailRedirectTo).toBe(
      "https://hone.example.com/auth/confirm",
    );
  });

  it("falls back to the host header over https", async () => {
    requestHeaders.set("host", "hone.example.com");
    auth.signUp.mockResolvedValue({ data: { session: null }, error: null });

    await signUp({}, form());

    expect(auth.signUp.mock.calls[0][0].options.emailRedirectTo).toBe(
      "https://hone.example.com/auth/confirm",
    );
  });

  it("leaves the link address to Supabase when the request names no host", async () => {
    auth.signUp.mockResolvedValue({ data: { session: null }, error: null });

    await signUp({}, form());

    expect(auth.signUp.mock.calls[0][0].options).toBeUndefined();
  });

  it("goes straight in when the project does not ask for confirmation", async () => {
    requestHeaders.set("origin", "http://localhost:3000");
    auth.signUp.mockResolvedValue({ data: { session: {} }, error: null });

    await expect(signUp({}, form())).rejects.toThrow("redirect /");
  });

  it("asks for both fields", async () => {
    expect(await signUp({}, form(null, null))).toEqual({
      error: "Enter your email and a password.",
    });
  });

  it.each([
    ["weak_password", "Password should be at least 6 characters.", "Password should be at least 6 characters."],
    ["user_already_exists", "x", "There is already an account with that email. Sign in instead."],
    ["email_address_invalid", "x", "We can't send mail to that address. Check it, or use another."],
    ["over_email_send_rate_limit", "x", "Too many tries for now. Wait a few minutes and try again."],
    ["unexpected_failure", "x", "Something went wrong. Try again."],
  ])("explains the %s error and keeps the email", async (code, supabaseMessage, message) => {
    requestHeaders.set("origin", "http://localhost:3000");
    auth.signUp.mockResolvedValue({ data: {}, error: { code, message: supabaseMessage } });

    expect(await signUp({}, form())).toEqual({ error: message, email: "you@example.com" });
  });
});

describe("signOut", () => {
  it("ends the session and goes to sign-in", async () => {
    auth.signOut.mockResolvedValue({ error: null });

    await expect(signOut()).rejects.toThrow("redirect /sign-in");
    expect(auth.signOut).toHaveBeenCalled();
  });
});
