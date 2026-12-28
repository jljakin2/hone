"use client";

import { useSyncExternalStore } from "react";

const minute = 60_000;

function everyMinute(tell: () => void) {
  const timer = setInterval(tell, minute);
  return () => clearInterval(timer);
}

/** The minute it is, for the dates in a list kept in the browser. 0 on the server, which draws no such list. */
export const useNow = () => useSyncExternalStore(everyMinute, () => Math.floor(Date.now() / minute) * minute, () => 0);
