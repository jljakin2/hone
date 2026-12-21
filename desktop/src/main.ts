import path from "node:path";

import { app, BrowserWindow, shell } from "electron";

import { appUrl, firstPage, iconFile, userDataFolder, whereTo, windowOptions } from "./shell";

const userData = userDataFolder(app.isPackaged, process.env);
if (userData) app.setPath("userData", userData);

const icon = path.join(__dirname, "..", "build", iconFile(process.platform));
app.setAboutPanelOptions({ applicationName: "Hone", iconPath: icon });

const start = appUrl(app.isPackaged, process.env);
const origin = new URL(start).origin;

function openExternally(url: string) {
  if (whereTo(origin, url) === "browser") void shell.openExternal(url);
}

function openWindow() {
  const window = new BrowserWindow({ ...windowOptions, icon });

  // A link that opens a new window: the app's own pages load here, web links
  // go to the system browser, and no second Electron window is ever made.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (whereTo(origin, url) === "window") void window.loadURL(url);
    else openExternally(url);
    return { action: "deny" };
  });

  // A link the page follows, or a server redirect on the way, that leaves the app.
  const keepInApp = (event: Electron.Event<{ url: string }>) => {
    if (whereTo(origin, event.url) === "window") return;
    event.preventDefault();
    openExternally(event.url);
  };
  window.webContents.on("will-navigate", keepInApp);
  window.webContents.on("will-redirect", keepInApp);

  void window.loadURL(firstPage(start));
}

app.whenReady().then(() => {
  // Packaged, the Dock takes the icon from the app bundle; run from source it would show Electron's.
  if (process.platform === "darwin" && !app.isPackaged) app.dock?.setIcon(icon);
  openWindow();
  // On a Mac, clicking the Dock icon with no window open brings one back.
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) openWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
