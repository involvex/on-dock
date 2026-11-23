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
  const [menuOpen, setMenuOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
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
    if (!state?.searchOpen) {
      setQuery("");
      setResults([]);
      return;
    }
    searchRef.current?.focus();
  }, [state?.searchOpen]);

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
  const searchOpen = state?.searchOpen ?? false;

  const orientationClass = useMemo(() => {
    return [
      "dock-root",
      horizontal ? "horizontal" : "vertical",
      `edge-${edge}`,
      expanded ? "expanded" : "collapsed",
      searchOpen ? "search-open" : "",
    ]
      .filter(Boolean)
      .join(" ");
  }, [edge, expanded, horizontal, searchOpen]);

  const onSearchChange = (value: string) => {
    setQuery(value);
    runSearch(value);
  };

  const openSearch = () => {
    void window.dock.setSearchOpen(true);
    void window.dock.refreshApps();
  };

  const closeSearch = () => {
    void window.dock.setSearchOpen(false);
    setQuery("");
    setResults([]);
  };

  const onPinClick = (pin: Pin) => {
    void window.dock.launchPin(pin.id);
  };

  const onPinContext = (event: MouseEvent, pin: Pin) => {
    event.preventDefault();
    void window.dock.removePin(pin.id);
  };

  const onDragStart = (id: string) => setDraggingId(id);
  const onDragOver = (event: DragEvent, overId: string) => {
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
      <div className="dock-root horizontal expanded">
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
      onMouseEnter={() => void window.dock.pointer(true)}
      onMouseLeave={() => {
        void window.dock.pointer(false);
        setMenuOpen(false);
        setAddOpen(false);
      }}
    >
      <div
        className={`search-panel ${searchOpen ? "visible" : ""}`}
        aria-hidden={!searchOpen}
      >
        <div className="search-row">
          <input
            ref={searchRef}
            className="search-input"
            placeholder="Search apps…"
            value={query}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") closeSearch();
              if (e.key === "Enter" && results[0]) {
                void window.dock.launchSearch(results[0].id);
                closeSearch();
              }
            }}
          />
          <button
            className="icon-btn"
            type="button"
            onClick={closeSearch}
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
                  closeSearch();
                }}
              >
                {item.icon ? (
                  <img src={item.icon} alt="" className="pin-icon" />
                ) : (
                  <span className="pin-fallback">{item.name.slice(0, 1)}</span>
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
      </div>

      <div className="dock-bar" ref={rootRef}>
        <button
          type="button"
          className="icon-btn search-toggle"
          title="Search"
          onClick={() => (searchOpen ? closeSearch() : openSearch())}
        >
          ⌕
        </button>

        <div className="pins">
          {pins.map((pin) => (
            <button
              key={pin.id}
              type="button"
              className={`pin ${draggingId === pin.id ? "dragging" : ""}`}
              title={`${pin.name}\nRight-click to unpin`}
              draggable
              onDragStart={() => onDragStart(pin.id)}
              onDragOver={(e) => onDragOver(e, pin.id)}
              onDragEnd={onDragEnd}
              onClick={() => onPinClick(pin)}
              onContextMenu={(e) => onPinContext(e, pin)}
            >
              <PinIcon pin={pin} />
            </button>
          ))}
        </div>

        <div className="add-wrap">
          <button
            type="button"
            className="icon-btn"
            title="Add pin"
            onClick={() => {
              setAddOpen((v) => !v);
              setMenuOpen(false);
            }}
          >
            ＋
          </button>
          {addOpen ? (
            <div className={`popup ${horizontal ? "up" : "side"}`}>
              <button
                type="button"
                onClick={() => {
                  setAddOpen(false);
                  void window.dock.addFile();
                }}
              >
                App or file…
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddOpen(false);
                  void window.dock.addFolder();
                }}
              >
                Folder…
              </button>
            </div>
          ) : null}
        </div>

        <div className="stats" title="System stats">
          <span>CPU {stats ? `${stats.cpu.toFixed(0)}%` : "…"}</span>
          <span>
            RAM {stats ? formatMem(stats.memoryUsed, stats.memoryTotal) : "…"}
          </span>
          <span>{batteryLabel}</span>
        </div>

        <div className="gear-wrap">
          <button
            type="button"
            className="icon-btn"
            title="Settings"
            onClick={() => {
              setMenuOpen((v) => !v);
              setAddOpen(false);
            }}
          >
            ⚙
          </button>
          {menuOpen && state ? (
            <div className={`popup ${horizontal ? "up" : "side"} settings`}>
              <div className="popup-section">Edge</div>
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
              <div className="popup-section">Monitor</div>
              {state.displays.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className={
                    state.settings.displayId === d.id ||
                    (state.settings.displayId == null && d.primary)
                      ? "active"
                      : ""
                  }
                  onClick={() => void window.dock.setDisplay(d.id)}
                >
                  {d.primary ? `${d.label} (Primary)` : d.label}
                </button>
              ))}
              <label className="check">
                <input
                  type="checkbox"
                  checked={state.settings.autohide}
                  onChange={(e) =>
                    void window.dock.setAutohide(e.target.checked)
                  }
                />
                Autohide
              </label>
              <button
                type="button"
                className="danger"
                onClick={() => void window.dock.quit()}
              >
                Quit OnDock
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
