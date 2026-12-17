// Gateway: connect other MCP servers (stdio or Streamable HTTP) and re-expose
// their tools through this server under a short prefix (dart_, krx_, kis_, ...).
//
// Design notes
// - Each upstream runs as its own process (or remote URL). We never copy their
//   code; we only relay tools/list and tools/call.
// - A child process gets only a minimal environment plus the keys it declares,
//   so e.g. the KIS secret is never handed to the pykrx process.
// - An upstream is enabled only when its keys are present (or it needs none),
//   and RFMCP_DISABLE can switch any of them off.
// - Upstreams connect in the background. Tools that arrive after the client has
//   listed tools are announced with notifications/tools/list_changed.
import { readFileSync } from "node:fs";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport, getDefaultEnvironment } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { z } from "zod";
import { MCP_VERSION } from "./richgo.js";
import { resolveUvx } from "./uv.js";

export type UpstreamTransport =
  | { type: "stdio"; command: string; args: string[] }
  | { type: "http"; url: string };

export type UpstreamSpec = {
  /** Short id used in RFMCP_DISABLE and in the status tool. */
  id: string;
  /** Prefix added to every relayed tool name, e.g. "dart" -> dart_search_disclosures. */
  prefix: string;
  label: string;
  /** Where the data comes from, shown to the model in each tool description. */
  source: string;
  homepage: string;
  transport: UpstreamTransport;
  /** Environment variables passed through to the child process. */
  envKeys: string[];
  /** Enabled when any of these env vars is set. Empty = always enabled. */
  requiresAnyEnv: string[];
  /** How to get the keys, shown when the upstream is disabled. */
  keyHelp?: string;
  /** Default tool allowlist. Undefined = all tools. */
  include?: string[];
  /** If this env var equals "all", every tool is exposed regardless of include. */
  includeAllEnv?: string;
  notes?: string;
};

/** Pinned versions: a new upstream release cannot change behaviour silently. */
export const BUILTIN_UPSTREAMS: UpstreamSpec[] = [
  {
    id: "dart",
    prefix: "dart",
    label: "OpenDART (금융감독원 전자공시)",
    source: "OpenDART via opendart-mcp-server 1.4.12",
    homepage: "https://github.com/gyeongmin100/Open-Dart-Plugin",
    transport: {
      type: "stdio",
      command: "uvx",
      args: ["--from", "opendart-mcp-server==1.4.12", "opendartmcp"],
    },
    envKeys: ["DART_API_KEY"],
    requiresAnyEnv: ["DART_API_KEY"],
    keyHelp: "무료 키: https://opendart.fss.or.kr → 인증키 신청. DART_API_KEY로 설정.",
    // 87 tools upstream. Expose the ones a stock analysis actually needs;
    // RFMCP_DART_TOOLS=all exposes everything (including the Excel writer).
    include: [
      "search_disclosures",
      "get_company_info",
      "get_disclosure_document",
      "get_single_company_account",
      "get_multi_company_account",
      "get_single_full_financial",
      "get_single_financial_index",
      "get_multi_financial_index",
      "get_dividend_info",
      "get_largest_shareholder",
      "get_largest_shareholder_changes",
      "get_treasury_stock",
      "get_stock_total_qty",
      "get_executives",
      "get_employees",
      "get_audit_opinion",
      "get_large_holding_report",
      "get_executive_stock_report",
      "get_paid_capital_increase",
      "get_convertible_bond",
      "get_lawsuit_report",
    ],
    includeAllEnv: "RFMCP_DART_TOOLS",
  },
  {
    id: "krx",
    prefix: "krx",
    label: "KRX 시세·밸류에이션 (pykrx)",
    source: "KRX via pykrx-mcp 0.1.3",
    homepage: "https://github.com/sharebook-kr/pykrx-mcp",
    transport: {
      type: "stdio",
      command: "uvx",
      // pykrx-mcp imports mcp.server.fastmcp, which mcp 2.x removed.
      args: ["--with", "mcp<2", "--from", "pykrx-mcp==0.1.3", "pykrx-mcp"],
    },
    envKeys: [],
    requiresAnyEnv: [],
  },
  {
    id: "kis",
    prefix: "kis",
    label: "한국투자증권 시세 + 공모주 (kstock-mcp)",
    source: "KIS Open API + OpenDART via kstock-mcp 0.1.0 (read-only, no orders)",
    homepage: "https://github.com/ez2sarang/kstock-mcp",
    transport: {
      type: "stdio",
      command: "uvx",
      args: ["--from", "kstock-mcp==0.1.0", "kstock-mcp"],
    },
    envKeys: [
      "KIS_ENV",
      "KIS_APP_KEY",
      "KIS_APP_SECRET",
      "KIS_ACCOUNT_NO",
      "KIS_CANO",
      "KIS_ACNT_PRDT_CD",
      "DART_API_KEY",
      "KSTOCK_MCP_CACHE_DIR",
    ],
    requiresAnyEnv: ["KIS_APP_KEY", "DART_API_KEY"],
    keyHelp:
      "KIS 키: https://apiportal.koreainvestment.com (모의투자 키로 시작 권장, KIS_ENV=paper). 공모주·공시만 쓰려면 DART_API_KEY만 있어도 됨.",
  },
  {
    id: "hold",
    prefix: "hold",
    label: "HOLD! 지분·국민연금·내부자 매매",
    source: "DART ownership filings via whohold.com (remote MCP)",
    homepage: "https://github.com/oon4am-eng/hold-mcp",
    transport: { type: "http", url: "https://whohold.com/mcp" },
    envKeys: [],
    requiresAnyEnv: [],
    notes: "원격 서버라 질문 내용(종목·보유자 이름)이 whohold.com으로 전송됩니다.",
  },
  {
    id: "us",
    prefix: "us",
    label: "미국 주식 (Alpha Vantage)",
    source: "Alpha Vantage via av-mcp 0.3.1",
    homepage: "https://mcp.alphavantage.co",
    transport: {
      type: "stdio",
      command: "uvx",
      // av-mcp 0.3.1 uses the mcp 1.x Server.list_tools decorator.
      args: ["--with", "mcp<2", "--from", "av-mcp==0.3.1", "av-mcp"],
    },
    envKeys: ["ALPHA_VANTAGE_API_KEY"],
    requiresAnyEnv: ["ALPHA_VANTAGE_API_KEY"],
    keyHelp: "무료 키: https://www.alphavantage.co/support/#api-key (하루 25회). ALPHA_VANTAGE_API_KEY로 설정.",
    notes: "도구가 TOOL_LIST → TOOL_GET → TOOL_CALL 3단계로 동작합니다(100여 개 API를 필요할 때만 꺼내 씀).",
  },
];

