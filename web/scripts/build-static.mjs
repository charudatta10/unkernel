// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// Static build entry point. Node runs the build script; the resulting site
// needs only a static HTTP server (the guest preview relay is unavailable).
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

// Vite and Nitro do not need Bun at runtime. This intentionally invokes the
// installed Vite CLI with Node, so a static deployment only needs Node for
// building and no Bun-specific runtime.
const result = spawnSync(process.execPath, [resolve(import.meta.dirname, "../node_modules/vite/bin/vite.js"), "build"], {
	env: { ...process.env, NITRO_PRESET: "static" },
	stdio: "inherit",
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
