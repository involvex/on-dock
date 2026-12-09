import {
  app,
  BrowserWindow,
  Menu,
  Tray,
  dialog,
  globalShortcut,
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
import { createAppIcon, createTrayIcon, getIconDataUrl } from "./icons";
import { applyPlacement, listDisplays, resolveDisplay } from "./placement";
import { sampleStats } from "./stats";
import { loadSettings, saveSettings } from "./store";
import {
  FONT_SCALE_MAX,
  FONT_SCALE_MIN,
  type DockSettings,
  type DockTheme,
  type Edge,
  type PanelKind,
  type Pin,
  type StatsSnapshot,
} from "./types";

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
let panel: PanelKind = "none";
let editMode = false;
let expanded = true;
let contentLength = 420;
let hoverExpanded = true;
let statsTimer: NodeJS.Timeout | null = null;
let hideTimer: NodeJS.Timeout | null = null;
let lastStats: StatsSnapshot | null = null;
let registeredHotkey = "";

function persist(): void {
  saveSettings(settings);
}

function pushToast(message: string): void {
  win?.webContents.send("dock:toast", message);
}

function summonDock(): void {
  if (!win) return;
  if (settings.autohide) hoverExpanded = true;
  layoutWindow();
  broadcastState();
  win.showInactive();
  win.focus();
}

function applyOpenAtLogin(enabled: boolean): void {
  try {
    app.setLoginItemSettings({
      openAtLogin: enabled,
      path: process.execPath,
    });
  } catch (err) {
    console.error("[ondock] setLoginItemSettings failed", err);
  }
}

function unregisterHotkey(): void {
  if (registeredHotkey) {
    try {
      globalShortcut.unregister(registeredHotkey);
    } catch {
      /* ignore */
    }
  }
  registeredHotkey = "";
}

function registerHotkey(accelerator: string): { ok: boolean; error?: string } {
  unregisterHotkey();
  const trimmed = accelerator.trim();
  if (!trimmed) {
    return { ok: true };
  }
  try {
    const ok = globalShortcut.register(trimmed, () => {
      summonDock();
    });
    if (!ok) {
      return {
        ok: false,
        error: `Hotkey ${trimmed} is already in use`,
      };
    }
    registeredHotkey = trimmed;
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : `Failed to register hotkey ${trimmed}`,
    };
  }
}

function isHorizontal(): boolean {
  return settings.edge === "top" || settings.edge === "bottom";
}

function currentExpanded(): boolean {
  if (!settings.autohide) return true;
  return hoverExpanded;
}

function panelOpen(): boolean {
  return panel !== "none";
}

function publicSettings() {
  return {
    edge: settings.edge,
    displayId: settings.displayId,
    autohide: settings.autohide,
    pins: settings.pins,
    theme: settings.theme,
    fontScale: settings.fontScale,
    openAtLogin: settings.openAtLogin,
    hotkey: settings.hotkey,
  };
}

function clientState() {
  return {
    settings: publicSettings(),
    displays: listDisplays(),
    panel,
    editMode,
    expanded: currentExpanded(),
    horizontal: isHorizontal(),
  };
}

function layoutWindow(): void {
  if (!win) return;
  expanded = currentExpanded();
  applyPlacement(win, {
    edge: settings.edge,
    displayId: settings.displayId,
    panelOpen: panelOpen(),
    expanded,
    contentLength,
  });
}

function broadcastState(): void {
  win?.webContents.send("dock:state", clientState());
}

function setPanel(next: PanelKind): void {
  panel = next;
  if (panel !== "none" && settings.autohide) hoverExpanded = true;
  layoutWindow();
  broadcastState();
}

