import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync } from "node:fs";
import { join, extname } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const out = join(root, "dist");
mkdirSync(out, { recursive: true });

const data = readFileSync(join(root, "data", "pharmacies.json"), "utf8");
writeFileSync(join(root, "src", "data.js"), "export const DATA = " + data + ";\n");

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};

const pub = join(root, "public");
const assets = {};
for (const name of readdirSync(pub)) {
  const full = join(pub, name);
  if (!statSync(full).isFile()) continue;
  const ext = extname(name);
  if (!types[ext]) continue;
  assets["/" + name] = { type: types[ext], body: readFileSync(full, "utf8") };
}
writeFileSync(join(root, "src", "assets.js"), "export const ASSETS = " + JSON.stringify(assets) + ";\n");

for (const f of ["worker.js", "data.js", "assets.js"]) {
  writeFileSync(join(out, f), readFileSync(join(root, "src", f), "utf8"));
}

const size = statSync(join(out, "data.js")).size + statSync(join(out, "assets.js")).size + statSync(join(out, "worker.js")).size;
console.log("built dist/ — " + Object.keys(assets).length + " assets, " + (size / 1024).toFixed(0) + " KB");
