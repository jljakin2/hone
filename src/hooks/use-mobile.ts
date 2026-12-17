import { useSyncExternalStore } from "react";

// Matches Tailwind's `md` breakpoint, where the sidebar becomes a menu sheet.
const query = "(max-width: 767px)";

/** Whether the window is phone-sized now. Off the browser, or where it cannot say, a computer. */
export function isPhone() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches;
}

function subscribe(onChange: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia(query);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/** shadcn's sidebar hook, read through useSyncExternalStore so it never sets state in an effect. */
export function useIsMobile() {
  return useSyncExternalStore(subscribe, isPhone, () => false);
}