async function hydratePinIcons(pins: Pin[]): Promise<Pin[]> {
  const out: Pin[] = [];
  for (const pin of pins) {
    const icon =
      pin.icon ??
      (await getIconDataUrl(
        pin.path,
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
      label: "Edit mode",
      type: "checkbox",
      checked: editMode,
      click: (item) => {
        editMode = item.checked;
        broadcastState();
        rebuildTray();
      },
    },
    {
      label: "Settings…",
      click: () => {
        hoverExpanded = true;
        setPanel("settings");
        win?.focus();
      },
    },
    { type: "separator" },
    {
      label: "Edge",
      submenu: edges.map((edge) => ({
        label: edge[0]!.toUpperCase() + edge.slice(1),
        type: "radio",
        checked: settings.edge === edge,
        click: () => {
          settings.edge = edge;
          panel = "none";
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
        rebuildTray();
      },
    },
    {
      label: "Start with Windows",
      type: "checkbox",
      checked: settings.openAtLogin,
      click: (item) => {
        settings.openAtLogin = item.checked;
        applyOpenAtLogin(settings.openAtLogin);
        persist();
        broadcastState();
        rebuildTray();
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
  const icon = createTrayIcon();
  tray = new Tray(icon);
  tray.setToolTip("OnDock");
  tray.setContextMenu(buildTrayMenu());
  if (process.platform === "win32") {
    tray.setIgnoreDoubleClickEvents(true);
  }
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
      if (panelOpen()) return;
      hoverExpanded = false;
      panel = "none";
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
    icon: createAppIcon(),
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
  ipcMain.handle("dock:get-state", () => clientState());

  ipcMain.handle("dock:set-edge", (_e, edge: Edge) => {
    if (!["top", "bottom", "left", "right"].includes(edge)) return;
    settings.edge = edge;
    panel = "none";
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

  ipcMain.handle("dock:set-open-at-login", (_e, enabled: boolean) => {
    settings.openAtLogin = Boolean(enabled);
    applyOpenAtLogin(settings.openAtLogin);
    persist();
    broadcastState();
    rebuildTray();
  });

  ipcMain.handle("dock:set-hotkey", (_e, accelerator: unknown) => {
    if (typeof accelerator !== "string") {
      return { ok: false, error: "Invalid hotkey" };
    }
    const next = accelerator.trim().slice(0, 64);
    const previous = settings.hotkey;
    const result = registerHotkey(next);
    if (!result.ok) {
      // Restore previous binding when the new one fails.
      const restored = registerHotkey(previous);
      if (!restored.ok && previous) {
        unregisterHotkey();
      }
      return result;
    }
    settings.hotkey = next;
    persist();
    broadcastState();
    return { ok: true };
  });

  ipcMain.handle("dock:set-theme", (_e, theme: DockTheme) => {
    if (theme !== "dark" && theme !== "light") return;
    settings.theme = theme;
    persist();
    broadcastState();
  });

  ipcMain.handle("dock:set-font-scale", (_e, scale: number) => {
    if (typeof scale !== "number" || !Number.isFinite(scale)) return;
    settings.fontScale = Math.min(
      FONT_SCALE_MAX,
      Math.max(FONT_SCALE_MIN, Math.round(scale * 100) / 100),
    );
    persist();
    broadcastState();
  });

  ipcMain.handle("dock:set-panel", (_e, next: PanelKind) => {
    if (!["none", "search", "settings", "add"].includes(next)) return;
    setPanel(next);
  });

  ipcMain.handle("dock:set-edit-mode", (_e, enabled: boolean) => {
    editMode = Boolean(enabled);
    broadcastState();
    rebuildTray();
  });

  ipcMain.handle("dock:toggle-edit-mode", () => {
    editMode = !editMode;
    broadcastState();
    rebuildTray();
    return { editMode };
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
        if (panelOpen()) return;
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
    const indexed = getIndexedApp(id);
    if (!indexed) return { ok: false, error: "App not found" };
    if (
      settings.pins.some((p) => p.path === indexed.path || p.id === indexed.id)
    ) {
      return { ok: false, error: "Already pinned" };
    }
    const icon = await getIconDataUrl(
      indexed.path,
      indexed.kind === "store" ? "store" : "app",
    );
    const pin: Pin = {
      id: randomUUID(),
      kind: indexed.kind,
      name: indexed.name,
      path: indexed.path,
      ...(indexed.appId ? { appId: indexed.appId } : {}),
      ...(icon ? { icon } : {}),
    };
    settings.pins = [...settings.pins, pin];
    persist();
    broadcastState();
    return { ok: true, pin };
  });

  ipcMain.handle("dock:add-file", async () => {
    panel = "none";
    layoutWindow();
    broadcastState();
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
    return addPathPin(result.filePaths[0]!, "file");
  });

  ipcMain.handle("dock:add-folder", async () => {
    panel = "none";
    layoutWindow();
    broadcastState();
    const result = await dialog.showOpenDialog({
      title: "Pin folder",
      properties: ["openDirectory"],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    return addPathPin(result.filePaths[0]!, "folder");
  });

  ipcMain.handle("dock:add-paths", async (_e, rawPaths: unknown) => {
    if (!Array.isArray(rawPaths)) {
      return { ok: false, error: "Invalid paths", added: 0 };
    }
    const paths = rawPaths.filter(
      (p): p is string => typeof p === "string" && p.length > 0,
    );
    if (paths.length === 0) {
      return { ok: false, error: "No files dropped", added: 0 };
    }
    let added = 0;
    let lastError: string | undefined;
    for (const filePath of paths) {
      const result = await addPathPin(filePath, "file");
      if (result.ok) added += 1;
      else if (result.error) lastError = result.error;
    }
    if (added === 0) {
      return { ok: false, error: lastError ?? "Nothing pinned", added: 0 };
    }
    return {
      ok: true,
      added,
      ...(lastError ? { error: lastError } : {}),
    };
  });

  ipcMain.handle("dock:remove-pin", (_e, id: string) => {
    settings.pins = settings.pins.filter((p) => p.id !== id);
    persist();
    broadcastState();
    return { ok: true };
  });

  ipcMain.handle("dock:pin-context-menu", (_e, id: string) => {
    const pin = settings.pins.find((p) => p.id === id);
    if (!pin || !win) return { ok: false };
    const menu = Menu.buildFromTemplate([
      {
        label: pin.name,
        enabled: false,
      },
      { type: "separator" },
      {
        label: editMode ? "Done editing" : "Edit mode",
        click: () => {
          editMode = !editMode;
          broadcastState();
          rebuildTray();
        },
      },
      {
        label: "Remove from dock",
        click: () => {
          settings.pins = settings.pins.filter((p) => p.id !== id);
          persist();
          broadcastState();
        },
      },
    ]);
    menu.popup({ window: win });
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
  unregisterHotkey();
  tray?.destroy();
  tray = null;
});

app.on("will-quit", () => {
  unregisterHotkey();
});

if (gotLock) {
  app.whenReady().then(async () => {
    settings = loadSettings();
    settings.pins = await hydratePinIcons(settings.pins);
    settings.displayId = resolveDisplay(settings.displayId).id;
    hoverExpanded = !settings.autohide;

    applyOpenAtLogin(settings.openAtLogin);

    registerIpc();
    createWindow();
    createTray();
    layoutWindow();

    const hotkeyResult = registerHotkey(settings.hotkey);
    win?.webContents.once("did-finish-load", () => {
      if (!hotkeyResult.ok) {
        pushToast(hotkeyResult.error ?? "Hotkey unavailable");
      }
    });

    void refreshAppIndex(true);

    statsTimer = setInterval(() => {
      pushStats();
    }, 2000);

    screen.on("display-metrics-changed", onDisplayChange);
    screen.on("display-added", onDisplayChange);
    screen.on("display-removed", onDisplayChange);
  });
}
