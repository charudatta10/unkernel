// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// Host-side web windows: the lightweight browser and the Office shortcut.
import { createElement } from "react";
import type { AppMeta } from "./apps/types.ts";
import { HostBrowser } from "./components/HostBrowser.tsx";
import { LocalHtml } from "./components/LocalHtml.tsx";
import { wm } from "./wm.ts";

export const LIGHT_BROWSER: AppMeta = { id: "light-browser", title: "Light Browser", glyph: "🌐" };
export const OFFICE: AppMeta = { id: "office", title: "Office", glyph: "📄" };
export const LOCAL_HTML: AppMeta = { id: "local-html", title: "Local HTML", glyph: "HTML" };

const BROWSER_WIN = "light-browser";
const OFFICE_WIN = "office";
const LOCAL_HTML_WIN = "local-html";
const OFFICE_URL = "https://charudatta10.github.io/office-website/";

function openHostPage(id: string, meta: AppMeta, initialUrl: string, width: number, height: number): void {
	if (wm.get(id)) {
		wm.focus(id);
		return;
	}
	wm.open({
		id,
		meta,
		content: createElement(HostBrowser, { initialUrl }),
		w: width,
		h: height,
		minW: 420,
		minH: 280,
	});
}

export const openLightBrowser = (): void => openHostPage(BROWSER_WIN, LIGHT_BROWSER, "https://example.com/", 900, 620);
export const openOffice = (): void => openHostPage(OFFICE_WIN, OFFICE, OFFICE_URL, 1000, 700);

export function openLocalHtml(): void {
	if (wm.get(LOCAL_HTML_WIN)) {
		wm.focus(LOCAL_HTML_WIN);
		return;
	}
	wm.open({
		id: LOCAL_HTML_WIN,
		meta: LOCAL_HTML,
		content: createElement(LocalHtml),
		w: 900,
		h: 620,
		minW: 420,
		minH: 280,
	});
}
