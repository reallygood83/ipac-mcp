// Find uvx, or install a pinned copy of uv the first time it is needed, so
// students only install this one MCP. The download is checked against the
// SHA-256 hashes of the official release before anything is run.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, rename, rm, writeFile, chmod } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export const UV_VERSION = "0.11.32";

/** sha256 of each official uv-<target> archive for UV_VERSION (from the release's .sha256 files). */
const UV_ARCHIVES: Record<string, { target: string; ext: "tar.gz" | "zip"; sha256: string }> = {
  "darwin-arm64": {
    target: "aarch64-apple-darwin",
    ext: "tar.gz",
    sha256: "ed336d0ba49db8ef89b2b41fffa372ce63bd032f22a56f001c265891aec32829",
  },
  "darwin-x64": {
    target: "x86_64-apple-darwin",
    ext: "tar.gz",
    sha256: "77f5ca26c0de20e992a3677a174fe1121ee25c36f9b1434a863f75bf077a05eb",
  },
  "linux-x64": {
    target: "x86_64-unknown-linux-gnu",
    ext: "tar.gz",
    sha256: "aab924fd522efd06f1c5f3b93a243864fc453132c94b2dc49f1371b528a4b967",
  },
  "linux-arm64": {
    target: "aarch64-unknown-linux-gnu",
    ext: "tar.gz",
    sha256: "4d4fa08d95b06642e5800df6a22bd71455f23f988269e18da2847971d8c0bf31",
  },
  "win32-x64": {
    target: "x86_64-pc-windows-msvc",
    ext: "zip",
    sha256: "acfde570451cfdb8689fa159a138ee805ba4e241c466432750302c86254b0984",
  },
  "win32-arm64": {
    target: "aarch64-pc-windows-msvc",
    ext: "zip",
    sha256: "a7427ea0440bb826b6716d1837ff3d173b8e7d496cb09ee8f456b4e023a2fdcd",
  },
};

const UVX_NAME = process.platform === "win32" ? "uvx.exe" : "uvx";

export function uvHome(env: NodeJS.ProcessEnv = process.env) {
  if (env.IPAC_UV_DIR?.trim()) return env.IPAC_UV_DIR.trim();
  const base =
    process.platform === "win32"
      ? env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local")
      : env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache");
  return path.join(base, "ipac-mcp", `uv-${UV_VERSION}`);
}

/** Common install locations GUI apps (Claude Desktop) often miss on PATH. */
function knownLocations(env: NodeJS.ProcessEnv) {
  const home = os.homedir();
  const dirs =
    process.platform === "win32"
      ? [path.join(home, ".local", "bin"), path.join(env.USERPROFILE ?? home, ".cargo", "bin")]
      : [path.join(home, ".local", "bin"), path.join(home, ".cargo", "bin"), "/opt/homebrew/bin", "/usr/local/bin"];
  return dirs.map((dir) => path.join(dir, UVX_NAME));
}

function works(command: string) {
  const result = spawnSync(command, ["--version"], { encoding: "utf8", timeout: 15_000 });
  return !result.error && result.status === 0;
}

async function findFile(dir: string, name: string): Promise<string | undefined> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && entry.name === name) return full;
    if (entry.isDirectory()) {
      const found = await findFile(full, name);
      if (found) return found;
    }
  }
  return undefined;
}

export async function installUv(env: NodeJS.ProcessEnv = process.env, log: (line: string) => void = () => undefined) {
  const archive = UV_ARCHIVES[`${process.platform}-${process.arch}`];
  if (!archive) throw new Error(`uv 자동 설치를 지원하지 않는 환경입니다 (${process.platform}-${process.arch}). uv를 직접 설치하세요.`);
  const home = uvHome(env);
  const file = `uv-${archive.target}.${archive.ext}`;
  const url = `https://github.com/astral-sh/uv/releases/download/${UV_VERSION}/${file}`;
  log(`uv ${UV_VERSION}을 내려받는 중: ${url}`);

  const response = await fetch(url);
  if (!response.ok) throw new Error(`uv 다운로드 실패: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (digest !== archive.sha256) {
    throw new Error(`uv 다운로드의 SHA-256이 공식 값과 다릅니다 (받은 값 ${digest}). 실행하지 않았습니다.`);
  }

  const staging = `${home}.tmp-${process.pid}`;
  await rm(staging, { recursive: true, force: true });
  await mkdir(staging, { recursive: true });
  const archivePath = path.join(staging, file);
  await writeFile(archivePath, bytes);
  // tar ships with macOS, Linux and Windows 10+ (bsdtar, which also reads .zip).
  const untar = spawnSync("tar", ["-xf", archivePath, "-C", staging], { encoding: "utf8" });
  if (untar.error || untar.status !== 0) {
    throw new Error(`uv 압축 해제 실패: ${untar.error?.message ?? untar.stderr}`);
  }
  const uvx = await findFile(staging, UVX_NAME);
  if (!uvx) throw new Error("uv 압축 파일에 uvx가 없습니다.");
  const binDir = path.dirname(uvx);
  if (process.platform !== "win32") {
    await chmod(uvx, 0o755);
    const uv = path.join(binDir, "uv");
    if (existsSync(uv)) await chmod(uv, 0o755);
  }
  await rm(home, { recursive: true, force: true });
  await mkdir(path.dirname(home), { recursive: true });
  await rename(binDir, home);
  await rm(staging, { recursive: true, force: true });
  return path.join(home, UVX_NAME);
}

let resolving: Promise<string> | undefined;

/**
 * uvx on PATH → common install folders → our pinned copy → download it.
 * IPAC_NO_UV_DOWNLOAD=1 turns the download off.
 */
export function resolveUvx(env: NodeJS.ProcessEnv = process.env, log?: (line: string) => void): Promise<string> {
  resolving ??= (async () => {
    if (env.IPAC_UVX?.trim()) return env.IPAC_UVX.trim();
    if (works("uvx")) return "uvx";
    for (const candidate of [...knownLocations(env), path.join(uvHome(env), UVX_NAME)]) {
      if (existsSync(candidate) && works(candidate)) return candidate;
    }
    if (env.IPAC_NO_UV_DOWNLOAD === "1") {
      throw new Error("uvx를 찾을 수 없습니다. https://docs.astral.sh/uv/ 에서 uv를 설치하세요.");
    }
    return installUv(env, log);
  })().catch((error) => {
    resolving = undefined;
    throw error;
  });
  return resolving;
}
