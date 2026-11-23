import { app, nativeImage } from "electron";
import fs from "node:fs";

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

export function createTrayIcon(): Electron.NativeImage {
  const pngBase64 =
    "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAMUlEQVQ4T2NkYGD4z0AEYBxVSFULGBgYGBj+g2gw+I8uAKaR/IBuALpmZA2MNAwYRg0AAJgfAw2G8GHmAAAAAElFUkSuQmCC";
  return nativeImage.createFromDataURL(`data:image/png;base64,${pngBase64}`);
}
