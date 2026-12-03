// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// Local HTML viewer: a small host-side window for opening a user-selected
// HTML file without copying it into the guest or adding a dependency.
import { useEffect, useRef, useState, type DragEvent } from "react";

const isHtml = (file: File): boolean => /\.html?$/i.test(file.name) || file.type === "text/html";

export function LocalHtml() {
	const input = useRef<HTMLInputElement>(null);
	const [file, setFile] = useState<File | null>(null);
	const [url, setUrl] = useState<string | null>(null);
	const [dragging, setDragging] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (!file) {
			setUrl(null);
			return;
		}
		const next = URL.createObjectURL(file);
		setUrl(next);
		return () => URL.revokeObjectURL(next);
	}, [file]);

	function choose(files: FileList | File[] | null): void {
		const next = files?.[0];
		if (!next) return;
		if (!isHtml(next)) {
			setError("Choose an .html or .htm file");
			return;
		}
		setError(null);
		setFile(next);
	}

	function drop(event: DragEvent<HTMLDivElement>): void {
		event.preventDefault();
		event.stopPropagation();
		setDragging(false);
		choose(event.dataTransfer.files);
	}

	return (
		<div
			className="flex h-full min-h-0 flex-col bg-bg text-fg"
			onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
			onDragLeave={() => setDragging(false)}
			onDrop={drop}
		>
			<div className="flex items-center gap-2 border-b border-ink/10 p-2 font-sans">
				<button type="button" className="btn btn-primary btn-sm" onClick={() => input.current?.click()}>Open HTML…</button>
				<input ref={input} hidden type="file" accept=".html,.htm,text/html" onChange={(event) => choose(event.target.files)} />
				<span className="min-w-0 flex-1 truncate text-[12px] text-muted">{file?.name ?? "No file selected"}</span>
			</div>
			{error && <p className="border-b border-ink/10 px-3 py-1 text-[11.5px] text-err">{error}</p>}
			<div className="relative min-h-0 flex-1 bg-white">
				{url ? (
					<iframe
						key={url}
						src={url}
						title={file?.name ?? "Local HTML file"}
						className="absolute inset-0 h-full w-full border-0"
						sandbox="allow-forms allow-modals allow-popups allow-scripts"
					/>
				) : (
					<div className={`absolute inset-0 grid place-items-center p-6 text-center font-sans ${dragging ? "bg-accent/10" : "bg-bg"}`}>
						<div>
							<p className="mb-1 text-[14px] font-semibold">{dragging ? "Drop HTML file here" : "Open a local HTML file"}</p>
							<p className="text-[12px] text-muted">Choose a file or drag it into this window.</p>
						</div>
					</div>
				)}
			</div>
		</div>
	);
}
