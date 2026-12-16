/**
 * Run in the page's head, before the app has loaded: notes an N pressed in
 * that moment so `CaptureKey` can act on it once it is ready, and is then
 * stopped. Without it, a writer who presses N as a page appears loses it.
 * The same checks as `CaptureKey`, except menus and dialogs, which cannot be
 * open yet.
 */
export const earlyKeyScript = `(function () {
  var early = { pressed: null, stop: function () { removeEventListener("keydown", press, true); } };
  function press(event) {
    if (event.key !== "n" && event.key !== "N") return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.repeat || event.isComposing) return;
    var target = event.target;
    if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName || ""))) return;
    early.pressed = location.pathname;
  }
  addEventListener("keydown", press, true);
  window.honeEarlyKey = early;
})();`;

/** `pressed` is the page N was pressed on, if it was. */
type EarlyKey = { pressed: string | null; stop(): void };

/**
 * Stops listening early, and says whether N was pressed on this page
 * meanwhile. One pressed on a page since left, such as sign-in, is not acted on.
 */
export function takeEarlyKey(): boolean {
  const early = (window as { honeEarlyKey?: EarlyKey }).honeEarlyKey;
  if (!early) return false;
  early.stop();
  const pressed = early.pressed;
  early.pressed = null;
  return pressed === location.pathname;
}
