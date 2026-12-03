// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// The File Transfer window (components/FileTransfer.tsx): host files and
// folders dropped on its left side go into the guest, and guest files and
// folders picked or dragged from its right side are saved through the
// browser. It is a page app (apps/system/filetransfer.ts), opened from the
// launcher.
import { createElement } from "react";
import type { AppMeta } from "./apps/types.ts";
import { FileTransfer } from "./components/FileTransfer.tsx";
import { TransferIcon } from "./components/icons.tsx";
import { KW } from "./kw.ts";
import { isHeld, isRunning, ui$ } from "./store.ts";
import { wm } from "./wm.ts";

export const FILE_TRANSFER: AppMeta = { id: "file-transfer", title: "File Transfer", glyph: TransferIcon };
export const FILE_TRANSFER_WIN = "file-transfer";

/** Why a transfer cannot run now, or null. */
export function fileTransferUnavailable(): string | null {
	const s = ui$().get();
	return KW.vm && isRunning(s) && !isHeld(s) ? null : "the system is not running";
}

/** Open the File Transfer window, or bring it to the front. */
export function openFileTransfer(): void {
	if (wm.get(FILE_TRANSFER_WIN)) {
		wm.focus(FILE_TRANSFER_WIN);
		return;
	}
	wm.open({
		id: FILE_TRANSFER_WIN,
		meta: FILE_TRANSFER,
		content: createElement(FileTransfer),
		w: 900,
		h: 620,
		minW: 560,
		minH: 380,
		dockId: "dock-file-transfer",
	});
}
