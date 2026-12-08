import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
} from "react";
import type {
  DockClientState,
  DockTheme,
  Edge,
  Pin,
  SearchResult,
  StatsSnapshot,
} from "../electron/types";
import "./App.css";

function formatBytes(bytes: number): string {
  const gb = bytes / (1024 * 1024 * 1024);
  return `${gb.toFixed(1)}G`;
}

function formatMem(used: number, total: number): string {
  return `${formatBytes(used)} / ${formatBytes(total)}`;
}

function PinIcon({ pin }: { pin: Pin }) {
  if (pin.icon) {
    return <img className="pin-icon" src={pin.icon} alt="" draggable={false} />;
  }
  return (
    <span className="pin-fallback">{pin.name.slice(0, 1).toUpperCase()}</span>
  );
}

function eventToAccelerator(event: KeyboardEvent): string | null {
  if (["Control", "Alt", "Shift", "Meta"].includes(event.key)) return null;
  const parts: string[] = [];
  if (event.ctrlKey) parts.push("Control");
  if (event.altKey) parts.push("Alt");
  if (event.shiftKey) parts.push("Shift");
  if (event.metaKey) parts.push("Super");
  if (parts.length === 0) return null;

  const keyMap: Record<string, string> = {
    " ": "Space",
    ArrowUp: "Up",
    ArrowDown: "Down",
    ArrowLeft: "Left",
    ArrowRight: "Right",
    Escape: "Esc",
    "`": "`",
  };
  const mapped = keyMap[event.key];
  const key =
    mapped ?? (event.key.length === 1 ? event.key.toUpperCase() : event.key);
  parts.push(key);
  return parts.join("+");
}

