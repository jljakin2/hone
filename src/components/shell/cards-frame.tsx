"use client";

import { useCards } from "@/components/shell/use-columns";
import { useFromServer } from "@/components/shell/side-panel";
import { cardsValue, viewCookie } from "@/lib/list-columns";

/**
 * Around a page whose list can be seen as cards: says so to all of it, so the
 * bar, the title and the cards take the wider column together, and a list
 * still loading holds the place of cards and not of rows. The page is sent
 * before the choice is read, so a script says it before the first paint.
 */
export function CardsFrame({ list, children }: { list: string; children: React.ReactNode }) {
  const cards = useCards(list);
  const fromServer = useFromServer();
  return (
    <div suppressHydrationWarning data-cards={cards ? "" : undefined} className="contents">
      {fromServer && (
        <script
          dangerouslySetInnerHTML={{
            __html: `if (document.cookie.split("; ").includes(${JSON.stringify(`${viewCookie(list)}=${cardsValue}`)})) document.currentScript.parentElement.dataset.cards = "";`,
          }}
        />
      )}
      {children}
    </div>
  );
}
