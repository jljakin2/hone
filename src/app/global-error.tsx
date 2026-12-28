"use client";

import { Logo } from "@/components/brand/logo";
import { LoadFailed } from "@/components/saving/load-failed";

import "./globals.css";

/** Nothing could be drawn at all, not even the page around the app: the same message and Retry. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <main className="flex flex-1 flex-col items-center justify-center gap-step-5 p-step-5">
          <Logo variant="mark" className="h-6" />
          <LoadFailed retry={retry} />
        </main>
      </body>
    </html>
  );
}
