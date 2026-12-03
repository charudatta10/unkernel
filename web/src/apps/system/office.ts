// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// Office: the local-first Web Office site, opened as a host-side page window.
// The site remains external so its large OnlyOffice/WebAssembly assets are
// not copied into the unkernel bundle.
import { OFFICE, openOffice } from "../../hostapps.ts";
import type { PageApp } from "../types.ts";

export default {
	kind: "page",
	...OFFICE,
	desc: "Local-first Word, Excel and PowerPoint editor",
	icon: { svg: '<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M6 3.5h8l4 4v13H6zM14 3.5v4h4M9 12h6M9 16h6"/>' },
	colors: ["#22c55e", "#166534"],
	open: openOffice,
} satisfies PageApp;
