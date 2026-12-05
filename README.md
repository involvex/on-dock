# OnDock

A floating Windows dock that sits on the work-area edge of any monitor (above the taskbar when pinned to the bottom). Pin apps, files, and folders; search Start Menu and Store apps; and glance at CPU, memory, and battery.

Built with Electron, Vite, and React.

## Develop

```bash
bun install
bun run dev
```

The dock window is frameless and skipped from the taskbar. Use the tray icon or the gear menu to change edge, monitor, theme, font size, autohide, edit mode, or quit.

## Features

- **Edges** — bottom, top, left, or right; centered on the chosen display’s work area
- **Pins** — add apps/files or folders; in edit mode, drag to reorder or use × / right-click to remove
- **Search** — type to find installed apps; arrow keys move selection; Enter launches; ＋ pins
- **Appearance** — dark or light theme, font scale, and custom app/tray icon from `build/icon.*`
- **Stats** — CPU, RAM, and battery (or AC on desktops)
- **Autohide** — collapses to a thin hit strip until the pointer returns

Settings and pins persist in the app userData folder as `dock.json`.

## Build

```bash
bun run build
```

Produces a Windows NSIS installer under `release/<version>/`.
