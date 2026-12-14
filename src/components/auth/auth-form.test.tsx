import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AuthState } from "@/app/auth/actions";

import { AuthForm, FormAlert } from "./auth-form";

afterEach(cleanup);

function submit(email = "you@example.com", password = "a password") {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } });
  fireEvent.submit(screen.getByLabelText("Email").closest("form")!);
}

describe("AuthForm", () => {
  it("asks for an email and password to sign in, with a way to make an account", () => {
    render(<AuthForm mode="sign-in" action={vi.fn()} />);

    expect(screen.getByRole("heading", { level: 1, name: "Sign in to Hone" })).toBeTruthy();
    expect(screen.getByLabelText("Password").getAttribute("type")).toBe("password");
    expect(screen.getByRole("button", { name: "Sign in" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Create one" }).getAttribute("href")).toBe("/sign-up");
  });

  it("offers a way back to sign-in from making an account", () => {
    render(<AuthForm mode="sign-up" action={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Create account" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/sign-in");
  });

  it("shows the error the action returns", async () => {
    const action = vi.fn(
      async (): Promise<AuthState> => ({
        error: "That email and password don't match.",
        email: "you@example.com",
      }),
    );
    render(<AuthForm mode="sign-in" action={action} />);

    submit();

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe("That email and password don't match."),
    );
    const formData = action.mock.calls[0] as unknown as [AuthState, FormData];
    expect(formData[1].get("email")).toBe("you@example.com");
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("you@example.com");
  });

  it("asks the person to check their email once the account is made", async () => {
    const action = vi.fn(async (): Promise<AuthState> => ({ checkEmail: "you@example.com" }));
    render(<AuthForm mode="sign-up" action={action} />);

    submit();

    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "Check your email" })).toBeTruthy(),
    );
    expect(screen.getByText("you@example.com")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to sign in" }).getAttribute("href")).toBe(
      "/sign-in",
    );
  });

  it("shows a notice passed in by the page", () => {
    render(
      <AuthForm
        mode="sign-in"
        action={vi.fn()}
        notice={<FormAlert>That link didn&apos;t sign you in.</FormAlert>}
      />,
    );

    expect(screen.getByRole("alert").textContent).toBe("That link didn't sign you in.");
  });
});
