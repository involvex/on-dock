import { app } from "electron";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_SETTINGS,
  type DockSettings,
  type Edge,
  type Pin,
} from "./types";

const EDGES: Edge[] = ["top", "bottom", "left", "right"];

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

function sanitize(raw: unknown): DockSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SETTINGS, pins: [] };

  const data = raw as Partial<DockSettings>;
  const edge = EDGES.includes(data.edge as Edge)
    ? (data.edge as Edge)
    : DEFAULT_SETTINGS.edge;
  const displayId =
    typeof data.displayId === "number" ? data.displayId : null;
  const autohide = Boolean(data.autohide);
  const pins = Array.isArray(data.pins) ? data.pins.filter(isPin) : [];

  return { edge, displayId, autohide, pins };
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