/** Env vars a child needs to download packages and reach the network. Never secrets. */
const NETWORK_ENV_KEYS = [
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "NO_PROXY",
  "http_proxy",
  "https_proxy",
  "no_proxy",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "REQUESTS_CA_BUNDLE",
  "NODE_EXTRA_CA_CERTS",
  "PIP_INDEX_URL",
  "PIP_EXTRA_INDEX_URL",
  "XDG_CACHE_HOME",
  "XDG_CONFIG_HOME",
  "XDG_DATA_HOME",
  "LANG",
  "LC_ALL",
];

export function childEnv(spec: UpstreamSpec, source: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const env: Record<string, string> = { ...getDefaultEnvironment() };
  for (const key of [...NETWORK_ENV_KEYS, ...spec.envKeys]) {
    const value = source[key];
    if (value !== undefined && value !== "") env[key] = value;
  }
  for (const [key, value] of Object.entries(source)) {
    if (key.startsWith("UV_") && value) env[key] = value;
  }
  // Python children: make sure Korean text on stdio is UTF-8 on every OS.
  env.PYTHONIOENCODING ??= "utf-8";
  env.PYTHONUTF8 ??= "1";
  return env;
}

const TOOL_NAME_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export function relayedToolName(prefix: string, tool: string) {
  const name = `${prefix}_${tool}`.replace(/[^a-zA-Z0-9_-]/g, "_");
  return name.length > 64 ? name.slice(0, 64) : name;
}

export function selectTools<T extends { name: string }>(spec: UpstreamSpec, tools: T[], env: NodeJS.ProcessEnv = process.env) {
  const all = spec.includeAllEnv && env[spec.includeAllEnv]?.trim().toLowerCase() === "all";
  if (all || !spec.include) return tools;
  const allow = new Set(spec.include);
  return tools.filter((tool) => allow.has(tool.name));
}

/** Upstream JSON Schema -> zod, so McpServer validates and re-lists it. */
export function jsonSchemaToZod(schema: unknown) {
  try {
    if (schema && typeof schema === "object") {
      return z.fromJSONSchema(schema as Parameters<typeof z.fromJSONSchema>[0]);
    }
  } catch {
    // fall through: accept any object and let the upstream validate it.
  }
  return z.looseObject({});
}

const customSpecSchema = z.object({
  id: z.string().regex(/^[a-z0-9_-]{1,20}$/),
  prefix: z.string().regex(/^[a-zA-Z0-9]{1,16}$/),
  label: z.string().min(1),
  source: z.string().default("custom upstream"),
  homepage: z.string().default(""),
  transport: z.union([
    z.object({ type: z.literal("stdio"), command: z.string().min(1), args: z.array(z.string()).default([]) }),
    z.object({ type: z.literal("http"), url: z.string().url() }),
  ]),
  envKeys: z.array(z.string()).default([]),
  requiresAnyEnv: z.array(z.string()).default([]),
  keyHelp: z.string().optional(),
  include: z.array(z.string()).optional(),
  includeAllEnv: z.string().optional(),
  notes: z.string().optional(),
});

