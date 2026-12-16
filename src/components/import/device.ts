import { useSyncExternalStore } from "react";

export type Device = {
  /** An iPad asking for the desktop site says Macintosh; its touch screen gives it away. */
  os: "mac" | "windows" | "ios" | "other";
  /** A touch screen with no hover: a phone or a tablet held as one. */
  phone: boolean;
  /** Whether the file input can pick a whole folder. Samsung Internet, for one, cannot. */
  canPickFolder: boolean;
};

/** Macs have no touch screen; an iPad has one even with a trackpad attached. */
export function osOf(agent: string, touch: boolean): Device["os"] {
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touch)) return "ios";
  if (/Macintosh/.test(agent)) return "mac";
  if (/Windows/.test(agent)) return "windows";
  return "other";
}

let device: Device | undefined;

function read(): Device {
  device ??= {
    os: osOf(navigator.userAgent, navigator.maxTouchPoints > 1),
    phone: typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse) and (hover: none)").matches,
    canPickFolder: "webkitdirectory" in HTMLInputElement.prototype,
  };
  return device;
}

/** The writer's computer, or null while the page is drawn on the server. */
export function useDevice(): Device | null {
  return useSyncExternalStore(
    () => () => {},
    read,
    () => null,
  );
}
