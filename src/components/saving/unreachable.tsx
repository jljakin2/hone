"use client";

import { LoadFailed } from "./load-failed";

/** The page that could not load at all: Retry asks for the same address again. */
export function Unreachable() {
  return <LoadFailed retry={() => window.location.reload()} />;
}
