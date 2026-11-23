import {
  app,
  BrowserWindow,
  Menu,
  Tray,
  dialog,
  ipcMain,
  screen,
  shell,
} from "electron";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  getIndexedApp,
  launchIndexed,
  refreshAppIndex,
  searchApps,
} from "./apps";
import { createTrayIcon, getIconDataUrl } from "./icons";
import { applyPlacement, listDisplays, resolveDisplay } from "./placement";
import { sampleStats } from "./stats";
import { loadSettings, saveSettings } from "./store";
import type { DockSettings, Edge, Pin, StatsSnapshot } from "./types";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

process.on("uncaughtException", (err) => {
  console.error("[ondock] uncaughtException", err);
});
process.on("unhandledRejection", (err) => {
  console.error("[ondock] unhandledRejection", err);
});

process.env.APP_ROOT = path.join(__dirname, "..");

export const VITE_DEV_SERVER_URL = process.env["VITE_DEV_SERVER_URL"];
export const MAIN_DIST = path.join(process.env.APP_ROOT, "dist-electron");
export const RENDERER_DIST = path.join(process.env.APP_ROOT, "dist");

process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL
  ? path.join(process.env.APP_ROOT, "public")
  : RENDERER_DIST;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let settings: DockSettings = { ...loadSettings(), pins: [] };
let searchOpen = false;
let expanded = true;
let contentLength = 420;
let hoverExpanded = true;
let statsTimer: NodeJS.Timeout | null = null;
let hideTimer: NodeJS.Timeout | null = null;
let lastStats: StatsSnapshot | null = null;

function persist(): void {
  saveSettings(settings);
}

function isHorizontal(): boolean {
  return settings.edge === "top" || settings.edge === "bottom";
}

function currentExpanded(): boolean {
  if (!settings.autohide) return true;
  return hoverExpanded;
}

function layoutWindow(): void {
  if (!win) return;
  expanded = currentExpanded();
  applyPlacement(win, {
    edge: settings.edge,
    displayId: settings.displayId,
    searchOpen,
    expanded,
    contentLength,
  });
}

function broadcastState(): void {
  win?.webContents.send("dock:state", {
    settings: {
      edge: settings.edge,
      displayId: settings.displayId,
      autohide: settings.autohide,
      pins: settings.pins,
    },
    displays: listDisplays(),
    searchOpen,
    expanded: currentExpanded(),
    horizontal: isHorizontal(),
  });
}

async function hydratePinIcons(pins: Pin[]): Promise<Pin[]> {
  const out: Pin[] = [];
  for (const pin of pins) {
    const icon =
      pin.icon ??
      (await getIconDataUrl(
        pin.kind === "store" ? pin.path : pin.path,
        pin.kind === "folder"
          ? "folder"
          : pin.kind === "store"
            ? "store"
            : "app",
      ));
    out.push(icon ? { ...pin, icon } : { ...pin });
  }
  return out;
}

function pushStats(): void {
  lastStats = sampleStats();
  win?.webContents.send("dock:stats", lastStats);
}

function buildTrayMenu(): Menu {
  const displays = listDisplays();
  const edges: Edge[] = ["bottom", "top", "left", "right"];
  return Menu.buildFromTemplate([
    {
      label: "Edge",
      submenu: edges.map((edge) => ({
        label: edge[0]!.toUpperCase() + edge.slice(1),
        type: "radio",
        checked: settings.edge === edge,
        click: () => {
          settings.edge = edge;
          searchOpen = false;
          persist();
          layoutWindow();
          broadcastState();
          rebuildTray();
        },
      })),
    },
    {
      label: "Monitor",
      submenu: displays.map((d) => ({
        label: d.primary ? `${d.label} (Primary)` : d.label,
        type: "radio",
        checked:
          settings.displayId === d.id ||
          (settings.displayId == null && d.primary),
        click: () => {
          settings.displayId = d.id;
          persist();
          layoutWindow();
          broadcastState();
          rebuildTray();
        },
      })),
    },
    {
      label: "Autohide",
      type: "checkbox",
      checked: settings.autohide,
      click: (item) => {
        settings.autohide = item.checked;
        hoverExpanded = !settings.autohide;
        persist();
        layoutWindow();
        broadcastState();
      },
    },
    { type: "separator" },
    {
      label: "Quit OnDock",
      click: () => {
        app.quit();
      },
    },
  ]);
}

function rebuildTray(): void {
  if (!tray) return;
  tray.setContextMenu(buildTrayMenu());
}

