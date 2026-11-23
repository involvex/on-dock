import { screen, type BrowserWindow, type Display } from "electron";
import {
  AUTOHIDE_STRIP,
  DOCK_MARGIN,
  DOCK_THICKNESS,
  MAX_DOCK_LENGTH_RATIO,
  PANEL_SIZE,
  type Edge,
} from "./types";

export type PlacementOptions = {
  edge: Edge;
  displayId: number | null;
  /** Any open inward panel (search / settings / add). */
  panelOpen: boolean;
  /** False when autohide has collapsed the dock to a thin hit strip. */
  expanded: boolean;
  contentLength: number;
};

export function resolveDisplay(displayId: number | null): Display {
  const displays = screen.getAllDisplays();
  if (displayId != null) {
    const match = displays.find((d) => d.id === displayId);
    if (match) return match;
  }
  return screen.getPrimaryDisplay();
}

export function listDisplays(): Array<{
  id: number;
  label: string;
  bounds: { x: number; y: number; width: number; height: number };
  primary: boolean;
}> {
  const primaryId = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, index) => ({
    id: d.id,
    label: d.label || `Display ${index + 1}`,
    bounds: {
      x: d.bounds.x,
      y: d.bounds.y,
      width: d.bounds.width,
      height: d.bounds.height,
    },
    primary: d.id === primaryId,
  }));
}

export function computeBounds(options: PlacementOptions): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const display = resolveDisplay(options.displayId);
  const { workArea } = display;
  const horizontal = options.edge === "top" || options.edge === "bottom";
  const thickness = options.expanded ? DOCK_THICKNESS : AUTOHIDE_STRIP;
  const panelExtra = options.panelOpen && options.expanded ? PANEL_SIZE : 0;

  if (horizontal) {
    const maxLength = Math.floor(workArea.width * MAX_DOCK_LENGTH_RATIO);
    const length = Math.min(Math.max(options.contentLength, 360), maxLength);
    const height = thickness + panelExtra;
    const x = workArea.x + Math.round((workArea.width - length) / 2);
    const y =
      options.edge === "bottom"
        ? workArea.y +
          workArea.height -
          height -
          (options.expanded ? DOCK_MARGIN : 0)
        : workArea.y + (options.expanded ? DOCK_MARGIN : 0);
    return { x, y, width: length, height };
  }

  const maxLength = Math.floor(workArea.height * MAX_DOCK_LENGTH_RATIO);
  const length = Math.min(Math.max(options.contentLength, 300), maxLength);
  const width = thickness + panelExtra;
  const y = workArea.y + Math.round((workArea.height - length) / 2);
  const x =
    options.edge === "right"
      ? workArea.x +
        workArea.width -
        width -
        (options.expanded ? DOCK_MARGIN : 0)
      : workArea.x + (options.expanded ? DOCK_MARGIN : 0);
  return { x, y, width, height: length };
}

export function applyPlacement(
  win: BrowserWindow,
  options: PlacementOptions,
): void {
  const bounds = computeBounds(options);
  win.setBounds(bounds, false);
}
