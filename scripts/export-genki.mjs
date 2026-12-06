// Copies the game into a Genki checkout as the self-hosted "Michidoku" app.
// Usage: node scripts/export-genki.mjs /path/to/genki
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const target = process.argv[2];
if (!target) throw new Error("Falta la ruta de Genki");
const out = join(target, "public/games/michidoku");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const f of ["style.css", "app.js", "core.js", "state.js", "stats.js", "puzzles.js", "favicon.svg"]) cpSync(join(root, "public", f), join(out, f));
// Genki has its own shell, offline cache and install flow: no manifest, icons or service worker here.
const html = readFileSync(join(root, "public/index.html"), "utf8")
  .split("\n")
  .filter((l) => !/rel="(manifest|apple-touch-icon)"|name="theme-color"/.test(l))
  .join("\n");
writeFileSync(join(out, "index.html"), html);
cpSync(join(root, "LICENSE"), join(out, "LICENSE"));
console.log("Michidoku copiado a", out);
