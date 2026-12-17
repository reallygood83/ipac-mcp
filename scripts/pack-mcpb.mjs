// Build dist/ipac-mcp.mcpb: a one-click Claude Desktop extension.
// Stages only what the extension needs (compiled code + production deps).
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const stage = path.join(root, "build", "mcpb");
const out = path.join(root, "build", "ipac-mcp.mcpb");
const run = (cmd, args, cwd = root) => execFileSync(cmd, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });

const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const manifest = JSON.parse(readFileSync(path.join(root, "manifest.json"), "utf8"));
if (manifest.version !== pkg.version) {
  throw new Error(`manifest.json version ${manifest.version} != package.json ${pkg.version}`);
}

run("npm", ["run", "build"]);
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
for (const file of ["dist", "commands", "manifest.json", "package.json", "package-lock.json", "README.md", "THIRD_PARTY_NOTICES.md"]) {
  cpSync(path.join(root, file), path.join(stage, file), { recursive: true });
}
// The extension runs `node dist/index.js`; no build step or devDependencies needed.
const stagedPkg = JSON.parse(readFileSync(path.join(stage, "package.json"), "utf8"));
delete stagedPkg.scripts;
writeFileSync(path.join(stage, "package.json"), JSON.stringify(stagedPkg, null, 2));
run("npm", ["ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], stage);
rmSync(out, { force: true });
run("npx", ["--no-install", "mcpb", "pack", stage, out]);
console.log(`\n✓ ${path.relative(root, out)}`);
