let electron = require("electron");
// electron/preload.ts
electron.contextBridge.exposeInMainWorld("dock", {
  getState: () => electron.ipcRenderer.invoke("dock:get-state"),
  setEdge: (edge) => electron.ipcRenderer.invoke("dock:set-edge", edge),
  setDisplay: (displayId) =>
    electron.ipcRenderer.invoke("dock:set-display", displayId),
  setAutohide: (autohide) =>
    electron.ipcRenderer.invoke("dock:set-autohide", autohide),
  setSearchOpen: (open) =>
    electron.ipcRenderer.invoke("dock:set-search-open", open),
  setContentLength: (length) =>
    electron.ipcRenderer.invoke("dock:set-content-length", length),
  pointer: (over) => electron.ipcRenderer.invoke("dock:pointer", over),
  search: (query) => electron.ipcRenderer.invoke("dock:search", query),
  refreshApps: () => electron.ipcRenderer.invoke("dock:refresh-apps"),
  launchPin: (id) => electron.ipcRenderer.invoke("dock:launch-pin", id),
  launchSearch: (id) => electron.ipcRenderer.invoke("dock:launch-search", id),
  pinSearch: (id) => electron.ipcRenderer.invoke("dock:pin-search", id),
  addFile: () => electron.ipcRenderer.invoke("dock:add-file"),
  addFolder: () => electron.ipcRenderer.invoke("dock:add-folder"),
  removePin: (id) => electron.ipcRenderer.invoke("dock:remove-pin", id),
  reorderPins: (orderedIds) =>
    electron.ipcRenderer.invoke("dock:reorder-pins", orderedIds),
  getStats: () => electron.ipcRenderer.invoke("dock:get-stats"),
  quit: () => electron.ipcRenderer.invoke("dock:quit"),
  onState: (handler) => {
    const listener = (_event, state) => {
      handler(state);
    };
    electron.ipcRenderer.on("dock:state", listener);
    return () => {
      electron.ipcRenderer.off("dock:state", listener);
    };
  },
  onStats: (handler) => {
    const listener = (_event, stats) => {
      handler(stats);
    };
    electron.ipcRenderer.on("dock:stats", listener);
    return () => {
      electron.ipcRenderer.off("dock:stats", listener);
    };
  },
});
