import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
const config = "dist/server/wrangler.json";
const migrations = [
  ["table", "game_runs", "drizzle/0000_spotty_patriot.sql"],
  ["table", "replay_offers_v1", "drizzle/0001_replay_offers.sql"],
  ["trigger", "game_runs_fixed_identity", "drizzle/0002_owner_links.sql"],
  ["table", "replay_offer_exposures_v1", "drizzle/0003_offer_exposures.sql"],
];
const wrangler = "node_modules/wrangler/bin/wrangler.js";

if (!existsSync(config)) {
  throw new Error("Build first with `pnpm run build` to generate the local D1 config.");
}
if (!existsSync(wrangler)) {
  throw new Error("Install dependencies and keep the runtime migration in drizzle/.");
}

const common = [
  wrangler,
  "d1",
  "execute",
  "site-creator-d1",
  "--local",
  "--config",
  config,
  "--persist-to",
  ".wrangler/state",
  "--json",
];
for (const [kind, name, migration] of migrations) {
  const query = spawnSync(
    process.execPath,
    [...common, "--command", `SELECT name FROM sqlite_master WHERE type='${kind}' AND name='${name}'`],
    { encoding: "utf8" },
  );
  if (query.error) throw query.error;
  if (query.status !== 0) {
    process.stderr.write(query.stderr);
    process.exit(query.status ?? 1);
  }
  let existing;
  try {
    existing = JSON.parse(query.stdout).some((result) =>
      result.results?.some((row) => row.name === name),
    );
  } catch {
    throw new Error("Could not read the local D1 schema check response.");
  }
  if (existing) continue;

  const applied = spawnSync(
    process.execPath,
    [...common, "--file", migration],
    { encoding: "utf8" },
  );
  process.stdout.write(applied.stdout);
  process.stderr.write(applied.stderr);
  if (applied.error) throw applied.error;
  if (applied.status !== 0) process.exit(applied.status ?? 1);
  console.log(`Applied ${migration}.`);
}
