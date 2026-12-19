import type { HeldKey } from "./editable";

/**
 * Run in the page's head, before the app has loaded: notes an N pressed in
 * that moment so `CaptureKey` can act on it once it is ready, and holds every
 * key typed after it, so none of the words that follow are lost. It is then
 * stopped. The same checks as `CaptureKey` and `isHeld`, except menus and
 * dialogs, which cannot be open yet.
 */
export const earlyKeyScript = `(function () {
  var early = { pressed: null, at: 0, keys: [], stop: function () { removeEventListener("keydown", press, true); } };
  function press(event) {
    // The sign-in pages and the landing page have no capture to give an N or
    // the keys after it to. The landing page can be at the home address.
    if (event.isComposing || ["sign-in", "sign-up", "auth", "welcome"].indexOf(location.pathname.split("/")[1]) >= 0) return;
    if (document.querySelector("[data-landing]")) return;
    var target = event.target;
    if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName || ""))) return;
    // Held for a few seconds at most, on a page with no capture to give them to.
    if (early.pressed === location.pathname && Date.now() - early.at < 5000) {
      var mod = event.metaKey || event.ctrlKey;
      if (mod ? event.key !== "Enter" : event.key.length !== 1 && ["Enter", "Backspace", "Escape"].indexOf(event.key) < 0) return;
      event.preventDefault();
      early.keys.push({ key: event.key, mod: mod });
      return;
    }
    if (event.key !== "n" && event.key !== "N") return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.repeat) return;
    early.pressed = location.pathname;
    early.at = Date.now();
    event.preventDefault();
  }
  addEventListener("keydown", press, true);
  window.honeEarlyKey = early;
})();`;

/** `pressed` is the page N was pressed on, if it was; `keys`, what was typed after it. */
type EarlyKey = { pressed: string | null; at: number; keys: HeldKey[]; stop(): void };

/**
 * Stops listening early, and gives the keys typed after an N pressed on this
 * page meanwhile, or null if there was none. One pressed on a page since
 * left, such as sign-in, is not acted on.
 */
export function takeEarlyKey(): HeldKey[] | null {
  const early = (window as { honeEarlyKey?: EarlyKey }).honeEarlyKey;
  if (!early) return null;
  early.stop();
  const pressed = early.pressed;
  const keys = early.keys;
  early.pressed = null;
  early.keys = [];
  return pressed === location.pathname ? keys : null;
}
