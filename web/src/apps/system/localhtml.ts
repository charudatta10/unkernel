// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// Local HTML: preview a host .html/.htm file in a small page window.
import { LOCAL_HTML, openLocalHtml } from "../../hostapps.ts";
import type { PageApp } from "../types.ts";

export default {
	kind: "page",
	...LOCAL_HTML,
	desc: "Open a local HTML file",
	icon: { svg: '<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"/>' },
	colors: ["#f59e0b", "#92400e"],
	open: openLocalHtml,
} satisfies PageApp;