export default function App() {
  const [state, setState] = useState<DockClientState | null>(null);
  const [stats, setStats] = useState<StatsSnapshot | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [draftOrder, setDraftOrder] = useState<string[] | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const [recordingHotkey, setRecordingHotkey] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const searchTimer = useRef<number | null>(null);
  const toastTimer = useRef<number | null>(null);
  const draftOrderRef = useRef<string[] | null>(null);
  const draggingIdRef = useRef<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2500);
  }, []);

  const reportResult = useCallback(
    (result: { ok: boolean; canceled?: boolean; error?: string }) => {
      if (result.ok || result.canceled) return;
      showToast(result.error ?? "Something went wrong");
    },
    [showToast],
  );

  useEffect(() => {
    if (!window.dock) return;
    void window.dock.getState().then(setState);
    void window.dock.getStats().then(setStats);
    const unsubState = window.dock.onState(setState);
    const unsubStats = window.dock.onStats(setStats);
    const unsubToast = window.dock.onToast(showToast);
    return () => {
      unsubState();
      unsubStats();
      unsubToast();
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, [showToast]);

  useEffect(() => {
    draggingIdRef.current = draggingId;
  }, [draggingId]);

  useEffect(() => {
    if (!recordingHotkey) return;
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") {
        setRecordingHotkey(false);
        return;
      }
      const accelerator = eventToAccelerator(event);
      if (!accelerator) return;
      setRecordingHotkey(false);
      void window.dock.setHotkey(accelerator).then((result) => {
        if (result.ok) {
          showToast(`Hotkey set to ${accelerator}`);
          return;
        }
        showToast(result.error ?? "Could not set hotkey");
      });
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [recordingHotkey, showToast]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || !window.dock) return;

    const measure = () => {
      const horizontal = state?.horizontal ?? true;
      const size = horizontal ? el.scrollWidth : el.scrollHeight;
      void window.dock.setContentLength(size + 24);
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [state?.horizontal, state?.settings.pins.length, state?.expanded]);

  useEffect(() => {
    if (state?.panel !== "search") {
      setQuery("");
      setResults([]);
      setSelectedIndex(0);
      return;
    }
    searchRef.current?.focus();
  }, [state?.panel]);

  useEffect(() => {
    if (draggingId) return;
    setDraftOrder(null);
  }, [state?.settings.pins, draggingId]);

  const runSearch = useCallback((value: string) => {
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => {
      void window.dock.search(value).then((next) => {
        setResults(next);
        setSelectedIndex(0);
      });
    }, 120);
  }, []);

  const pins = useMemo(() => {
    const base = state?.settings.pins ?? [];
    if (!draftOrder) return base;
    const map = new Map(base.map((p) => [p.id, p]));
    const ordered: Pin[] = [];
    for (const id of draftOrder) {
      const pin = map.get(id);
      if (pin) {
        ordered.push(pin);
        map.delete(id);
      }
    }
    for (const pin of map.values()) ordered.push(pin);
    return ordered;
  }, [draftOrder, state?.settings.pins]);

  const edge: Edge = state?.settings.edge ?? "bottom";
  const horizontal = state?.horizontal ?? true;
  const expanded = state?.expanded ?? true;
  const panel = state?.panel ?? "none";
  const editMode = state?.editMode ?? false;
  const theme: DockTheme = state?.settings.theme ?? "dark";
  const fontScale = state?.settings.fontScale ?? 1;

  const orientationClass = useMemo(() => {
    return [
      "dock-root",
      horizontal ? "horizontal" : "vertical",
      `edge-${edge}`,
      `theme-${theme}`,
      expanded ? "expanded" : "collapsed",
      panel !== "none" ? "panel-open" : "",
      editMode ? "edit-mode" : "",
    ]
      .filter(Boolean)
      .join(" ");
  }, [edge, editMode, expanded, horizontal, panel, theme]);

  const closePanel = () => {
    void window.dock.setPanel("none");
  };

  const openSearch = () => {
    void window.dock.setPanel("search");
    void window.dock.refreshApps();
  };

  const onPinClick = (pin: Pin) => {
    if (editMode) return;
    void window.dock.launchPin(pin.id).then(reportResult);
  };

  const onPinContext = (event: MouseEvent, pin: Pin) => {
    event.preventDefault();
    event.stopPropagation();
    void window.dock.pinContextMenu(pin.id);
  };

  const onDockContext = (event: MouseEvent) => {
    event.preventDefault();
    void window.dock.toggleEditMode();
  };

  const onDragStart = (id: string) => {
    if (!editMode) return;
    const order = pins.map((p) => p.id);
    draftOrderRef.current = order;
    setDraggingId(id);
    setDraftOrder(order);
  };

  const onDragOver = (event: DragEvent, overId: string) => {
    if (!editMode) return;
    event.preventDefault();
    if (!draggingId || draggingId === overId) return;
    setDraftOrder((prev) => {
      const ids = prev ?? pins.map((p) => p.id);
      const from = ids.indexOf(draggingId);
      const to = ids.indexOf(overId);
      if (from < 0 || to < 0 || from === to) return prev;
      const next = [...ids];
      next.splice(from, 1);
      next.splice(to, 0, draggingId);
      draftOrderRef.current = next;
      return next;
    });
  };

  const onDragEnd = () => {
    const order = draftOrderRef.current;
    if (order) {
      void window.dock.reorderPins(order);
    }
    draftOrderRef.current = null;
    setDraggingId(null);
    setDraftOrder(null);
  };

  const hasExternalFiles = (event: DragEvent) => {
    if (draggingIdRef.current) return false;
    return [...event.dataTransfer.types].includes("Files");
  };

  const onBarDragEnter = (event: DragEvent) => {
    if (!hasExternalFiles(event)) return;
    event.preventDefault();
    setDropActive(true);
  };

  const onBarDragOver = (event: DragEvent) => {
    if (!hasExternalFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setDropActive(true);
  };

  const onBarDragLeave = (event: DragEvent) => {
    if (!hasExternalFiles(event)) return;
    const related = event.relatedTarget as Node | null;
    if (related && event.currentTarget.contains(related)) return;
    setDropActive(false);
  };

  const onBarDrop = (event: DragEvent) => {
    if (!hasExternalFiles(event)) return;
    event.preventDefault();
    setDropActive(false);
    const files = [...event.dataTransfer.files];
    const paths = files
      .map((file) => window.dock.getPathForFile(file))
      .filter((p) => typeof p === "string" && p.length > 0);
    if (paths.length === 0) {
      showToast("Could not read dropped files");
      return;
    }
    void window.dock.addPaths(paths).then((result) => {
      if (result.ok) {
        const n = result.added ?? paths.length;
        showToast(n === 1 ? "Pinned 1 item" : `Pinned ${n} items`);
        return;
      }
      reportResult(result);
    });
  };

  const launchSelected = () => {
    const item = results[selectedIndex] ?? results[0];
    if (!item) return;
    void window.dock.launchSearch(item.id).then((result) => {
      reportResult(result);
      if (result.ok) closePanel();
    });
  };

  const batteryLabel = (() => {
    if (!stats) return "…";
    if (!stats.battery.hasBattery) return "AC";
    const pct = stats.battery.percent ?? 0;
    return `${stats.battery.charging ? "⚡" : "🔋"}${pct}%`;
  })();

  if (!window.dock) {
    return (
      <div className="dock-root horizontal expanded theme-dark">
        <div className="dock-bar">
          <span className="stats">
            Open OnDock through Electron (`bun run dev`).
          </span>
        </div>
      </div>
    );
  }

  if (!expanded) {
    return (
      <div
        className="hit-strip"
        onMouseEnter={() => void window.dock.pointer(true)}
        onMouseLeave={() => void window.dock.pointer(false)}
      />
    );
  }

  return (
    <div
      className={orientationClass}
      style={{ fontSize: `${fontScale}rem` }}
      onMouseEnter={() => void window.dock.pointer(true)}
      onMouseLeave={() => void window.dock.pointer(false)}
    >
      {toast ? <div className="dock-toast">{toast}</div> : null}

      <div
        className={`side-panel ${panel !== "none" ? "visible" : ""}`}
        aria-hidden={panel === "none"}
      >
        {panel === "search" ? (
          <>
            <div className="search-row">
              <input
                ref={searchRef}
                className="search-input"
                placeholder="Search apps…"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  runSearch(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    closePanel();
                    return;
                  }
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    if (results.length === 0) return;
                    setSelectedIndex((i) => (i + 1) % results.length);
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    if (results.length === 0) return;
                    setSelectedIndex(
                      (i) => (i - 1 + results.length) % results.length,
                    );
                    return;
                  }
                  if (e.key === "Enter") {
                    e.preventDefault();
                    launchSelected();
                  }
                }}
              />
              <button
                className="icon-btn"
                type="button"
                onClick={closePanel}
                title="Close"
              >
                ✕
              </button>
            </div>
            <ul className="results">
              {results.map((item, index) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`result-item ${index === selectedIndex ? "selected" : ""}`}
                    onMouseEnter={() => setSelectedIndex(index)}
                    onClick={() => {
                      void window.dock.launchSearch(item.id).then((result) => {
                        reportResult(result);
                        if (result.ok) closePanel();
                      });
                    }}
                  >
                    {item.icon ? (
                      <img src={item.icon} alt="" className="pin-icon" />
                    ) : (
                      <span className="pin-fallback">
                        {item.name.slice(0, 1)}
                      </span>
                    )}
                    <span className="result-name">{item.name}</span>
                    <span className="result-kind">{item.kind}</span>
                  </button>
                  <button
                    type="button"
                    className="pin-add"
                    title="Pin"
                    onClick={() =>
                      void window.dock.pinSearch(item.id).then((result) => {
                        if (result.ok) {
                          showToast(`Pinned ${item.name}`);
                          return;
                        }
                        reportResult(result);
                      })
                    }
                  >
                    ＋
                  </button>
                </li>
              ))}
              {query && results.length === 0 ? (
                <li className="empty">No matches</li>
              ) : null}
            </ul>
          </>
        ) : null}

        {panel === "add" ? (
          <div className="panel-stack">
            <div className="panel-header">
              <strong>Add pin</strong>
              <button type="button" className="icon-btn" onClick={closePanel}>
                ✕
              </button>
            </div>
            <button
              type="button"
              className="panel-action"
              onClick={() => void window.dock.addFile().then(reportResult)}
            >
              App or file…
            </button>
            <button
              type="button"
              className="panel-action"
              onClick={() => void window.dock.addFolder().then(reportResult)}
            >
              Folder…
            </button>
            <p className="panel-hint">
              Or drop files onto the dock, or search to pin installed apps.
            </p>
          </div>
        ) : null}

        {panel === "settings" && state ? (
          <div className="panel-stack settings-panel">
            <div className="panel-header">
              <strong>Settings</strong>
              <button type="button" className="icon-btn" onClick={closePanel}>
                ✕
              </button>
            </div>

            <div className="popup-section">Appearance</div>
            <div className="seg">
              {(["dark", "light"] as DockTheme[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={theme === t ? "active" : ""}
                  onClick={() => void window.dock.setTheme(t)}
                >
                  {t[0]!.toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>

            <label className="slider-row">
              <span>Font size</span>
              <input
                type="range"
                min={0.85}
                max={1.35}
                step={0.05}
                value={fontScale}
                onChange={(e) =>
                  void window.dock.setFontScale(Number(e.target.value))
                }
              />
              <span className="slider-value">
                {Math.round(fontScale * 100)}%
              </span>
            </label>

            <div className="popup-section">Layout</div>
            <div className="seg">
              {(["bottom", "top", "left", "right"] as Edge[]).map((e) => (
                <button
                  key={e}
                  type="button"
                  className={state.settings.edge === e ? "active" : ""}
                  onClick={() => void window.dock.setEdge(e)}
                >
                  {e[0]!.toUpperCase() + e.slice(1)}
                </button>
              ))}
            </div>

            <div className="popup-section">Monitor</div>
            {state.displays.map((d) => (
              <button
                key={d.id}
                type="button"
                className={`panel-action ${
                  state.settings.displayId === d.id ||
                  (state.settings.displayId == null && d.primary)
                    ? "active"
                    : ""
                }`}
                onClick={() => void window.dock.setDisplay(d.id)}
              >
                {d.primary ? `${d.label} (Primary)` : d.label}
              </button>
            ))}

            <label className="check">
              <input
                type="checkbox"
                checked={state.settings.autohide}
                onChange={(e) => void window.dock.setAutohide(e.target.checked)}
              />
              Autohide
            </label>

            <label className="check">
              <input
                type="checkbox"
                checked={editMode}
                onChange={(e) => void window.dock.setEditMode(e.target.checked)}
              />
              Edit mode (drag to sort)
            </label>

            <div className="popup-section">Presence</div>
            <label className="check">
              <input
                type="checkbox"
                checked={state.settings.openAtLogin}
                onChange={(e) =>
                  void window.dock.setOpenAtLogin(e.target.checked)
                }
              />
              Start with Windows
            </label>
            <p className="panel-hint">
              Applies reliably for installed builds; the preference still saves
              in development.
            </p>

            <div className="hotkey-row">
              <span>Global hotkey</span>
              <button
                type="button"
                className={`panel-action hotkey-btn ${recordingHotkey ? "recording" : ""}`}
                onClick={() => setRecordingHotkey((v) => !v)}
              >
                {recordingHotkey
                  ? "Press keys… (Esc cancels)"
                  : state.settings.hotkey || "Not set"}
              </button>
              {state.settings.hotkey ? (
                <button
                  type="button"
                  className="icon-btn"
                  title="Clear hotkey"
                  onClick={() => {
                    setRecordingHotkey(false);
                    void window.dock.setHotkey("").then((result) => {
                      if (result.ok) showToast("Hotkey cleared");
                      else showToast(result.error ?? "Could not clear hotkey");
                    });
                  }}
                >
                  ×
                </button>
              ) : null}
            </div>
            <p className="panel-hint">
              Expands and focuses the dock from any app.
            </p>

            <button
              type="button"
              className="panel-action danger"
              onClick={() => void window.dock.quit()}
            >
              Quit OnDock
            </button>
          </div>
        ) : null}
      </div>

      <div
        className={`dock-bar ${dropActive ? "drop-active" : ""}`}
        ref={rootRef}
        onContextMenu={onDockContext}
        onDragEnter={onBarDragEnter}
        onDragOver={onBarDragOver}
        onDragLeave={onBarDragLeave}
        onDrop={onBarDrop}
        title={
          dropActive
            ? "Drop to pin"
            : editMode
              ? "Edit mode on — drag pins to sort. Right-click dock to exit."
              : "Right-click dock to toggle edit mode · Drop files to pin"
        }
      >
        {editMode ? <div className="edit-badge">Edit</div> : null}

        <button
          type="button"
          className={`icon-btn search-toggle ${panel === "search" ? "active" : ""}`}
          title="Search"
          onClick={() => (panel === "search" ? closePanel() : openSearch())}
        >
          ⌕
        </button>

        <div className="pins">
          {pins.map((pin) => (
            <div key={pin.id} className="pin-wrap">
              <button
                type="button"
                className={`pin ${draggingId === pin.id ? "dragging" : ""} ${editMode ? "editable" : ""}`}
                title={
                  editMode
                    ? `${pin.name}\nDrag to reorder · Right-click for options`
                    : `${pin.name}\nRight-click to remove`
                }
                draggable={editMode}
                onDragStart={() => onDragStart(pin.id)}
                onDragOver={(e) => onDragOver(e, pin.id)}
                onDragEnd={onDragEnd}
                onClick={() => onPinClick(pin)}
                onContextMenu={(e) => onPinContext(e, pin)}
              >
                <PinIcon pin={pin} />
              </button>
              {editMode ? (
                <button
                  type="button"
                  className="pin-remove"
                  title={`Remove ${pin.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    void window.dock.removePin(pin.id);
                  }}
                >
                  ×
                </button>
              ) : null}
            </div>
          ))}
        </div>

        <button
          type="button"
          className={`icon-btn ${panel === "add" ? "active" : ""}`}
          title="Add pin"
          onClick={() =>
            void window.dock.setPanel(panel === "add" ? "none" : "add")
          }
        >
          ＋
        </button>

        <div className="stats" title="System stats">
          <span>CPU {stats ? `${stats.cpu.toFixed(0)}%` : "…"}</span>
          <span>
            RAM {stats ? formatMem(stats.memoryUsed, stats.memoryTotal) : "…"}
          </span>
          <span>{batteryLabel}</span>
        </div>

        <button
          type="button"
          className={`icon-btn ${panel === "settings" ? "active" : ""}`}
          title="Settings"
          onClick={() =>
            void window.dock.setPanel(
              panel === "settings" ? "none" : "settings",
            )
          }
        >
          ⚙
        </button>
      </div>
    </div>
  );
}
