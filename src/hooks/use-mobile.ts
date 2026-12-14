import { useSyncExternalStore } from "react";

// Matches Tailwind's `md` breakpoint, where the sidebar becomes a menu sheet.
const query = "(max-width: 767px)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/** shadcn's sidebar hook, read through useSyncExternalStore so it never sets state in an effect. */
export function useIsMobile() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
