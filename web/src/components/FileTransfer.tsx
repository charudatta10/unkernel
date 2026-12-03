// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// The File Transfer window (filetransfer.ts): host files and folders dropped
// on the left go into the guest through upload.ts (uploadFile(), one file at
// a time), and guest files or folders picked on the right are saved through
// the browser with readPaths(): a file as it is, a folder as a .tar.gz.
// Files dropped from the host keep the folder tree of a folder drop; a
// guest item can also be dragged onto the "Save to host" tray. The
// destination is a guest directory (~/Downloads by default), and the guest
// side is a small directory browser refreshed after each upload.
//
// This app handles its own drops: drop.ts skips elements inside
// [data-kw-file-transfer], so a drop here is not also copied into
// ~/Downloads by the page's own drop handler.
import { useEffect, useState, type DragEvent as ReactDragEvent, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { fmtBytes } from "../format.ts";
import { KW } from "../kw.ts";
import type { KernelHandle } from "../sdk.ts";
import { isHeld, isRunning, useStore } from "../store.ts";
import { startTransfer } from "../transfers.ts";
import { guestName, readPaths, uploadFile } from "../upload.ts";

const GUEST_MIME = "application/x-unkernel-guest-path";
const MAX_ITEMS = 5000;
const MAX_DEPTH = 64;
const DEFAULT_DEST = "~/Downloads";

interface HostItem { file: File; rel: string }
interface GuestEntry { name: string; path: string; dir: boolean; size: number }
interface DroppedEntry {
	isFile: boolean;
	isDirectory: boolean;
	name: string;
	file?: (ok: (file: File) => void, fail?: (e: DOMException) => void) => void;
	createReader?: () => { readEntries(ok: (entries: DroppedEntry[]) => void, fail?: (e: DOMException) => void): void };
}
interface Collected { items: HostItem[]; truncated: boolean }

/** `~` and `~/x` are relative to the guest user's home in the scripts below. */
const shellPath = (p: string): string => (p.trim() === "~" ? "~" : p.trim().startsWith("~/") ? p.trim().slice(2) : p.trim());

/** A host path as guest path components (no empty, dot or parent components). */
function safeRel(p: string): string {
	const parts = p.replace(/\\/g, "/").split("/").filter((s) => s && s !== "." && s !== "..");
	return parts.map(guestName).join("/");
}

const joinRel = (a: string, b: string): string => (a ? `${a}/${b}` : b);

/** The directory in the guest, made when missing, as an absolute path. */
async function resolveDir(vm: KernelHandle, path: string): Promise<string> {
	const r = await vm.exec("/bin/sh", ["-c", `p=$1
case "$p" in
	"~") p="$HOME" ;;
	/*) ;;
	*) p="$HOME/$p" ;;
esac
mkdir -p -- "$p" && cd -- "$p" && pwd`, "sh", shellPath(path) || "Downloads"], { timeout: 15_000 });
	if (r.exitCode !== 0 || !r.stdout.trim()) throw new Error(r.stderr.trim() || `cannot use ${path} as a directory`);
	return r.stdout.trim();
}

/** The entries of a guest directory, and the directory as the guest resolved it. */
async function listGuest(vm: KernelHandle, path: string): Promise<{ path: string; entries: GuestEntry[] }> {
	const r = await vm.exec("/bin/sh", ["-c", `p=$1
case "$p" in
	"~") p="$HOME" ;;
	/*) ;;
	*) p="$HOME/$p" ;;
esac
cd -- "$p" || exit 1
printf '%s\\n' "$PWD"
for f in .[!.]* ..?* *; do
	[ -e "$f" ] || [ -L "$f" ] || continue
	case "$f" in .|..) continue ;; esac
	if [ -d "$f" ]; then
		t=d; s=0
	else
		t=f; s=$(stat -c %s -- "$f" 2>/dev/null || echo 0)
	fi
	printf '%s\\t%s\\t%s\\n' "$t" "$s" "$f"
done`, "sh", shellPath(path) || "~"], { timeout: 15_000 });
	if (r.exitCode !== 0) throw new Error(r.stderr.trim() || `cannot open ${path}`);
	const lines = r.stdout.split("\n");
	const dir = (lines.shift() ?? "").trim();
	if (!dir.startsWith("/")) throw new Error(`cannot open ${path}`);
	const entries = lines.filter(Boolean).map((line): GuestEntry => {
		const [kind, size, ...name] = line.split("\t");
		return {
			name: name.join("\t"),
			path: dir === "/" ? `/${name.join("\t")}` : `${dir}/${name.join("\t")}`,
			dir: kind === "d",
			size: Number(size) || 0,
		};
	}).sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
	return { path: dir, entries };
}

async function readEntry(entry: DroppedEntry): Promise<File> {
	return new Promise((ok, fail) => entry.file!(ok, fail));
}

async function readChildren(reader: { readEntries(ok: (entries: DroppedEntry[]) => void, fail?: (e: DOMException) => void): void }): Promise<DroppedEntry[]> {
	return new Promise((ok, fail) => reader.readEntries(ok, fail));
}

/** Files under a directory entry, with their paths relative to the drop. */
async function walkEntry(entry: DroppedEntry, prefix: string, out: Collected, depth: number): Promise<void> {
	if (out.items.length >= MAX_ITEMS) { out.truncated = true; return; }
	if (entry.isFile && entry.file) {
		const file = await readEntry(entry);
		out.items.push({ file, rel: safeRel(joinRel(prefix, file.name)) });
		return;
	}
	if (!entry.isDirectory || !entry.createReader || depth >= MAX_DEPTH) return;
	const reader = entry.createReader(), next = joinRel(prefix, entry.name);
	for (;;) {
		const batch = await readChildren(reader);
		if (!batch.length) break;
		for (const child of batch) await walkEntry(child, next, out, depth + 1);
	}
}

/** The files of a drop, folder trees included where the browser exposes entries. */
async function dropItems(dt: DataTransfer): Promise<Collected> {
	const out: Collected = { items: [], truncated: false };
	for (const item of [...dt.items]) {
		if (item.kind !== "file") continue;
		const entry = item.webkitGetAsEntry?.() as DroppedEntry | null | undefined;
		if (entry) await walkEntry(entry, "", out, 0);
		else {
			const file = item.getAsFile();
			if (file) out.items.push({ file, rel: safeRel(file.name) });
		}
		if (out.items.length >= MAX_ITEMS) { out.truncated = true; break; }
	}
	if (!out.items.length && dt.files.length) {
		for (const file of [...dt.files]) out.items.push({ file, rel: safeRel(file.name) });
	}
	return out;
}

/** The browser's picker, from a click; a folder's files keep webkitRelativePath. */
function pick(directory: boolean): Promise<File[]> {
	return new Promise((resolve) => {
		const input = document.createElement("input");
		input.type = "file";
		input.multiple = true;
		input.hidden = true;
		if (directory) input.setAttribute("webkitdirectory", "");
		const finish = (files: File[]) => { input.remove(); resolve(files); };
		input.addEventListener("cancel", () => finish([]), { once: true });
		input.addEventListener("change", () => finish([...(input.files ?? [])]), { once: true });
		document.body.append(input);
		input.click();
	});
}

function pickedItems(files: File[], directory: boolean): Collected {
	const out: Collected = { items: [], truncated: false };
	for (const file of files) {
		const rel = directory ? (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name : file.name;
		out.items.push({ file, rel: safeRel(rel) });
	}
	return out;
}

const baseName = (p: string): string => p.slice(p.lastIndexOf("/") + 1) || "/";
const parentPath = (p: string): string => {
	const s = p.replace(/\/+$/, "");
	return s ? s.slice(0, s.lastIndexOf("/")) || "/" : "/";
};
const roots = (items: readonly HostItem[]): string[] => [...new Set(items.map((i) => safeRel(i.rel).split("/")[0]).filter((s): s is string => !!s))];
const rootName = (items: readonly HostItem[]): string => {
	const r = roots(items);
	return r.length === 1 ? r[0]! : items.length === 1 ? items[0]!.file.name : `${items.length} files`;
};

function RowGlyph({ dir }: { dir: boolean }) {
	return (
		<svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 flex-none text-muted" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
			{dir ? <path d="M3.5 6.5h6l2 2h9v10.5h-17z" /> : <path d="M6 3.5h7l5 5v12H6zM13 3.5v5h5" />}
		</svg>
	);
}

export function FileTransfer() {
	const running = useStore((s) => isRunning(s) && !isHeld(s));
	const [dest, setDest] = useState(DEFAULT_DEST);
	const [path, setPath] = useState("~");
	const [draft, setDraft] = useState("~");
	const [entries, setEntries] = useState<GuestEntry[]>([]);
	const [listing, setListing] = useState(false);
	const [busy, setBusy] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [overHost, setOverHost] = useState(false);
	const [overSave, setOverSave] = useState(false);
	const [refresh, setRefresh] = useState(0);

	const vm = (): KernelHandle | null => (running ? (KW.vm as KernelHandle | undefined) ?? null : null);

	useEffect(() => { setDraft(path); }, [path]);

	useEffect(() => {
		let live = true;
		const h = vm();
		if (!running || !h) { setEntries([]); setListing(false); return; }
		setListing(true);
		listGuest(h, path).then((r) => {
			if (!live) return;
			setEntries(r.entries);
			if (r.path !== path) setPath(r.path);
			setError(null);
		}, (e: unknown) => {
			if (live) { setEntries([]); setError((e as Error)?.message ?? String(e)); }
		}).finally(() => { if (live) setListing(false); });
		return () => { live = false; };
	}, [running, path, refresh]);

	async function upload(items: HostItem[], truncated = false) {
		const h = vm();
		if (!h) { setError("The system is not running"); return; }
		if (!items.length) { setError("No files or folders to copy"); return; }
		if (busy) { setError(`Already ${busy.toLowerCase()}; wait for it to finish`); return; }
		setError(null); setNotice(null);
		let target: string;
		try { target = await resolveDir(h, dest); }
		catch (e) { setError((e as Error)?.message ?? String(e)); return; }
		const total = items.reduce((n, i) => n + i.file.size, 0);
		const name = rootName(items);
		const rec = startTransfer({ kind: "upload", name, total, path: target });
		const paths: string[] = [];
		let done = 0, failed: Error | null = null;
		setBusy(`copying ${name}`);
		try {
			// Every directory in the dropped tree first, so uploadFile() only
			// has to stream bytes into it.
			const dirs = new Set<string>([target]);
			for (const item of items) {
				const rel = safeRel(item.rel);
				if (rel.includes("/")) dirs.add(`${target}/${rel.slice(0, rel.lastIndexOf("/"))}`);
			}
			for (const d of [...dirs].sort((a, b) => a.length - b.length)) {
				const r = await h.exec("/bin/sh", ["-c", 'mkdir -p -- "$1"', "sh", d], { timeout: 15_000 });
				if (r.exitCode !== 0) throw new Error(r.stderr.trim() || `cannot make ${d}`);
			}
			for (const item of items) {
				const rel = safeRel(item.rel);
				const dir = rel.includes("/") ? `${target}/${rel.slice(0, rel.lastIndexOf("/"))}` : target;
				try {
					paths.push(await uploadFile(h, item.file, { dir, onBytes: (n) => rec.progress(done + n) }));
				} catch (e) {
					failed ??= e as Error;
				}
				done += item.file.size;
				rec.progress(done);
			}
			if (!paths.length) throw failed ?? new Error("nothing was copied");
			rec.finish({ path: paths.length === 1 ? paths[0] : target, error: failed ? `${items.length - paths.length} of ${items.length} not copied: ${failed.message}` : undefined });
			setNotice(`${paths.length === 1 ? baseName(paths[0]!) : `${paths.length} files`} copied to ${target}${truncated ? " (the first 5000 items only)" : ""}`);
			setPath(target);
			setRefresh((n) => n + 1);
		} catch (e) {
			rec.fail(e);
			setError((e as Error)?.message ?? String(e));
		} finally {
			setBusy(null);
		}
	}

	async function save(p: string) {
		const h = vm();
		if (!h) { setError("The system is not running"); return; }
		if (busy) { setError(`Already ${busy.toLowerCase()}; wait for it to finish`); return; }
		const name = baseName(p);
		const rec = startTransfer({ kind: "save", name, path: p });
		setError(null); setNotice(null); setBusy(`saving ${name}`);
		try {
			const out = await readPaths(h, [p]);
			const url = URL.createObjectURL(out.blob);
			const a = document.createElement("a");
			a.href = url;
			a.download = out.name;
			a.rel = "noopener";
			document.body.append(a);
			a.click();
			a.remove();
			setTimeout(() => URL.revokeObjectURL(url), 60_000);
			rec.finish({ path: p, done: out.blob.size });
			setNotice(`${out.name} saved through the browser${out.name.endsWith(".tar.gz") ? " (a folder is packed as .tar.gz)" : ""}`);
		} catch (e) {
			rec.fail(e);
			setError((e as Error)?.message ?? String(e));
		} finally {
			setBusy(null);
		}
	}

	async function onHostDrop(ev: ReactDragEvent<HTMLDivElement>) {
		ev.preventDefault();
		ev.stopPropagation();
		setOverHost(false);
		const dt = ev.dataTransfer;
		if (!dt) return;
		try {
			const got = await dropItems(dt);
			await upload(got.items, got.truncated);
		} catch (e) {
			setError((e as Error)?.message ?? String(e));
		}
	}

	function choose(directory: boolean) {
		if (busy) return;
		void pick(directory).then((files) => {
			const got = pickedItems(files, directory);
			void upload(got.items, got.truncated);
		});
	}

	function go(ev: FormEvent) {
		ev.preventDefault();
		setPath(draft.trim() || "~");
	}

	function onPathKey(ev: ReactKeyboardEvent<HTMLInputElement>) {
		if (ev.key === "Escape") setDraft(path);
	}

	const hostZone = `flex min-h-[180px] flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-5 text-center transition-colors ${overHost ? "border-accent bg-accent/10" : "border-ink/20 bg-ink/[0.03] hover:border-ink/35"}`;
	const saveZone = `flex min-h-12 items-center justify-center rounded-lg border-2 border-dashed px-3 py-2 text-center text-[11.5px] transition-colors ${overSave ? "border-accent bg-accent/10 text-fg" : "border-ink/15 text-muted"}`;

	return (
		<div data-kw-file-transfer className="@container flex h-full min-h-0 flex-col bg-bg text-fg"
			onDragOver={(e) => { e.preventDefault(); }}
			onDrop={(e) => { e.preventDefault(); e.stopPropagation(); }}>
			<div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-ink/10 px-4 py-3 font-sans">
				<div className="mr-auto min-w-0">
					<h2 className="text-[13.5px] font-semibold">File Transfer</h2>
					<p className="text-[11.5px] text-muted">Drop host files or folders on the left; save guest files or folders from the right.</p>
				</div>
				{!running && <span className="text-[12px] text-warn">Start the system to transfer files.</span>}
				{busy && <span className="text-[12px] text-muted">{busy}…</span>}
			</div>

			<div className="grid min-h-0 flex-1 gap-3 overflow-y-auto p-3 @2xl:grid-cols-2">
				<section className="flex min-h-[300px] flex-col gap-2.5 rounded-xl border border-ink/10 bg-ink/[0.025] p-3 font-sans">
					<div className="flex items-baseline gap-2">
						<h3 className="text-[12.5px] font-semibold">Host → guest</h3>
						<span className="text-[11px] text-faint">{running ? "files and folders" : "not running"}</span>
					</div>
					<div className="flex items-center gap-1.5">
						<label htmlFor="file-transfer-dest" className="text-[11.5px] text-muted">To</label>
						<input id="file-transfer-dest" className="field h-8 min-w-0 flex-1 px-2 text-[12.5px]" value={dest} spellCheck={false}
							onChange={(e) => setDest(e.target.value)} aria-label="Guest destination directory" />
					</div>
					<div className={hostZone} role="button" tabIndex={0} aria-disabled={!running}
						title={running ? "Drop files or folders here, or click to choose files" : "Start the system first"}
						onClick={() => { if (running && !busy) choose(false); }}
						onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && running && !busy) { e.preventDefault(); choose(false); } }}
						onDragEnter={(e) => { e.preventDefault(); if (running) setOverHost(true); }}
						onDragOver={(e) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = running ? "copy" : "none"; if (running) setOverHost(true); }}
						onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOverHost(false); }}
						onDrop={(e) => { if (running && !busy) void onHostDrop(e); else { e.preventDefault(); e.stopPropagation(); } }}>
						<svg aria-hidden="true" viewBox="0 0 24 24" className="size-8 text-muted" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
							<path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M4 15.5v3A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5v-3" />
						</svg>
						<p className="text-[12.5px] font-medium">{overHost ? "Release to copy into the guest" : "Drop files or folders here"}</p>
						<p className="max-w-[34ch] text-[11.5px] leading-snug text-muted">Folders keep their names and subfolders. A file that already exists gets a “ (2)” name; nothing is replaced.</p>
					</div>
					<div className="flex flex-wrap gap-1.5">
						<button type="button" className="btn btn-sm" disabled={!running || !!busy} onClick={() => choose(false)}>Choose files…</button>
						<button type="button" className="btn btn-sm" disabled={!running || !!busy} onClick={() => choose(true)}>Choose folder…</button>
					</div>
				</section>

				<section className="flex min-h-[300px] flex-col gap-2 rounded-xl border border-ink/10 bg-ink/[0.025] p-3 font-sans">
					<div className="flex items-baseline gap-2">
						<h3 className="text-[12.5px] font-semibold">Guest → host</h3>
						<span className="text-[11px] text-faint">{listing ? "reading…" : `${entries.length} item${entries.length === 1 ? "" : "s"}`}</span>
					</div>
					<form className="flex items-center gap-1.5" onSubmit={go}>
						<button type="button" className="btn btn-sm" title="Parent directory" disabled={!running || path === "/"} onClick={() => setPath(parentPath(path))}>Up</button>
						<button type="button" className="btn btn-sm" title="Guest home" disabled={!running} onClick={() => setPath("~")}>Home</button>
						<input className="field h-8 min-w-0 flex-1 px-2 text-[12.5px]" value={draft} spellCheck={false} aria-label="Guest directory"
							onChange={(e) => setDraft(e.target.value)} onKeyDown={onPathKey} />
						<button type="submit" className="btn btn-sm" disabled={!running}>Go</button>
						<button type="button" className="btn btn-sm" title="Read the directory again" disabled={!running || listing} onClick={() => setRefresh((n) => n + 1)}>Refresh</button>
					</form>
					<div className="min-h-[140px] flex-1 overflow-y-auto rounded-lg border border-ink/10 bg-bg/50">
						{!running ? (
							<p className="p-4 text-[12px] text-muted">The guest is not running.</p>
						) : listing && !entries.length ? (
							<p className="p-4 text-[12px] text-muted">Reading…</p>
						) : !entries.length ? (
							<p className="p-4 text-[12px] text-muted">This directory is empty.</p>
						) : (
							<ul className="divide-y divide-ink/8">
								{entries.map((entry) => (
									<li key={entry.path} draggable
										onDragStart={(e) => {
											const dt = e.dataTransfer;
											if (!dt) return;
											dt.setData(GUEST_MIME, entry.path);
											dt.setData("text/plain", entry.path);
											dt.effectAllowed = "copy";
										}}
										className="flex min-w-0 items-center gap-2 px-2 py-1.5 hover:bg-ink/[0.04]">
										<RowGlyph dir={entry.dir} />
										<button type="button" className={`min-w-0 flex-1 truncate text-left text-[12.5px] ${entry.dir ? "text-fg" : "text-muted"}`}
											title={entry.dir ? `Open ${entry.path}` : entry.path}
											onClick={() => { if (entry.dir) setPath(entry.path); }}
											onDoubleClick={() => { if (entry.dir) setPath(entry.path); }}>
											{entry.name}{entry.dir ? "/" : ""}
										</button>
										<span className="flex-none text-[11px] text-faint tabular-nums">{entry.dir ? "" : fmtBytes(entry.size)}</span>
										<button type="button" className="btn btn-sm" disabled={!running || !!busy} title={entry.dir ? `Save ${entry.name} as a .tar.gz` : `Save ${entry.name} to the host`}
											onClick={() => void save(entry.path)}>Save</button>
									</li>
								))}
							</ul>
						)}
					</div>
					<div className={saveZone}
						onDragEnter={(e) => { if (e.dataTransfer?.types.includes(GUEST_MIME)) { e.preventDefault(); setOverSave(true); } }}
						onDragOver={(e) => { if (e.dataTransfer?.types.includes(GUEST_MIME)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setOverSave(true); } }}
						onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOverSave(false); }}
						onDrop={(e) => {
							if (!e.dataTransfer?.types.includes(GUEST_MIME)) return;
							e.preventDefault(); e.stopPropagation(); setOverSave(false);
							const p = e.dataTransfer.getData(GUEST_MIME);
							if (p.startsWith("/")) void save(p);
						}}>
						{overSave ? "Release to save to the host" : "Drag a guest item here to save it to the host"}
					</div>
				</section>
			</div>

			{(notice || error) && (
				<div className="border-t border-ink/10 px-4 py-2 font-sans">
					{notice && <p className="text-[11.5px] text-ok">{notice}</p>}
					{error && <p className="text-[11.5px] text-err">{error}</p>}
				</div>
			)}
		</div>
	);
}
