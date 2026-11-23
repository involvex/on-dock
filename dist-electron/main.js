import { BrowserWindow as e, Menu as t, Tray as n, app as r, dialog as i, ipcMain as a, nativeImage as o, screen as s, shell as c } from "electron";
import { execFile as l } from "node:child_process";
import { randomUUID as u } from "node:crypto";
import d from "node:fs";
import f from "node:path";
import { fileURLToPath as ee } from "node:url";
import { promisify as p } from "node:util";
import m from "node:os";
// electron/icons.ts
var h = /* @__PURE__ */ new Map();
async function g(e, t = "file") {
	let n = `${t}:${e}`, i = h.get(n);
	if (i) return i;
	try {
		let i = e;
		if (t === "folder") i = d.existsSync(e) ? e : r.getPath("home");
		else if (!e || !d.existsSync(e)) return;
		let a = await r.getFileIcon(i, { size: "normal" });
		if (a.isEmpty()) return;
		let o = a.toDataURL();
		return h.set(n, o), o;
	} catch {
		return;
	}
}
function te() {
	return o.createFromDataURL("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAMUlEQVQ4T2NkYGD4z0AEYBxVSFULGBgYGBj+g2gw+I8uAKaR/IBuALpmZA2MNAwYRg0AAJgfAw2G8GHmAAAAAElFUkSuQmCC");
}
// electron/apps.ts
var _ = p(l), v = [], y = 0, ne = 3e5;
function re(e, t) {
	let n;
	try {
		n = d.readdirSync(e, { withFileTypes: !0 });
	} catch {
		return;
	}
	for (let r of n) {
		let n = f.join(e, r.name);
		r.isDirectory() ? re(n, t) : r.isFile() && r.name.toLowerCase().endsWith(".lnk") && t.push(n);
	}
}
function ie() {
	let e = [], t = process.env.APPDATA, n = process.env.ProgramData;
	return t && e.push(f.join(t, "Microsoft", "Windows", "Start Menu", "Programs")), n && e.push(f.join(n, "Microsoft", "Windows", "Start Menu", "Programs")), e;
}
function ae() {
	let e = [];
	for (let t of ie()) d.existsSync(t) && re(t, e);
	let t = [], n = /* @__PURE__ */ new Set();
	for (let r of e) try {
		let e = c.readShortcutLink(r).target || r, i = f.basename(r, ".lnk"), a = `app:${i.toLowerCase()}:${e.toLowerCase()}`;
		if (n.has(a)) continue;
		n.add(a), t.push({
			id: a,
			kind: "app",
			name: i,
			path: e.endsWith(".lnk") ? r : e || r
		}), t[t.length - 1].path = r;
	} catch {}
	return t;
}
async function oe() {
	try {
		let { stdout: e } = await _("powershell.exe", [
			"-NoProfile",
			"-NonInteractive",
			"-Command",
			"Get-StartApps | ConvertTo-Json -Compress"
		], {
			windowsHide: !0,
			maxBuffer: 10485760
		}), t = e.trim();
		if (!t) return [];
		let n = JSON.parse(t);
		return (Array.isArray(n) ? n : [n]).filter((e) => e?.Name && e?.AppID).map((e) => ({
			id: `store:${e.AppID}`,
			kind: "store",
			name: e.Name,
			path: e.AppID,
			appId: e.AppID
		}));
	} catch {
		return [];
	}
}
async function b(e = !1) {
	if (!e && v.length > 0 && Date.now() - y < ne) return;
	let t = ae(), n = await oe(), r = /* @__PURE__ */ new Map();
	for (let e of n) r.set(e.name.toLowerCase(), e);
	for (let e of t) r.set(e.name.toLowerCase(), e);
	v = [...r.values()].sort((e, t) => e.name.localeCompare(t.name, void 0, { sensitivity: "base" })), y = Date.now();
}
function x(e) {
	return v.find((t) => t.id === e);
}
async function se(e) {
	await b();
	let t = e.trim().toLowerCase();
	if (!t) return [];
	let n = v.filter((e) => e.name.toLowerCase().includes(t)).slice(0, 8), r = [];
	for (let e of n) {
		let t = await g(e.kind === "store" ? m.homedir() : e.path, e.kind === "store" ? "store" : "app");
		r.push({
			id: e.id,
			kind: e.kind,
			name: e.name,
			path: e.path,
			...e.appId ? { appId: e.appId } : {},
			...t ? { icon: t } : {}
		});
	}
	return r;
}
async function ce(e) {
	let t = x(e);
	if (!t) return {
		ok: !1,
		error: "App not found"
	};
	if (t.kind === "store" && t.appId) try {
		return await _("explorer.exe", [`shell:AppsFolder\\${t.appId}`], { windowsHide: !0 }), { ok: !0 };
	} catch (e) {
		return {
			ok: !1,
			error: e instanceof Error ? e.message : "Failed to launch Store app"
		};
	}
	let n = await c.openPath(t.path);
	return n ? {
		ok: !1,
		error: n
	} : { ok: !0 };
}
// electron/types.ts
var S = {
	edge: "bottom",
	displayId: null,
	autohide: !1,
	pins: []
}, C = .9;
// electron/placement.ts
function w(e) {
	let t = s.getAllDisplays();
	if (e != null) {
		let n = t.find((t) => t.id === e);
		if (n) return n;
	}
	return s.getPrimaryDisplay();
}
function T() {
	let e = s.getPrimaryDisplay().id;
	return s.getAllDisplays().map((t, n) => ({
		id: t.id,
		label: t.label || `Display ${n + 1}`,
		bounds: {
			x: t.bounds.x,
			y: t.bounds.y,
			width: t.bounds.width,
			height: t.bounds.height
		},
		primary: t.id === e
	}));
}
function le(e) {
	let { workArea: t } = w(e.displayId), n = e.edge === "top" || e.edge === "bottom", r = e.expanded ? 56 : 4, i = e.searchOpen && e.expanded ? 280 : 0;
	if (n) {
		let n = Math.floor(t.width * C), a = Math.min(Math.max(e.contentLength, 320), n), o = r + i;
		return {
			x: t.x + Math.round((t.width - a) / 2),
			y: e.edge === "bottom" ? t.y + t.height - o - (e.expanded ? 8 : 0) : t.y + (e.expanded ? 8 : 0),
			width: a,
			height: o
		};
	}
	let a = Math.floor(t.height * C), o = Math.min(Math.max(e.contentLength, 280), a), s = r + i, c = t.y + Math.round((t.height - o) / 2);
	return {
		x: e.edge === "right" ? t.x + t.width - s - (e.expanded ? 8 : 0) : t.x + (e.expanded ? 8 : 0),
		y: c,
		width: s,
		height: o
	};
}
function ue(e, t) {
	let n = le(t);
	e.setBounds(n, !1);
}
// electron/stats.ts
var de = p(l), E = null, D = {
	hasBattery: !1,
	percent: null,
	charging: !1
}, O = 0, k = null, fe = 3e4;
function pe() {
	let e = m.cpus(), t = {
		user: 0,
		nice: 0,
		sys: 0,
		idle: 0,
		irq: 0
	};
	for (let n of e) t.user += n.times.user, t.nice += n.times.nice, t.sys += n.times.sys, t.idle += n.times.idle, t.irq += n.times.irq;
	return t;
}
function me() {
	let e = pe();
	if (!E) return E = { ...e }, 0;
	let t = e.idle - E.idle, n = e.user - E.user + (e.nice - E.nice) + (e.sys - E.sys) + t + (e.irq - E.irq);
	return E = { ...e }, n <= 0 ? 0 : Math.round((1 - t / n) * 1e3) / 10;
}
async function he() {
	try {
		let { stdout: e } = await de("powershell.exe", [
			"-NoProfile",
			"-NonInteractive",
			"-ExecutionPolicy",
			"Bypass",
			"-Command",
			"(Get-CimInstance -ClassName Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1 EstimatedChargeRemaining,BatteryStatus | ConvertTo-Json -Compress)"
		], {
			windowsHide: !0,
			timeout: 8e3,
			maxBuffer: 1048576
		}), t = e.trim();
		if (!t) {
			D = {
				hasBattery: !1,
				percent: null,
				charging: !1
			};
			return;
		}
		let n = JSON.parse(t);
		if (n.EstimatedChargeRemaining == null) {
			D = {
				hasBattery: !1,
				percent: null,
				charging: !1
			};
			return;
		}
		let r = n.BatteryStatus ?? 0, i = r === 2 || r >= 6 && r <= 9;
		D = {
			hasBattery: !0,
			percent: Math.max(0, Math.min(100, n.EstimatedChargeRemaining)),
			charging: i
		};
	} catch {
		D = {
			hasBattery: !1,
			percent: null,
			charging: !1
		};
	} finally {
		O = Date.now(), k = null;
	}
}
function ge() {
	Date.now() - O < fe || (k ||= he());
}
function A() {
	ge();
	let e = m.totalmem(), t = m.freemem();
	return {
		cpu: me(),
		memoryUsed: e - t,
		memoryTotal: e,
		battery: { ...D }
	};
}
// electron/store.ts
var _e = [
	"top",
	"bottom",
	"left",
	"right"
];
function j() {
	return f.join(r.getPath("userData"), "dock.json");
}
function ve(e) {
	if (!e || typeof e != "object") return !1;
	let t = e;
	return typeof t.id == "string" && typeof t.name == "string" && typeof t.path == "string" && (t.kind === "app" || t.kind === "file" || t.kind === "folder" || t.kind === "store");
}
function ye(e) {
	if (!e || typeof e != "object") return {
		...S,
		pins: []
	};
	let t = e;
	return {
		edge: _e.includes(t.edge) ? t.edge : S.edge,
		displayId: typeof t.displayId == "number" ? t.displayId : null,
		autohide: !!t.autohide,
		pins: Array.isArray(t.pins) ? t.pins.filter(ve) : []
	};
}
function M() {
	try {
		let e = j();
		return d.existsSync(e) ? ye(JSON.parse(d.readFileSync(e, "utf8"))) : {
			...S,
			pins: []
		};
	} catch {
		return {
			...S,
			pins: []
		};
	}
}
function be(e) {
	let t = j();
	d.mkdirSync(f.dirname(t), { recursive: !0 });
	let n = {
		edge: e.edge,
		displayId: e.displayId,
		autohide: e.autohide,
		pins: e.pins.map(({ id: e, kind: t, name: n, path: r, appId: i }) => ({
			id: e,
			kind: t,
			name: n,
			path: r,
			...i ? { appId: i } : {}
		}))
	};
	d.writeFileSync(t, JSON.stringify(n, null, 2), "utf8");
}
// electron/main.ts
var xe = p(l), N = f.dirname(ee(import.meta.url));
process.on("uncaughtException", (e) => {
	console.error("[ondock] uncaughtException", e);
}), process.on("unhandledRejection", (e) => {
	console.error("[ondock] unhandledRejection", e);
}), process.env.APP_ROOT = f.join(N, "..");
var P = process.env.VITE_DEV_SERVER_URL, Se = f.join(process.env.APP_ROOT, "dist-electron"), F = f.join(process.env.APP_ROOT, "dist");
process.env.VITE_PUBLIC = P ? f.join(process.env.APP_ROOT, "public") : F;
var I = r.requestSingleInstanceLock();
I || r.quit();
var L = null, R = null, z = {
	...M(),
	pins: []
}, B = !1, V = !0, H = 420, U = !0, W = null, G = null, K = null;
function q() {
	be(z);
}
function J() {
	return z.edge === "top" || z.edge === "bottom";
}
function Y() {
	return !z.autohide || U;
}
function X() {
	L && (V = Y(), ue(L, {
		edge: z.edge,
		displayId: z.displayId,
		searchOpen: B,
		expanded: V,
		contentLength: H
	}));
}
function Z() {
	L?.webContents.send("dock:state", {
		settings: {
			edge: z.edge,
			displayId: z.displayId,
			autohide: z.autohide,
			pins: z.pins
		},
		displays: T(),
		searchOpen: B,
		expanded: Y(),
		horizontal: J()
	});
}
async function Ce(e) {
	let t = [];
	for (let n of e) {
		let e = n.icon ?? await g((n.kind, n.path), n.kind === "folder" ? "folder" : n.kind === "store" ? "store" : "app");
		t.push(e ? {
			...n,
			icon: e
		} : { ...n });
	}
	return t;
}
function we() {
	K = A(), L?.webContents.send("dock:stats", K);
}
function Te() {
	let e = T();
	return t.buildFromTemplate([
		{
			label: "Edge",
			submenu: [
				"bottom",
				"top",
				"left",
				"right"
			].map((e) => ({
				label: e[0].toUpperCase() + e.slice(1),
				type: "radio",
				checked: z.edge === e,
				click: () => {
					z.edge = e, B = !1, q(), X(), Z(), Q();
				}
			}))
		},
		{
			label: "Monitor",
			submenu: e.map((e) => ({
				label: e.primary ? `${e.label} (Primary)` : e.label,
				type: "radio",
				checked: z.displayId === e.id || z.displayId == null && e.primary,
				click: () => {
					z.displayId = e.id, q(), X(), Z(), Q();
				}
			}))
		},
		{
			label: "Autohide",
			type: "checkbox",
			checked: z.autohide,
			click: (e) => {
				z.autohide = e.checked, U = !z.autohide, q(), X(), Z();
			}
		},
		{ type: "separator" },
		{
			label: "Quit OnDock",
			click: () => {
				r.quit();
			}
		}
	]);
}
function Q() {
	R && R.setContextMenu(Te());
}
function Ee() {
	R = new n(te()), R.setToolTip("OnDock"), R.setContextMenu(Te()), R.on("click", () => {
		L && (z.autohide && (U = !0, X(), Z()), L.focus());
	});
}
function De() {
	L && L.on("blur", () => {
		z.autohide && (G && clearTimeout(G), G = setTimeout(() => {
			U = !1, B = !1, X(), Z();
		}, 400));
	});
}
function Oe() {
	L = new e({
		width: 420,
		height: 56,
		show: !1,
		frame: !1,
		transparent: !0,
		resizable: !1,
		maximizable: !1,
		minimizable: !1,
		fullscreenable: !1,
		skipTaskbar: !0,
		hasShadow: !1,
		roundedCorners: !1,
		backgroundColor: "#00000000",
		webPreferences: {
			preload: f.join(N, "preload.cjs"),
			contextIsolation: !0,
			nodeIntegration: !1,
			sandbox: !1
		}
	}), L.setAlwaysOnTop(!0, "floating"), L.setVisibleOnAllWorkspaces(!0, { visibleOnFullScreen: !0 }), L.once("ready-to-show", () => {
		X(), L?.showInactive();
	}), L.webContents.on("did-finish-load", () => {
		Z(), we();
	}), De(), P ? L.loadURL(P) : L.loadFile(f.join(F, "index.html"));
}
function ke() {
	a.handle("dock:get-state", () => ({
		settings: {
			edge: z.edge,
			displayId: z.displayId,
			autohide: z.autohide,
			pins: z.pins
		},
		displays: T(),
		searchOpen: B,
		expanded: Y(),
		horizontal: J()
	})), a.handle("dock:set-edge", (e, t) => {
		[
			"top",
			"bottom",
			"left",
			"right"
		].includes(t) && (z.edge = t, B = !1, q(), X(), Z(), Q());
	}), a.handle("dock:set-display", (e, t) => {
		z.displayId = t, q(), X(), Z(), Q();
	}), a.handle("dock:set-autohide", (e, t) => {
		z.autohide = !!t, U = !z.autohide, q(), X(), Z(), Q();
	}), a.handle("dock:set-search-open", (e, t) => {
		B = !!t, B && z.autohide && (U = !0), X(), Z();
	}), a.handle("dock:set-content-length", (e, t) => {
		typeof t == "number" && Number.isFinite(t) && (H = Math.max(280, Math.round(t)), X());
	}), a.handle("dock:pointer", (e, t) => {
		z.autohide && (G &&= (clearTimeout(G), null), t ? (U = !0, X(), Z()) : G = setTimeout(() => {
			B || (U = !1, X(), Z());
		}, 350));
	}), a.handle("dock:search", async (e, t) => se(typeof t == "string" ? t : "")), a.handle("dock:refresh-apps", async () => (await b(!0), { ok: !0 })), a.handle("dock:launch-pin", async (e, t) => {
		let n = z.pins.find((e) => e.id === t);
		return n ? Ae(n) : {
			ok: !1,
			error: "Pin not found"
		};
	}), a.handle("dock:launch-search", async (e, t) => ce(t)), a.handle("dock:pin-search", async (e, t) => {
		let n = x(t);
		if (!n) return {
			ok: !1,
			error: "App not found"
		};
		if (z.pins.some((e) => e.path === n.path || e.id === n.id)) return {
			ok: !1,
			error: "Already pinned"
		};
		let r = await g(n.path, n.kind === "store" ? "store" : "app"), i = {
			id: u(),
			kind: n.kind,
			name: n.name,
			path: n.path,
			...n.appId ? { appId: n.appId } : {},
			...r ? { icon: r } : {}
		};
		return z.pins = [...z.pins, i], q(), Z(), {
			ok: !0,
			pin: i
		};
	}), a.handle("dock:add-file", async () => {
		let e = await i.showOpenDialog({
			title: "Pin app or file",
			properties: ["openFile"],
			filters: [{
				name: "Apps and files",
				extensions: ["*"]
			}, {
				name: "Shortcuts",
				extensions: ["lnk", "exe"]
			}]
		});
		if (e.canceled || e.filePaths.length === 0) return {
			ok: !1,
			canceled: !0
		};
		let t = e.filePaths[0];
		return je(t, "file");
	}), a.handle("dock:add-folder", async () => {
		let e = await i.showOpenDialog({
			title: "Pin folder",
			properties: ["openDirectory"]
		});
		return e.canceled || e.filePaths.length === 0 ? {
			ok: !1,
			canceled: !0
		} : je(e.filePaths[0], "folder");
	}), a.handle("dock:remove-pin", (e, t) => (z.pins = z.pins.filter((e) => e.id !== t), q(), Z(), { ok: !0 })), a.handle("dock:reorder-pins", (e, t) => {
		if (!Array.isArray(t)) return { ok: !1 };
		let n = new Map(z.pins.map((e) => [e.id, e])), r = [];
		for (let e of t) {
			let t = n.get(e);
			t && (r.push(t), n.delete(e));
		}
		for (let e of n.values()) r.push(e);
		return z.pins = r, q(), Z(), { ok: !0 };
	}), a.handle("dock:get-stats", () => (K = A(), K)), a.handle("dock:quit", () => {
		r.quit();
	});
}
async function Ae(e) {
	if (e.kind === "store" && e.appId) try {
		return await xe("explorer.exe", [`shell:AppsFolder\\${e.appId}`], { windowsHide: !0 }), { ok: !0 };
	} catch (e) {
		return {
			ok: !1,
			error: e instanceof Error ? e.message : "Failed to launch"
		};
	}
	let t = await c.openPath(e.path);
	return t ? {
		ok: !1,
		error: t
	} : { ok: !0 };
}
async function je(e, t) {
	if (z.pins.some((t) => t.path === e)) return {
		ok: !1,
		error: "Already pinned"
	};
	let n = t;
	try {
		n = d.statSync(e).isDirectory() ? "folder" : e.toLowerCase().endsWith(".lnk") || e.toLowerCase().endsWith(".exe") ? "app" : "file";
	} catch {
		return {
			ok: !1,
			error: "Path not found"
		};
	}
	let r = f.basename(e, f.extname(e)) || f.basename(e), i = await g(e, n === "folder" ? "folder" : "app"), a = {
		id: u(),
		kind: n,
		name: r,
		path: e,
		...i ? { icon: i } : {}
	};
	return z.pins = [...z.pins, a], q(), Z(), {
		ok: !0,
		pin: a
	};
}
function $() {
	let e = w(z.displayId);
	z.displayId != null && e.id !== z.displayId && (z.displayId = e.id, q()), X(), Z(), Q();
}
r.on("second-instance", () => {
	L && (U = !0, X(), L.focus());
}), r.on("window-all-closed", () => {
	process.platform !== "darwin" && (r.quit(), L = null);
}), r.on("before-quit", () => {
	W && clearInterval(W), G && clearTimeout(G), R?.destroy(), R = null;
}), I && r.whenReady().then(async () => {
	z = M(), z.pins = await Ce(z.pins), z.displayId = w(z.displayId).id, U = !z.autohide, ke(), Oe(), Ee(), X(), b(!0), W = setInterval(() => {
		we();
	}, 2e3), s.on("display-metrics-changed", $), s.on("display-added", $), s.on("display-removed", $);
});
export { Se as MAIN_DIST, F as RENDERER_DIST, P as VITE_DEV_SERVER_URL };
