// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// File Transfer (filetransfer.ts, components/FileTransfer.tsx): host files
// and folders into the guest, and guest files and folders saved through the
// browser. Its name and chrome icon are its window's (filetransfer.ts
// FILE_TRANSFER).
import { FILE_TRANSFER, FILE_TRANSFER_WIN, fileTransferUnavailable, openFileTransfer } from "../../filetransfer.ts";
import type { PageApp } from "../types.ts";

export default {
	kind: "page",
	...FILE_TRANSFER,
	desc: "Files and folders between the host and the guest, by drag and drop",
	// Two arrows, one up and one down.
	icon: { svg: '<path d="M8 20V4M8 4 4.5 7.5M8 4l3.5 3.5M16 4v16M16 20l-3.5-3.5M16 20l3.5-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' },
	colors: ["#0ea5e9", "#0c4a6e"],
	win: FILE_TRANSFER_WIN,
	open: openFileTransfer,
	unavailable: fileTransferUnavailable,
} satisfies PageApp;
