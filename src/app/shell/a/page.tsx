import type { Metadata } from "next";

import { ShellA } from "@/components/shell/shell-a";

export const metadata: Metadata = { title: "Shell option A · Hone" };

export default function ShellOptionA() {
  return <ShellA />;
}
