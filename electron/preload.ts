import { contextBridge, ipcRenderer, webUtils } from "electron";
import type {
  DockClientState,
  DockTheme,
  Edge,
  PanelKind,
  Pin,
  SearchResult,
  StatsSnapshot,
} from "./types";

const dock = {
  getState: (): Promise<DockClientState> =>
    ipcRenderer.invoke("dock:get-state"),
  setEdge: (edge: Edge): Promise<void> =>
    ipcRenderer.invoke("dock:set-edge", edge),
  setDisplay: (displayId: number): Promise<void> =>
    ipcRenderer.invoke("dock:set-display", displayId),
  setAutohide: (autohide: boolean): Promise<void> =>
    ipcRenderer.invoke("dock:set-autohide", autohide),
  setOpenAtLogin: (enabled: boolean): Promise<void> =>
    ipcRenderer.invoke("dock:set-open-at-login", enabled),
  setHotkey: (accelerator: string): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke("dock:set-hotkey", accelerator),
  setTheme: (theme: DockTheme): Promise<void> =>
    ipcRenderer.invoke("dock:set-theme", theme),
  setFontScale: (scale: number): Promise<void> =>
    ipcRenderer.invoke("dock:set-font-scale", scale),
  setPanel: (panel: PanelKind): Promise<void> =>
    ipcRenderer.invoke("dock:set-panel", panel),
  setEditMode: (enabled: boolean): Promise<void> =>
    ipcRenderer.invoke("dock:set-edit-mode", enabled),
  toggleEditMode: (): Promise<{ editMode: boolean }> =>
    ipcRenderer.invoke("dock:toggle-edit-mode"),
  setContentLength: (length: number): Promise<void> =>
    ipcRenderer.invoke("dock:set-content-length", length),
  pointer: (over: boolean): Promise<void> =>
    ipcRenderer.invoke("dock:pointer", over),
  search: (query: string): Promise<SearchResult[]> =>
    ipcRenderer.invoke("dock:search", query),
  refreshApps: (): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke("dock:refresh-apps"),
  launchPin: (id: string): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke("dock:launch-pin", id),
  launchSearch: (id: string): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke("dock:launch-search", id),
  pinSearch: (
    id: string,
  ): Promise<{ ok: boolean; error?: string; pin?: Pin }> =>
    ipcRenderer.invoke("dock:pin-search", id),
  addFile: (): Promise<{
    ok: boolean;
    canceled?: boolean;
    error?: string;
    pin?: Pin;
  }> => ipcRenderer.invoke("dock:add-file"),
  addFolder: (): Promise<{
    ok: boolean;
    canceled?: boolean;
    error?: string;
    pin?: Pin;
  }> => ipcRenderer.invoke("dock:add-folder"),
  addPaths: (
    paths: string[],
  ): Promise<{ ok: boolean; error?: string; added?: number }> =>
    ipcRenderer.invoke("dock:add-paths", paths),
  getPathForFile: (file: File): string => webUtils.getPathForFile(file),
  removePin: (id: string): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke("dock:remove-pin", id),
  pinContextMenu: (id: string): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke("dock:pin-context-menu", id),
  reorderPins: (orderedIds: string[]): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke("dock:reorder-pins", orderedIds),
  getStats: (): Promise<StatsSnapshot> => ipcRenderer.invoke("dock:get-stats"),
  quit: (): Promise<void> => ipcRenderer.invoke("dock:quit"),
  onState: (handler: (state: DockClientState) => void): (() => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      state: DockClientState,
    ) => {
      handler(state);
    };
    ipcRenderer.on("dock:state", listener);
    return () => {
      ipcRenderer.off("dock:state", listener);
    };
  },
  onStats: (handler: (stats: StatsSnapshot) => void): (() => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      stats: StatsSnapshot,
    ) => {
      handler(stats);
    };
    ipcRenderer.on("dock:stats", listener);
    return () => {
      ipcRenderer.off("dock:stats", listener);
    };
  },
  onToast: (handler: (message: string) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, message: string) => {
      if (typeof message === "string") handler(message);
    };
    ipcRenderer.on("dock:toast", listener);
    return () => {
      ipcRenderer.off("dock:toast", listener);
    };
  },
};

contextBridge.exposeInMainWorld("dock", dock);

export type DockApi = typeof dock;
