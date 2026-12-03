// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// Light Browser: a small host-side iframe browser; it does not install a
// guest browser or add a browser engine to the page.
import { LIGHT_BROWSER, openLightBrowser } from "../../hostapps.ts";
import type { PageApp } from "../types.ts";

export default {
	kind: "page",
	...LIGHT_BROWSER,
	desc: "A very light host-side web browser",
	icon: { svg: '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-6.4-3.8-9S9.5 5.6 12 3Z"/></g>' },
	colors: ["#38bdf8", "#075985"],
	open: openLightBrowser,
} satisfies PageApp;
