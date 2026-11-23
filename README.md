# OnDock

A floating Windows dock that sits on the work-area edge of any monitor (above the taskbar when pinned to the bottom). Pin apps, files, and folders; search Start Menu and Store apps; and glance at CPU, memory, and battery.

Built with Electron, Vite, and React.

## Develop

```bash
npm install
npm run dev
```

The dock window is frameless and skipped from the taskbar. Use the tray icon or the gear menu to change edge, monitor, autohide, or quit.

## Features

- **Edges** — bottom, top, left, or right; centered on the chosen display’s work area
- **Pins** — add apps/files or folders, drag to reorder, right-click to remove
- **Search** — type to find installed apps; Enter launches; ＋ pins
- **Stats** — CPU, RAM, and battery (or AC on desktops)
- **Autohide** — collapses to a thin hit strip until the pointer returns

Settings and pins persist in the app userData folder as `dock.json`.

## Build

```bash
npm run build
```

Produces a Windows NSIS installer under `release/<version>/`.
