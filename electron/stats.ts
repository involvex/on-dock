import { execFile } from "node:child_process";
import os from "node:os";
import { promisify } from "node:util";
import type { StatsSnapshot } from "./types";

const execFileAsync = promisify(execFile);

type CpuTimes = {
  user: number;
  nice: number;
  sys: number;
  idle: number;
  irq: number;
};

let previous: CpuTimes | null = null;
let batteryCache: StatsSnapshot["battery"] = {
  hasBattery: false,
  percent: null,
  charging: false,
};
let batteryFetchedAt = 0;
let batteryInFlight: Promise<void> | null = null;
const BATTERY_TTL_MS = 30_000;

function aggregateCpus(): CpuTimes {
  const cpus = os.cpus();
  const total: CpuTimes = { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 };
  for (const cpu of cpus) {
    total.user += cpu.times.user;
    total.nice += cpu.times.nice;
    total.sys += cpu.times.sys;
    total.idle += cpu.times.idle;
    total.irq += cpu.times.irq;
  }
  return total;
}

function cpuPercent(): number {
  const current = aggregateCpus();
  if (!previous) {
    previous = { ...current };
    return 0;
  }
  const idle = current.idle - previous.idle;
  const total =
    current.user -
    previous.user +
    (current.nice - previous.nice) +
    (current.sys - previous.sys) +
    idle +
    (current.irq - previous.irq);
  previous = { ...current };
  if (total <= 0) return 0;
  return Math.round((1 - idle / total) * 1000) / 10;
}

async function fetchBattery(): Promise<void> {
  try {
    const { stdout } = await execFileAsync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        "(Get-CimInstance -ClassName Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1 EstimatedChargeRemaining,BatteryStatus | ConvertTo-Json -Compress)",
      ],
      { windowsHide: true, timeout: 8000, maxBuffer: 1024 * 1024 },
    );
    const trimmed = stdout.trim();
    if (!trimmed) {
      batteryCache = { hasBattery: false, percent: null, charging: false };
      return;
    }
    const parsed = JSON.parse(trimmed) as {
      EstimatedChargeRemaining?: number;
      BatteryStatus?: number;
    };
    if (parsed.EstimatedChargeRemaining == null) {
      batteryCache = { hasBattery: false, percent: null, charging: false };
      return;
    }
    const status = parsed.BatteryStatus ?? 0;
    const charging = status === 2 || (status >= 6 && status <= 9);
    batteryCache = {
      hasBattery: true,
      percent: Math.max(0, Math.min(100, parsed.EstimatedChargeRemaining)),
      charging,
    };
  } catch {
    batteryCache = { hasBattery: false, percent: null, charging: false };
  } finally {
    batteryFetchedAt = Date.now();
    batteryInFlight = null;
  }
}

function kickBatteryRefresh(): void {
  if (Date.now() - batteryFetchedAt < BATTERY_TTL_MS) return;
  if (batteryInFlight) return;
  batteryInFlight = fetchBattery();
}

export function sampleStats(): StatsSnapshot {
  kickBatteryRefresh();
  const total = os.totalmem();
  const free = os.freemem();
  return {
    cpu: cpuPercent(),
    memoryUsed: total - free,
    memoryTotal: total,
    battery: { ...batteryCache },
  };
}
