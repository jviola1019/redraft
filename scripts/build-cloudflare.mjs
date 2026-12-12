// Build for a Cloudflare Workers account (free plan) instead of ChatGPT Sites.
// Uses deploy/cloudflare/config.json for the real D1 binding and switches the
// game API to guest identity. The default `pnpm run build` is unchanged.
import { fileURLToPath } from "node:url";

process.env.REDRAFT_TARGET = "cloudflare";
const runner = new URL("./run-framework.mjs", import.meta.url);
process.argv = [process.execPath, fileURLToPath(runner), "build", ...process.argv.slice(2)];
await import(runner.href);