/** Built-ins plus RFMCP_UPSTREAMS_FILE (a JSON array). Same id replaces a built-in. */
export function loadUpstreamSpecs(env: NodeJS.ProcessEnv = process.env): { specs: UpstreamSpec[]; errors: string[] } {
  const specs = new Map(BUILTIN_UPSTREAMS.map((spec) => [spec.id, spec]));
  const errors: string[] = [];
  const file = env.RFMCP_UPSTREAMS_FILE?.trim();
  if (file) {
    try {
      const parsed = z.array(customSpecSchema).parse(JSON.parse(readFileSync(file, "utf8")));
      for (const spec of parsed) specs.set(spec.id, spec);
    } catch (error) {
      errors.push(`RFMCP_UPSTREAMS_FILE (${file}): ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { specs: [...specs.values()], errors };
}

export type UpstreamStatus = "disabled" | "connecting" | "connected" | "error";

type UpstreamState = {
  spec: UpstreamSpec;
  status: UpstreamStatus;
  reason?: string;
  tools: string[];
  hiddenTools: number;
  client?: Client;
  connecting?: Promise<void>;
  stderrTail: string;
  connectedAt?: string;
};

function disabledReason(spec: UpstreamSpec, env: NodeJS.ProcessEnv): string | undefined {
  const off = (env.RFMCP_DISABLE ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  if (off.includes(spec.id) || off.includes("all")) return `RFMCP_DISABLE에 '${spec.id}'가 있어 꺼져 있습니다.`;
  if (spec.requiresAnyEnv.length > 0 && !spec.requiresAnyEnv.some((key) => env[key]?.trim())) {
    return `키가 없어 꺼져 있습니다: ${spec.requiresAnyEnv.join(" 또는 ")} 중 하나가 필요합니다.`;
  }
  return undefined;
}

function friendlyError(error: unknown, spec: UpstreamSpec) {
  let message = error instanceof Error ? error.message : String(error);
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : undefined;
  if (cause && !message.includes(cause)) message = `${message} (${cause})`;
  if (spec.transport.type === "stdio" && /ENOENT/.test(message)) {
    return `'${spec.transport.command}' 명령을 찾을 수 없습니다. ipac-mcp setup을 실행하거나 uv를 설치하세요: https://docs.astral.sh/uv/getting-started/installation/`;
  }
  return message;
}

export class Gateway {
  private readonly states = new Map<string, UpstreamState>();
  private readonly configErrors: string[];

  constructor(
    private readonly server: McpServer,
    private readonly env: NodeJS.ProcessEnv = process.env,
    specs?: UpstreamSpec[],
  ) {
    const loaded = specs ? { specs, errors: [] } : loadUpstreamSpecs(env);
    this.configErrors = loaded.errors;
    for (const spec of loaded.specs) {
      const reason = disabledReason(spec, env);
      this.states.set(spec.id, {
        spec,
        status: reason ? "disabled" : "connecting",
        reason,
        tools: [],
        hiddenTools: 0,
        stderrTail: "",
      });
    }
  }

  /**
   * Connect every enabled upstream in the background. Resolves when all have
   * settled or after waitMs, whichever comes first; the rest keep connecting.
   */
  async start(waitMs = 0): Promise<void> {
    const all = Promise.allSettled(
      [...this.states.values()].filter((state) => state.status === "connecting").map((state) => this.connect(state, true)),
    );
    await Promise.race([all, new Promise((resolve) => setTimeout(resolve, Math.max(0, waitMs)).unref())]);
  }

  /** Resolves when no upstream is still connecting (for tests and scripts). */
  async settled() {
    await Promise.allSettled([...this.states.values()].map((state) => state.connecting));
  }

  async close() {
    await Promise.allSettled([...this.states.values()].map((state) => state.client?.close()));
  }

  private connect(state: UpstreamState, registerTools: boolean): Promise<void> {
    if (state.connecting) return state.connecting;
    state.connecting = this.doConnect(state, registerTools).finally(() => {
      state.connecting = undefined;
    });
    return state.connecting;
  }

  private async doConnect(state: UpstreamState, registerTools: boolean) {
    const { spec } = state;
    state.status = "connecting";
    state.reason = undefined;
    const client = new Client({ name: "richgo-finance-mcp-gateway", version: MCP_VERSION });
    try {
      if (spec.transport.type === "stdio") {
        // "uvx" is resolved (and installed if missing) so students need no separate setup.
        const command =
          spec.transport.command === "uvx" ? await resolveUvx(this.env) : spec.transport.command;
        const transport = new StdioClientTransport({
          command,
          args: spec.transport.args,
          env: childEnv(spec, this.env),
          stderr: "pipe",
        });
        transport.stderr?.on("data", (chunk: Buffer) => {
          state.stderrTail = (state.stderrTail + chunk.toString("utf8")).slice(-1500);
        });
        await client.connect(transport, { timeout: Number(this.env.RFMCP_UPSTREAM_TIMEOUT_MS ?? 180_000) });
      } else {
        await client.connect(new StreamableHTTPClientTransport(new URL(spec.transport.url)), {
          timeout: Number(this.env.RFMCP_UPSTREAM_TIMEOUT_MS ?? 30_000),
        });
      }
      client.onclose = () => {
        if (state.client === client) {
          state.client = undefined;
          state.status = "error";
          state.reason = "연결이 끊겼습니다. 다음 호출 때 다시 연결합니다.";
        }
      };

      if (registerTools) {
        const listed = await client.listTools();
        const selected = selectTools(spec, listed.tools, this.env);
        state.hiddenTools = listed.tools.length - selected.length;
        for (const tool of selected) this.registerRelayedTool(state, tool);
      }
      state.client = client;
      state.status = "connected";
      state.connectedAt = new Date().toISOString();
    } catch (error) {
      state.status = "error";
      state.reason = friendlyError(error, spec);
      await client.close().catch(() => undefined);
      throw error;
    }
  }

  private registerRelayedTool(
    state: UpstreamState,
    tool: { name: string; title?: string; description?: string; inputSchema: unknown; annotations?: Record<string, unknown> },
  ) {
    const { spec } = state;
    const name = relayedToolName(spec.prefix, tool.name);
    if (!TOOL_NAME_RE.test(name) || state.tools.includes(name)) return;
    const description = [`[${spec.label} · 출처: ${spec.source}]`, tool.description ?? tool.title ?? tool.name]
      .join(" ")
      .slice(0, 4000);
    try {
      this.server.registerTool(
        name,
        {
          title: tool.title ?? `${spec.label}: ${tool.name}`,
          description,
          inputSchema: jsonSchemaToZod(tool.inputSchema),
          annotations: { ...(tool.annotations ?? {}), openWorldHint: true },
        },
        async (args: unknown) => this.callUpstream(state, tool.name, (args ?? {}) as Record<string, unknown>),
      );
      state.tools.push(name);
    } catch (error) {
      // Name clash with a native tool or another upstream: skip, report in status.
      state.reason = `도구 ${name} 등록 실패: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  private async callUpstream(state: UpstreamState, toolName: string, args: Record<string, unknown>) {
    try {
      if (!state.client) await this.connect(state, false);
      if (!state.client) throw new Error(state.reason ?? "upstream unavailable");
      const result = await state.client.callTool(
        { name: toolName, arguments: args },
        undefined,
        { timeout: Number(this.env.RFMCP_UPSTREAM_CALL_TIMEOUT_MS ?? 120_000) },
      );
      return result as { content: Array<{ type: "text"; text: string }>; isError?: boolean };
    } catch (error) {
      return {
        isError: true,
        content: [
          {
            type: "text" as const,
            text: `[${state.spec.label}] 호출 실패: ${friendlyError(error, state.spec)}. rf_sources_status로 연결 상태를 확인하세요.`,
          },
        ],
      };
    }
  }

  /** Never echo a key back, even if an upstream printed it in a traceback. */
  private redact(spec: UpstreamSpec, text: string) {
    let out = text;
    for (const key of spec.envKeys) {
      const value = this.env[key];
      if (value && value.length >= 6) out = out.split(value).join(`<${key}>`);
    }
    return out;
  }

  status() {
    return {
      configErrors: this.configErrors,
      upstreams: [...this.states.values()].map((state) => ({
        id: state.spec.id,
        label: state.spec.label,
        source: state.spec.source,
        homepage: state.spec.homepage,
        status: state.status,
        reason: state.reason,
        toolPrefix: `${state.spec.prefix}_`,
        tools: state.tools,
        hiddenTools: state.hiddenTools || undefined,
        hiddenToolsHint:
          state.hiddenTools && state.spec.includeAllEnv
            ? `${state.spec.includeAllEnv}=all 로 숨긴 도구까지 모두 노출할 수 있습니다.`
            : undefined,
        keyHelp: state.status === "disabled" ? state.spec.keyHelp : undefined,
        notes: state.spec.notes,
        connectedAt: state.connectedAt,
        stderrTail:
          state.status === "error" && state.stderrTail ? this.redact(state.spec, state.stderrTail.slice(-600)) : undefined,
      })),
    };
  }
}
