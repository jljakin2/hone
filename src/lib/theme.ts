/** Where next-themes keeps the writer's choice: "light", "dark" or "system". */
export const themeStorageKey = "theme";

/**
 * Sets the theme on <html> from the head, before the browser paints anything.
 * next-themes does the same from the top of <body>, but a streamed page can
 * paint a frame before the body arrives, and that frame would be light.
 * No choice, or System, follows the device.
 */
export const themeScript = `(function () {
  try {
    var choice = localStorage.getItem(${JSON.stringify(themeStorageKey)});
    var dark = choice === "dark" || (choice !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
    var root = document.documentElement;
    root.classList.remove(dark ? "light" : "dark");
    root.classList.add(dark ? "dark" : "light");
    root.style.colorScheme = dark ? "dark" : "light";
  } catch (e) {}
})();`;
