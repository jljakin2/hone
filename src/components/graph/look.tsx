"use client";

import { createContext, use } from "react";

// TEMPORARY. Three looks for the same map, picked with ?look=1, 2 or 3 so the
// owner can compare them. Once one is chosen this file goes, with the other
// two drawings (look-atlas, look-canvas, look-crisp) and their tokens.

export type LookId = 1 | 2 | 3;

export const LookContext = createContext<LookId>(1);
export const useLook = () => use(LookContext);

export const lookOf = (value: string | null): LookId => (value === "2" ? 2 : value === "3" ? 3 : 1);
