import { app, nativeImage, type NativeImage } from "electron";
import fs from "node:fs";
import path from "node:path";

const cache = new Map<string, string>();

export async function getIconDataUrl(
  targetPath: string,
  kind: "file" | "folder" | "app" | "store" = "file",
): Promise<string | undefined> {
  const key = `${kind}:${targetPath}`;
  const cached = cache.get(key);
  if (cached) return cached;

  try {
    let resolvePath = targetPath;
    if (kind === "folder") {
      resolvePath = fs.existsSync(targetPath)
        ? targetPath
        : app.getPath("home");
    } else if (!targetPath || !fs.existsSync(targetPath)) {
      return undefined;
    }

    const image = await app.getFileIcon(resolvePath, { size: "normal" });
    if (image.isEmpty()) return undefined;
    const url = image.toDataURL();
    cache.set(key, url);
    return url;
  } catch {
    return undefined;
  }
}

export function clearIconCache(): void {
  cache.clear();
}

export function resolveAppIconPath(): string | null {
  const root = process.env.APP_ROOT ?? "";
  const pub = process.env.VITE_PUBLIC ?? "";
  const candidates = [
    path.join(root, "build", "icon.ico"),
    path.join(root, "build", "icon.png"),
    path.join(pub, "icon.ico"),
    path.join(pub, "icon.png"),
  ];
  for (const file of candidates) {
    if (file && fs.existsSync(file)) return file;
  }
  return null;
}

function fallbackTrayBitmap(): NativeImage {
  const size = 16;
  const data = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const edge = x === 0 || y === 0 || x === size - 1 || y === size - 1;
      const bar = x >= 3 && x <= 12 && y >= 6 && y <= 9;
      if (bar) {
        data[i] = 255;
        data[i + 1] = 255;
        data[i + 2] = 255;
        data[i + 3] = 255;
      } else if (!edge) {
        data[i] = 255;
        data[i + 1] = 108;
        data[i + 2] = 100;
        data[i + 3] = 255;
      } else {
        data[i + 3] = 0;
      }
    }
  }
  return nativeImage.createFromBitmap(data, { width: size, height: size });
}

/** App / window icon (full size). */
export function createAppIcon(): NativeImage {
  const file = resolveAppIconPath();
  if (file) {
    const image = nativeImage.createFromPath(file);
    if (!image.isEmpty()) return image;
  }
  return fallbackTrayBitmap();
}

/** Compact tray glyph derived from the app icon when possible. */
export function createTrayIcon(): NativeImage {
  const appIcon = createAppIcon();
  if (!appIcon.isEmpty()) {
    const sized = appIcon.resize({ width: 16, height: 16 });
    if (!sized.isEmpty()) return sized;
  }
  return fallbackTrayBitmap();
}
