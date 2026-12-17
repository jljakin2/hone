import { cleanup, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/actions", () => ({ signIn: vi.fn() }));

const { default: SignInPage, metadata } = await import("./page");

afterEach(cleanup);

type Props = { searchParams: Promise<Record<string, string>> };

// The notice waits for the search params behind a Suspense boundary; render
// that part directly.
async function renderNotice(query: Record<string, string>) {
  const page = SignInPage({
    params: Promise.resolve({}),
    searchParams: Promise.resolve(query),
  }) as ReactElement<{ notice: ReactElement<{ children: ReactElement<Props> }> }>;
  const notice = page.props.notice.props.children;
  const renderNotice_ = notice.type as (props: Props) => Promise<ReactElement | null>;
  const element = await renderNotice_(notice.props);
  if (element) render(element);
}

describe("sign-in page", () => {
  it("names itself and Hone in the tab", () => {
    expect(metadata.title).toBe("Sign in · Hone");
  });

  it("explains a confirmation link that failed", async () => {
    await renderNotice({ confirm: "failed" });

    expect(screen.getByRole("alert").textContent).toMatch(/That link didn't sign you in/);
  });

  it("shows no notice otherwise", async () => {
    await renderNotice({});

    expect(screen.queryByRole("alert")).toBeNull();
  });
});
