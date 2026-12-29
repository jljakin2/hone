import { headers } from "next/headers";

import { listDatedNotes, listLinkTimes, listTags } from "@/lib/notes/queries";
import { listDoneTimes, listPieces } from "@/lib/pieces/queries";
import { createClient } from "@/lib/supabase/server";
import { visitTime } from "@/lib/visit";

import { type Days, dayTeller, type Measure, nothing, onThisDay } from "./days";
import { FirstSteps, HomeView } from "./home-view";
import { dayWritten, drawPrimitives, isPrimitive, readMemories } from "./memories";

/** Home's data, read in one go. A writer with nothing at all gets a first step instead. */
export async function Home() {
  const supabase = await createClient();
  const [notes, links, done, pieces, tags, sent, now] = await Promise.all([
    listDatedNotes(supabase),
    listLinkTimes(supabase),
    listDoneTimes(supabase),
    listPieces(supabase, { inProgress: true }),
    listTags(supabase),
    headers(),
    visitTime(),
  ]);
  if (!notes.length && !done.length) return <FirstSteps />;

  // The day is the writer's own, not the server's: Vercel says where the request came from.
  const dayOf = dayTeller(sent.get("x-vercel-ip-timezone"));
  const today = dayOf(now);

  const days: Days = {};
  const count = (measure: Measure, day: string) => {
    (days[day] ??= { ...nothing })[measure] += 1;
  };
  // A capture is counted once it is filed, on the day it was caught.
  const written = notes.flatMap((note) => {
    const day = note.inInbox ? null : dayWritten(note, dayOf);
    return day && day <= today ? [{ id: note.id, day, note }] : [];
  });
  for (const { day, note } of written) count(isPrimitive(note) ? "primitives" : note.kind === "source" ? "sources" : "essays", day);
  for (const at of links) count("links", dayOf(at));
  for (const at of done) if (at) count("essays", dayOf(at));

  const { exact, found } = onThisDay(written, today);
  const [read, first] = await Promise.all([
    readMemories(supabase, found.map(({ id }) => id)),
    drawPrimitives(supabase, [], notes),
  ]);
  const memories = new Map(read.map((memory) => [memory.id, memory]));
  const past = found.flatMap(({ id, day, yearsAgo }) => {
    const memory = memories.get(id);
    return memory ? [{ ...memory, day, yearsAgo }] : [];
  });

  return (
    <HomeView
      days={days}
      today={today}
      piece={pieces[0]}
      tags={tags}
      essays={pieces.map(({ id, claim }) => ({ id, claim }))}
      past={{ exact, found: past }}
      drawn={{ first, of: notes.filter(isPrimitive).length }}
    />
  );
}
