import type { Metadata } from "next";

import { NewPieceForm } from "@/components/pieces/new-piece-form";
import { Crumb } from "@/components/shell/crumb";
import { Page } from "@/components/shell/page";

export const metadata: Metadata = { title: "Start an atomic essay · Hone" };

export default function NewPiecePage() {
  return (
    <Page type="document" heading={false} title={<Crumb href="/essays">Atomic Essays</Crumb>}>
      <h1 className="text-title text-balance">Start an atomic essay</h1>
      <NewPieceForm />
    </Page>
  );
}