function createTray(): void {
  tray = new Tray(createTrayIcon());
  tray.setToolTip("OnDock");
  tray.setContextMenu(buildTrayMenu());
  tray.on("click", () => {
    if (!win) return;
    if (settings.autohide) {
      hoverExpanded = true;
      layoutWindow();
      broadcastState();
    }
    win.focus();
  });
}

function wireAutohide(): void {
  if (!win) return;
  win.on("blur", () => {
    if (!settings.autohide) return;
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      hoverExpanded = false;
      searchOpen = false;
      layoutWindow();
      broadcastState();
    }, 400);
  });
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 420,
    height: 56,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    roundedCorners: false,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.setAlwaysOnTop(true, "floating");
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  win.once("ready-to-show", () => {
    layoutWindow();
    win?.showInactive();
  });

  win.webContents.on("did-finish-load", () => {
    broadcastState();
    pushStats();
  });

  wireAutohide();

  if (VITE_DEV_SERVER_URL) {
    win.loadURL(VITE_DEV_SERVER_URL);
  } else {
    win.loadFile(path.join(RENDERER_DIST, "index.html"));
  }
}

function registerIpc(): void {
  ipcMain.handle("dock:get-state", () => ({
    settings: {
      edge: settings.edge,
      displayId: settings.displayId,
      autohide: settings.autohide,
      pins: settings.pins,
    },
    displays: listDisplays(),
    searchOpen,
    expanded: currentExpanded(),
    horizontal: isHorizontal(),
  }));

  ipcMain.handle("dock:set-edge", (_e, edge: Edge) => {
    if (!["top", "bottom", "left", "right"].includes(edge)) return;
    settings.edge = edge;
    searchOpen = false;
    persist();
    layoutWindow();
    broadcastState();
    rebuildTray();
  });

  ipcMain.handle("dock:set-display", (_e, displayId: number) => {
    settings.displayId = displayId;
    persist();
    layoutWindow();
    broadcastState();
    rebuildTray();
  });

  ipcMain.handle("dock:set-autohide", (_e, autohide: boolean) => {
    settings.autohide = Boolean(autohide);
    hoverExpanded = !settings.autohide;
    persist();
    layoutWindow();
    broadcastState();
    rebuildTray();
  });

  ipcMain.handle("dock:set-search-open", (_e, open: boolean) => {
    searchOpen = Boolean(open);
    if (searchOpen && settings.autohide) hoverExpanded = true;
    layoutWindow();
    broadcastState();
  });

  ipcMain.handle("dock:set-content-length", (_e, length: number) => {
    if (typeof length !== "number" || !Number.isFinite(length)) return;
    contentLength = Math.max(280, Math.round(length));
    layoutWindow();
  });

  ipcMain.handle("dock:pointer", (_e, over: boolean) => {
    if (!settings.autohide) return;
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    if (over) {
      hoverExpanded = true;
      layoutWindow();
      broadcastState();
    } else {
      hideTimer = setTimeout(() => {
        if (searchOpen) return;
        hoverExpanded = false;
        layoutWindow();
        broadcastState();
      }, 350);
    }
  });

  ipcMain.handle("dock:search", async (_e, query: string) => {
    return searchApps(typeof query === "string" ? query : "");
  });

  ipcMain.handle("dock:refresh-apps", async () => {
    await refreshAppIndex(true);
    return { ok: true };
  });

  ipcMain.handle("dock:launch-pin", async (_e, id: string) => {
    const pin = settings.pins.find((p) => p.id === id);
    if (!pin) return { ok: false, error: "Pin not found" };
    return launchPin(pin);
  });

  ipcMain.handle("dock:launch-search", async (_e, id: string) => {
    return launchIndexed(id);
  });

  ipcMain.handle("dock:pin-search", async (_e, id: string) => {
    const app = getIndexedApp(id);
    if (!app) return { ok: false, error: "App not found" };
    if (settings.pins.some((p) => p.path === app.path || p.id === app.id)) {
      return { ok: false, error: "Already pinned" };
    }
    const icon = await getIconDataUrl(
      app.path,
      app.kind === "store" ? "store" : "app",
    );
    const pin: Pin = {
      id: randomUUID(),
      kind: app.kind,
      name: app.name,
      path: app.path,
      ...(app.appId ? { appId: app.appId } : {}),
      ...(icon ? { icon } : {}),
    };
    settings.pins = [...settings.pins, pin];
    persist();
    broadcastState();
    return { ok: true, pin };
  });

  ipcMain.handle("dock:add-file", async () => {
    const result = await dialog.showOpenDialog({
      title: "Pin app or file",
      properties: ["openFile"],
      filters: [
        { name: "Apps and files", extensions: ["*"] },
        { name: "Shortcuts", extensions: ["lnk", "exe"] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    const filePath = result.filePaths[0]!;
    return addPathPin(filePath, "file");
  });

  ipcMain.handle("dock:add-folder", async () => {
    const result = await dialog.showOpenDialog({
      title: "Pin folder",
      properties: ["openDirectory"],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    return addPathPin(result.filePaths[0]!, "folder");
  });

  ipcMain.handle("dock:remove-pin", (_e, id: string) => {
    settings.pins = settings.pins.filter((p) => p.id !== id);
    persist();
    broadcastState();
    return { ok: true };
  });

  ipcMain.handle("dock:reorder-pins", (_e, orderedIds: string[]) => {
    if (!Array.isArray(orderedIds)) return { ok: false };
    const map = new Map(settings.pins.map((p) => [p.id, p]));
    const next: Pin[] = [];
    for (const id of orderedIds) {
      const pin = map.get(id);
      if (pin) {
        next.push(pin);
        map.delete(id);
      }
    }
    for (const pin of map.values()) next.push(pin);
    settings.pins = next;
    persist();
    broadcastState();
    return { ok: true };
  });

  ipcMain.handle("dock:get-stats", () => {
    lastStats = sampleStats();
    return lastStats;
  });

  ipcMain.handle("dock:quit", () => {
    app.quit();
  });
}

async function launchPin(pin: Pin): Promise<{ ok: boolean; error?: string }> {
  if (pin.kind === "store" && pin.appId) {
    try {
      await execFileAsync("explorer.exe", [`shell:AppsFolder\\${pin.appId}`], {
        windowsHide: true,
      });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to launch",
      };
    }
  }
  const result = await shell.openPath(pin.path);
  return result ? { ok: false, error: result } : { ok: true };
}

async function addPathPin(
  filePath: string,
  requested: "file" | "folder",
): Promise<{ ok: boolean; canceled?: boolean; error?: string; pin?: Pin }> {
  if (settings.pins.some((p) => p.path === filePath)) {
    return { ok: false, error: "Already pinned" };
  }
  let kind: Pin["kind"] = requested;
  try {
    const stat = fs.statSync(filePath);
    if (stat.isDirectory()) kind = "folder";
    else if (
      filePath.toLowerCase().endsWith(".lnk") ||
      filePath.toLowerCase().endsWith(".exe")
    ) {
      kind = "app";
    } else {
      kind = "file";
    }
  } catch {
    return { ok: false, error: "Path not found" };
  }

  const name =
    path.basename(filePath, path.extname(filePath)) || path.basename(filePath);
  const icon = await getIconDataUrl(
    filePath,
    kind === "folder" ? "folder" : "app",
  );
  const pin: Pin = {
    id: randomUUID(),
    kind,
    name,
    path: filePath,
    ...(icon ? { icon } : {}),
  };
  settings.pins = [...settings.pins, pin];
  persist();
  broadcastState();
  return { ok: true, pin };
}

function onDisplayChange(): void {
  const display = resolveDisplay(settings.displayId);
  if (settings.displayId != null && display.id !== settings.displayId) {
    settings.displayId = display.id;
    persist();
  }
  layoutWindow();
  broadcastState();
  rebuildTray();
}

app.on("second-instance", () => {
  if (!win) return;
  hoverExpanded = true;
  layoutWindow();
  win.focus();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
    win = null;
  }
});

app.on("before-quit", () => {
  if (statsTimer) clearInterval(statsTimer);
  if (hideTimer) clearTimeout(hideTimer);
  tray?.destroy();
  tray = null;
});

if (gotLock) {
  app.whenReady().then(async () => {
    settings = loadSettings();
    settings.pins = await hydratePinIcons(settings.pins);
    settings.displayId = resolveDisplay(settings.displayId).id;
    hoverExpanded = !settings.autohide;

    registerIpc();
    createWindow();
    createTray();
    layoutWindow();

    void refreshAppIndex(true);

    statsTimer = setInterval(() => {
      pushStats();
    }, 2000);

    screen.on("display-metrics-changed", onDisplayChange);
    screen.on("display-added", onDisplayChange);
    screen.on("display-removed", onDisplayChange);
  });
}
