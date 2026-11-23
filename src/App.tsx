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

export default function App() {
  const [state, setState] = useState<DockClientState | null>(null);
  const [stats, setStats] = useState<StatsSnapshot | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const searchTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!window.dock) return;
    void window.dock.getState().then(setState);
    void window.dock.getStats().then(setStats);
    const unsubState = window.dock.onState(setState);
    const unsubStats = window.dock.onStats(setStats);
    return () => {
      unsubState();
      unsubStats();
    };
  }, []);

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
      return;
    }
    searchRef.current?.focus();
  }, [state?.panel]);

  const runSearch = useCallback((value: string) => {
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => {
      void window.dock.search(value).then(setResults);
    }, 120);
  }, []);

  const pins = state?.settings.pins ?? [];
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
    void window.dock.launchPin(pin.id);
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
    setDraggingId(id);
  };

  const onDragOver = (event: DragEvent, overId: string) => {
    if (!editMode) return;
    event.preventDefault();
    if (!draggingId || draggingId === overId) return;
    const ids = pins.map((p) => p.id);
    const from = ids.indexOf(draggingId);
    const to = ids.indexOf(overId);
    if (from < 0 || to < 0) return;
    ids.splice(from, 1);
    ids.splice(to, 0, draggingId);
    void window.dock.reorderPins(ids);
  };

  const onDragEnd = () => setDraggingId(null);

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
            Open OnDock through Electron (`npm run dev`).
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
                  if (e.key === "Escape") closePanel();
                  if (e.key === "Enter" && results[0]) {
                    void window.dock.launchSearch(results[0].id);
                    closePanel();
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
              {results.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="result-item"
                    onClick={() => {
                      void window.dock.launchSearch(item.id);
                      closePanel();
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
                    onClick={() => void window.dock.pinSearch(item.id)}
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
              onClick={() => void window.dock.addFile()}
            >
              App or file…
            </button>
            <button
              type="button"
              className="panel-action"
              onClick={() => void window.dock.addFolder()}
            >
              Folder…
            </button>
            <p className="panel-hint">Or use search to pin installed apps.</p>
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
        className="dock-bar"
        ref={rootRef}
        onContextMenu={onDockContext}
        title={
          editMode
            ? "Edit mode on — drag pins to sort. Right-click dock to exit."
            : "Right-click dock to toggle edit mode"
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
