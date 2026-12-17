// `ipac-mcp setup`: download every bundled Python MCP once and report what is
// ready, so the first chat does not wait for downloads. Missing uv is
// installed automatically (see uv.ts).
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { BUILTIN_UPSTREAMS, Gateway, type UpstreamSpec } from "./gateway.js";
import { MCP_VERSION } from "./richgo.js";
import { resolveUvx } from "./uv.js";

/** Placeholder values so every upstream starts; they never reach a real API. */
function prewarmEnv(specs: UpstreamSpec[]): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, RFMCP_DISABLE: "" };
  for (const spec of specs) {
    for (const key of spec.requiresAnyEnv) env[key] = env[key]?.trim() ? env[key] : "prewarm-placeholder";
  }
  return env;
}

export async function runSetup({ quiet = false } = {}) {
  const log = (line = "") => {
    if (!quiet) console.log(line);
  };
  log(`ipac-mcp ${MCP_VERSION} setup`);

  let uvx: string;
  try {
    uvx = await resolveUvx(process.env, log);
  } catch (error) {
    log(`✗ ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
  log(`✓ uv 준비됨: ${uvx}`);

  // Prewarm only the stdio (Python) upstreams; remote ones have nothing to download.
  const specs = BUILTIN_UPSTREAMS.filter((spec) => spec.transport.type === "stdio");
  log(`Python MCP ${specs.length}개를 내려받는 중입니다 (처음엔 1~2분)...`);
  const gateway = new Gateway(new McpServer({ name: "setup", version: MCP_VERSION }), prewarmEnv(specs), specs);
  await gateway.start(Number(process.env.RFMCP_UPSTREAM_TIMEOUT_MS ?? 300_000));
  await gateway.settled();
  const status = gateway.status();
  await gateway.close();

  let failed = 0;
  for (const upstream of status.upstreams) {
    const ok = upstream.status === "connected";
    if (!ok) failed += 1;
    log(`${ok ? "✓" : "✗"} ${upstream.label}: ${ok ? `도구 ${upstream.tools.length}개 준비됨` : upstream.reason}`);
  }

  log();
  log("키 설정 상태 (MCP 클라이언트 env에 넣은 값 기준이 아니라, 지금 이 터미널 기준입니다):");
  const keys: Array<[string, string]> = [
    ["DART_API_KEY", "공시·재무 (dart_, kis_ 일부)"],
    ["KIS_APP_KEY", "한국투자증권 시세 (kis_)"],
    ["ALPHA_VANTAGE_API_KEY", "미국 주식 (us_)"],
    ["ECOS_API_KEY", "한국은행 금리·환율·물가 (ecos_)"],
  ];
  for (const [key, label] of keys) log(`  ${process.env[key]?.trim() ? "✓" : "·"} ${key.padEnd(22)} ${label}`);
  log("  키 없이도 불리자(richgo_), KRX(krx_), HOLD!(hold_)는 동작합니다.");
  return failed === 0 ? 0 : 1;
}
