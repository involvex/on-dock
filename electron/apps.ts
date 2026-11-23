import { shell } from "electron";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { getIconDataUrl } from "./icons";
import type { SearchResult } from "./types";

const execFileAsync = promisify(execFile);

type IndexedApp = {
  id: string;
  kind: "app" | "store";
  name: string;
  path: string;
  appId?: string;
};

let index: IndexedApp[] = [];
let indexedAt = 0;
const INDEX_TTL_MS = 5 * 60 * 1000;

function walkLnkFiles(dir: string, out: string[]): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkLnkFiles(full, out);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".lnk")) {
      out.push(full);
    }
  }
}

function startMenuRoots(): string[] {
  const roots: string[] = [];
  const appData = process.env.APPDATA;
  const programData = process.env.ProgramData;
  if (appData) {
    roots.push(
      path.join(appData, "Microsoft", "Windows", "Start Menu", "Programs"),
    );
  }
  if (programData) {
    roots.push(
      path.join(programData, "Microsoft", "Windows", "Start Menu", "Programs"),
    );
  }
  return roots;
}

function indexShortcuts(): IndexedApp[] {
  const lnks: string[] = [];
  for (const root of startMenuRoots()) {
    if (fs.existsSync(root)) walkLnkFiles(root, lnks);
  }

  const apps: IndexedApp[] = [];
  const seen = new Set<string>();

  for (const lnk of lnks) {
    try {
      const info = shell.readShortcutLink(lnk);
      const target = info.target || lnk;
      const name = path.basename(lnk, ".lnk");
      const key = `app:${name.toLowerCase()}:${target.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      apps.push({
        id: key,
        kind: "app",
        name,
        path: target.endsWith(".lnk") ? lnk : target || lnk,
      });
      // Prefer launching the .lnk itself so args/cwd from the shortcut apply.
      apps[apps.length - 1].path = lnk;
    } catch {
      // Skip unreadable shortcuts.
    }
  }
  return apps;
}

async function indexStoreApps(): Promise<IndexedApp[]> {
  try {
    const { stdout } = await execFileAsync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "Get-StartApps | ConvertTo-Json -Compress",
      ],
      { windowsHide: true, maxBuffer: 10 * 1024 * 1024 },
    );
    const trimmed = stdout.trim();
    if (!trimmed) return [];
    const parsed = JSON.parse(trimmed) as
      | { Name: string; AppID: string }
      | Array<{ Name: string; AppID: string }>;
    const rows = Array.isArray(parsed) ? parsed : [parsed];
    return rows
      .filter((row) => row?.Name && row?.AppID)
      .map((row) => ({
        id: `store:${row.AppID}`,
        kind: "store" as const,
        name: row.Name,
        path: row.AppID,
        appId: row.AppID,
      }));
  } catch {
    return [];
  }
}

export async function refreshAppIndex(force = false): Promise<void> {
  if (!force && index.length > 0 && Date.now() - indexedAt < INDEX_TTL_MS) {
    return;
  }
  const shortcuts = indexShortcuts();
  const store = await indexStoreApps();
  // Prefer Start Menu .lnk entries when names collide; keep Store-only apps.
  const byName = new Map<string, IndexedApp>();
  for (const app of store) {
    byName.set(app.name.toLowerCase(), app);
  }
  for (const app of shortcuts) {
    byName.set(app.name.toLowerCase(), app);
  }
  index = [...byName.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
  indexedAt = Date.now();
}

export function getIndexedApp(id: string): IndexedApp | undefined {
  return index.find((app) => app.id === id);
}

export async function searchApps(query: string): Promise<SearchResult[]> {
  await refreshAppIndex();
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const matches = index
    .filter((app) => app.name.toLowerCase().includes(q))
    .slice(0, 8);

  const results: SearchResult[] = [];
  for (const app of matches) {
    const iconTarget =
      app.kind === "store" ? os.homedir() : app.path;
    const icon = await getIconDataUrl(
      iconTarget,
      app.kind === "store" ? "store" : "app",
    );
    results.push({
      id: app.id,
      kind: app.kind,
      name: app.name,
      path: app.path,
      ...(app.appId ? { appId: app.appId } : {}),
      ...(icon ? { icon } : {}),
    });
  }
  return results;
}

export async function launchIndexed(id: string): Promise<{ ok: boolean; error?: string }> {
  const app = getIndexedApp(id);
  if (!app) return { ok: false, error: "App not found" };

  if (app.kind === "store" && app.appId) {
    try {
      await execFileAsync(
        "explorer.exe",
        [`shell:AppsFolder\\${app.appId}`],
        { windowsHide: true },
      );
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to launch Store app",
      };
    }
  }

  const result = await shell.openPath(app.path);
  return result ? { ok: false, error: result } : { ok: true };
}
