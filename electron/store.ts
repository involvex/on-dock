import { app } from "electron";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_HOTKEY,
  DEFAULT_SETTINGS,
  FONT_SCALE_MAX,
  FONT_SCALE_MIN,
  type DockSettings,
  type DockTheme,
  type Edge,
  type Pin,
} from "./types";

const EDGES: Edge[] = ["top", "bottom", "left", "right"];
const THEMES: DockTheme[] = ["dark", "light"];

function settingsPath(): string {
  return path.join(app.getPath("userData"), "dock.json");
}

function isPin(value: unknown): value is Pin {
  if (!value || typeof value !== "object") return false;
  const pin = value as Pin;
  return (
    typeof pin.id === "string" &&
    typeof pin.name === "string" &&
    typeof pin.path === "string" &&
    (pin.kind === "app" ||
      pin.kind === "file" ||
      pin.kind === "folder" ||
      pin.kind === "store")
  );
}

function clampFontScale(value: unknown): number {
  const n = typeof value === "number" ? value : DEFAULT_SETTINGS.fontScale;
  if (!Number.isFinite(n)) return DEFAULT_SETTINGS.fontScale;
  return Math.min(
    FONT_SCALE_MAX,
    Math.max(FONT_SCALE_MIN, Math.round(n * 100) / 100),
  );
}

function sanitizeHotkey(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_HOTKEY;
  const trimmed = value.trim();
  if (trimmed.length === 0) return "";
  if (trimmed.length > 64) return DEFAULT_HOTKEY;
  return trimmed;
}

function sanitize(raw: unknown): DockSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SETTINGS, pins: [] };

  const data = raw as Partial<DockSettings>;
  const edge = EDGES.includes(data.edge as Edge)
    ? (data.edge as Edge)
    : DEFAULT_SETTINGS.edge;
  const displayId = typeof data.displayId === "number" ? data.displayId : null;
  const autohide = Boolean(data.autohide);
  const pins = Array.isArray(data.pins) ? data.pins.filter(isPin) : [];
  const theme = THEMES.includes(data.theme as DockTheme)
    ? (data.theme as DockTheme)
    : DEFAULT_SETTINGS.theme;
  const fontScale = clampFontScale(data.fontScale);
  const openAtLogin = Boolean(data.openAtLogin);
  const hotkey =
    "hotkey" in data ? sanitizeHotkey(data.hotkey) : DEFAULT_HOTKEY;

  return {
    edge,
    displayId,
    autohide,
    pins,
    theme,
    fontScale,
    openAtLogin,
    hotkey,
  };
}

export function loadSettings(): DockSettings {
  try {
    const file = settingsPath();
    if (!fs.existsSync(file)) {
      return { ...DEFAULT_SETTINGS, pins: [] };
    }
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as unknown;
    return sanitize(parsed);
  } catch {
    return { ...DEFAULT_SETTINGS, pins: [] };
  }
}

export function saveSettings(settings: DockSettings): void {
  const file = settingsPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const toSave: DockSettings = {
    edge: settings.edge,
    displayId: settings.displayId,
    autohide: settings.autohide,
    theme: settings.theme,
    fontScale: settings.fontScale,
    openAtLogin: settings.openAtLogin,
    hotkey: settings.hotkey,
    pins: settings.pins.map(({ id, kind, name, path: pinPath, appId }) => ({
      id,
      kind,
      name,
      path: pinPath,
      ...(appId ? { appId } : {}),
    })),
  };
  fs.writeFileSync(file, JSON.stringify(toSave, null, 2), "utf8");
}
