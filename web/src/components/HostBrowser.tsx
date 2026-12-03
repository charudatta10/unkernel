// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// A deliberately small host-side browser surface. It is only a URL bar and
// an iframe: no browser engine or client-side networking package is bundled.
import { useEffect, useRef, useState, type FormEvent } from "react";

export interface HostBrowserProps {
	initialUrl: string;
	placeholder?: string;
}

const validUrl = (value: string): string | null => {
	const input = value.trim();
	if (!input) return null;
	const source = /^[a-z][a-z\d+.-]*:\/\//i.test(input) ? input : `https://${input}`;
	try {
		const url = new URL(source);
		return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
	} catch {
		return null;
	}
};

export function HostBrowser({ initialUrl, placeholder = "https://example.com" }: HostBrowserProps) {
	const frame = useRef<HTMLIFrameElement>(null);
	const [frameReady, setFrameReady] = useState(false);
	const [canEmbed] = useState(() => typeof HTMLIFrameElement !== "undefined" && "credentialless" in HTMLIFrameElement.prototype);
	const [url, setUrl] = useState(initialUrl);
	const [address, setAddress] = useState(initialUrl);
	const [error, setError] = useState<string | null>(null);
	const [loaded, setLoaded] = useState(false);

	useEffect(() => {
		setLoaded(false);
		const timer = window.setTimeout(() => {
			if (!loaded) setError("This site cannot be embedded here. Use ↗ to open it in a browser tab.");
		}, 5000);
		return () => window.clearTimeout(timer);
	}, [url, loaded]);

	function navigate(event?: FormEvent): void {
		event?.preventDefault();
		const next = validUrl(address);
		if (!next) {
			setError("Enter an http:// or https:// address");
			return;
		}
		setError(null);
		setAddress(next);
		setUrl(next);
	}

	function move(direction: "back" | "forward"): void {
		const content = frame.current?.contentWindow;
		if (!content) return;
		if (direction === "back") content.history.back();
		else content.history.forward();
	}

	return (
		<div className="flex h-full min-h-0 flex-col bg-bg text-fg" data-kw-host-browser>
			<form className="flex items-center gap-1 border-b border-ink/10 bg-ink/[0.04] p-1.5 font-sans" onSubmit={navigate}>
				<button type="button" className="btn btn-sm px-2" onClick={() => move("back")} title="Back" aria-label="Back">←</button>
				<button type="button" className="btn btn-sm px-2" onClick={() => move("forward")} title="Forward" aria-label="Forward">→</button>
				<button type="button" className="btn btn-sm px-2" onClick={() => frame.current?.contentWindow?.location.reload()} title="Reload" aria-label="Reload">↻</button>
				<input
					className="field h-8 min-w-0 flex-1 px-2 text-[12.5px]"
					value={address}
					onChange={(event) => setAddress(event.target.value)}
					placeholder={placeholder}
					aria-label="Web address"
					spellCheck={false}
				/>
				<button type="submit" className="btn btn-primary btn-sm">Go</button>
				<a className="btn btn-sm px-2" href={url} target="_blank" rel="noopener noreferrer" title="Open in a new browser tab" aria-label="Open externally">↗</a>
			</form>
			{error && <p className="border-b border-ink/10 px-3 py-1 text-[11.5px] text-err">{error}</p>}
			<div className="relative min-h-0 flex-1 bg-white">
				{!canEmbed ? (
					<div className="absolute inset-0 grid place-items-center bg-bg p-6 text-center font-sans">
						<div className="max-w-md">
							<p className="mb-2 text-[14px] font-semibold">Open this site in a browser tab</p>
							<p className="mb-4 text-[12px] text-muted">This browser does not support the isolated iframe mode required by unkernel. The site can still open normally in Zen.</p>
							<a className="btn btn-primary" href={url} target="_blank" rel="noopener noreferrer">Open externally ↗</a>
						</div>
					</div>
				) : <iframe
					key={url}
					// The desktop page is cross-origin isolated for WebAssembly.
					// Credentialless lets ordinary public sites load inside this
					// small browser without weakening isolation for the desktop.
					ref={(node) => {
						frame.current = node;
						if (node) {
							// Set this before assigning src. Setting the
							// attribute after an iframe already started its
							// request is too late in Chromium.
							node.setAttribute("credentialless", "");
							setFrameReady(true);
						}
					}}
					src={frameReady ? url : undefined}
					title="Web page"
					className="absolute inset-0 h-full w-full border-0"
					allow="fullscreen; clipboard-read; clipboard-write"
					onLoad={() => {
						setLoaded(true);
						setError(null);
					}}
				/>}
			</div>
		</div>
	);
}
