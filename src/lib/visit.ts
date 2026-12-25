import { io } from "next/cache";

/** The moment of this visit, which the dates in a list are told from. Read after the request has begun, never at build. */
export async function visitTime(): Promise<number> {
  await io();
  return Date.now();
}
