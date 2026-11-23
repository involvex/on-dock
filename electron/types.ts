export type Edge = "top" | "bottom" | "left" | "right";

export type PinKind = "app" | "file" | "folder" | "store";

export type Pin = {
  id: string;
  kind: PinKind;
  name: string;
  path: string;
  appId?: string;
  icon?: string;
};

export type DockSettings = {
  edge: Edge;
  displayId: number | null;
  autohide: boolean;
  pins: Pin[];
};

export type StatsSnapshot = {
  cpu: number;
  memoryUsed: number;
  memoryTotal: number;
  battery: {
    hasBattery: boolean;
    percent: number | null;
    charging: boolean;
  };
};

export type SearchResult = {
  id: string;
  kind: "app" | "store";
  name: string;
  path: string;
  appId?: string;
  icon?: string;
};

export type DisplayInfo = {
  id: number;
  label: string;
  bounds: { x: number; y: number; width: number; height: number };
  primary: boolean;
};

export type DockClientState = {
  settings: {
    edge: Edge;
    displayId: number | null;
    autohide: boolean;
    pins: Pin[];
  };
  displays: DisplayInfo[];
  searchOpen: boolean;
  expanded: boolean;
  horizontal: boolean;
};

export const DEFAULT_SETTINGS: DockSettings = {
  edge: "bottom",
  displayId: null,
  autohide: false,
  pins: [],
};

export const DOCK_THICKNESS = 56;
export const DOCK_MARGIN = 8;
export const AUTOHIDE_STRIP = 4;
export const SEARCH_PANEL_SIZE = 280;
export const MAX_DOCK_LENGTH_RATIO = 0.9;
