import type { BrowserWindowConstructorOptions } from "electron";

// The shell's decisions, kept apart from Electron so they can be unit-tested.

export const productionUrl = "https://hone-eta.vercel.app";

type Env = Record<string, string | undefined>;

/** The address, if it is a plain http server on this machine. */
export function localAddress(value: string | undefined): URL | undefined {
  if (!value || !URL.canParse(value)) return undefined;
  const url = new URL(value);
  const local = url.hostname === "127.0.0.1" || url.hostname === "localhost";
  return url.protocol === "http:" && local ? url : undefined;
}

/**
 * The packaged app always opens production. Run unpackaged, as the tests do,
 * HONE_DESKTOP_URL may point it at a local server and at nothing else.
 */
export function appUrl(isPackaged: boolean, env: Env): string {
  const asked = env.HONE_DESKTOP_URL;
  if (isPackaged || !asked) return productionUrl;
  const local = localAddress(asked);
  if (!local) throw new Error(`HONE_DESKTOP_URL must be a local http address, such as http://127.0.0.1:3101. It is ${asked}.`);
  return local.href;
}

/**
 * The page the window opens on: sign-in, which sends a signed-in writer on to
 * Home. The home address shows a signed-out visitor the landing page, which is
 * for the web, not the app.
 */
export function firstPage(start: string): string {
  return new URL("/sign-in", start).href;
}

/** Tests keep each run's session in a folder of their own. The packaged app never does. */
export function userDataFolder(isPackaged: boolean, env: Env): string | undefined {
  return isPackaged ? undefined : env.HONE_DESKTOP_USER_DATA || undefined;
}

/** The app's own pages stay in the window; other web links open in the system browser; anything else goes nowhere. */
export function whereTo(appOrigin: string, url: string): "window" | "browser" | "nowhere" {
  if (!URL.canParse(url)) return "nowhere";
  const target = new URL(url);
  if (target.origin === appOrigin) return "window";
  return target.protocol === "https:" || target.protocol === "http:" ? "browser" : "nowhere";
}

/**
 * The icon file in desktop/build for this platform. The Mac one sits inside the
 * Mac tile's margin; Windows and Linux draw the tile nearly to the edge.
 */
export function iconFile(platform: NodeJS.Platform): "icon.png" | "icon-flat.png" {
  return platform === "darwin" ? "icon.png" : "icon-flat.png";
}

// The native frame and title bar, and Electron's safe defaults spelled out.
export const windowOptions: BrowserWindowConstructorOptions = {
  width: 1280,
  height: 860,
  minWidth: 480,
  minHeight: 480,
  title: "Hone",
  webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
};
