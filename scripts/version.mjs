// The app's version lives in seven files (the MCP server in mcp-server/ ships with the app). This keeps them the same.
//
//   node scripts/version.mjs check            all files have the same version
//   node scripts/version.mjs check v0.2.0     ... and it matches this tag
//   node scripts/version.mjs set 0.2.0        writes the version into all files
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const write = (path, text) => writeFileSync(new URL(path, root), text);

const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
// `[package]` is the first section of Cargo.toml, so its first `version =` line is the app's
const CARGO_TOML = /^(version\s*=\s*")([^"]+)(")/m;
const CARGO_LOCK = /(\[\[package\]\]\r?\nname = "learninglist"\r?\nversion = ")([^"]+)(")/;
const MCP_LOCK = /(\[\[package\]\]\r?\nname = "learninglist-mcp"\r?\nversion = ")([^"]+)(")/;

function versions() {
  const lock = JSON.parse(read("package-lock.json"));
  return {
    "package.json": JSON.parse(read("package.json")).version,
    "package-lock.json": lock.version,
    'package-lock.json packages[""]': lock.packages?.[""]?.version,
    "src-tauri/tauri.conf.json": JSON.parse(read("src-tauri/tauri.conf.json")).version,
    "src-tauri/Cargo.toml": read("src-tauri/Cargo.toml").match(CARGO_TOML)?.[2],
    "src-tauri/Cargo.lock": read("src-tauri/Cargo.lock").match(CARGO_LOCK)?.[2],
    "mcp-server/Cargo.toml": read("mcp-server/Cargo.toml").match(CARGO_TOML)?.[2],
    "mcp-server/Cargo.lock": read("mcp-server/Cargo.lock").match(MCP_LOCK)?.[2],
  };
}

function setJsonVersion(path, version, also) {
  const data = JSON.parse(read(path));
  data.version = version;
  also?.(data);
  write(path, JSON.stringify(data, null, 2) + "\n");
}

function replaceIn(path, pattern, version) {
  const text = read(path);
  if (!pattern.test(text)) throw new Error(`no version found in ${path}`);
  write(path, text.replace(pattern, `$1${version}$3`));
}

const [command, arg] = process.argv.slice(2);

if (command === "set") {
  if (!arg || !SEMVER.test(arg)) {
    console.error("Usage: node scripts/version.mjs set <x.y.z>");
    process.exit(1);
  }
  setJsonVersion("package.json", arg);
  setJsonVersion("package-lock.json", arg, (lock) => {
    if (lock.packages?.[""]) lock.packages[""].version = arg;
  });
  setJsonVersion("src-tauri/tauri.conf.json", arg);
  replaceIn("src-tauri/Cargo.toml", CARGO_TOML, arg);
  replaceIn("src-tauri/Cargo.lock", CARGO_LOCK, arg);
  replaceIn("mcp-server/Cargo.toml", CARGO_TOML, arg);
  replaceIn("mcp-server/Cargo.lock", MCP_LOCK, arg);
  console.log(`Version set to ${arg} in all files.`);
} else if (command === "check") {
  const found = versions();
  const expected = arg ? arg.replace(/^v/, "") : found["package.json"];
  const wrong = Object.entries(found).filter(([, v]) => v !== expected);
  if (wrong.length > 0) {
    console.error(`Expected version ${expected}${arg ? ` (from ${arg})` : ""}, but:`);
    for (const [file, v] of wrong) console.error(`  ${file}: ${v ?? "(none)"}`);
    console.error("Fix with: node scripts/version.mjs set <x.y.z>");
    process.exit(1);
  }
  console.log(`All files have version ${expected}.`);
} else {
  console.error("Usage: node scripts/version.mjs check [tag] | set <x.y.z>");
  process.exit(1);
}
