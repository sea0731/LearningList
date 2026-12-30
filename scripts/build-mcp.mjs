// Builds the MCP server (mcp-server/) and puts it where Tauri bundles it with the app:
// src-tauri/binaries/learninglist-mcp-<target triple>.exe (`bundle.externalBin`).
//
//   node scripts/build-mcp.mjs               release build, always
//   node scripts/build-mcp.mjs --if-missing  only when there is none yet (for `tauri dev`)
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const ext = process.platform === "win32" ? ".exe" : "";
const triple = execFileSync("rustc", ["-vV"], { encoding: "utf8" }).match(/^host: (\S+)/m)[1];
const target = `${root}src-tauri/binaries/learninglist-mcp-${triple}${ext}`;

if (process.argv.includes("--if-missing") && existsSync(target)) {
  console.log(`MCP server already there: ${target}`);
  process.exit(0);
}

execFileSync("cargo", ["build", "--release", "--manifest-path", `${root}mcp-server/Cargo.toml`], {
  stdio: "inherit",
});
mkdirSync(`${root}src-tauri/binaries`, { recursive: true });
copyFileSync(`${root}mcp-server/target/release/learninglist-mcp${ext}`, target);
console.log(`MCP server copied to ${target}`);
