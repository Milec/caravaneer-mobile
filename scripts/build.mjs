// Assembles the deployable site in dist/: the app shell from public/ plus a
// self-hosted copy of Ruffle, with a cache version stamped into the service worker.
import { cp, mkdir, readdir, readFile, rm, writeFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const ruffleSrc = join(root, "node_modules", "@ruffle-rs", "ruffle");

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await cp(join(root, "public"), dist, { recursive: true });

const ruffleDest = join(dist, "ruffle");
await mkdir(ruffleDest, { recursive: true });
for (const f of await readdir(ruffleSrc)) {
  if (f.endsWith(".js") || f.endsWith(".wasm") || f.startsWith("LICENSE")) {
    await cp(join(ruffleSrc, f), join(ruffleDest, f));
  }
}

// Hash everything that ships so the service worker cache rolls over on change.
const hash = createHash("sha256");
async function walk(dir) {
  for (const entry of (await readdir(dir)).sort()) {
    const p = join(dir, entry);
    if ((await stat(p)).isDirectory()) await walk(p);
    else if (!p.endsWith("sw.js")) hash.update(entry).update(await readFile(p));
  }
}
await walk(dist);
const version = hash.digest("hex").slice(0, 12);

const swPath = join(dist, "sw.js");
await writeFile(swPath, (await readFile(swPath, "utf8")).replace("__BUILD_VERSION__", version));

const hasGame = await stat(join(dist, "game", "caravaneer.swf")).then(() => true, () => false);
console.log(`Built dist/ (cache version ${version}); bundled SWF: ${hasGame ? "yes" : "no - players will pick a file"}`);
