import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { BUILTIN_UPSTREAMS, Gateway, childEnv, relayedToolName, selectTools, type UpstreamSpec } from "../src/gateway.js";

const echoSpec: UpstreamSpec = {
  id: "echo",
  prefix: "echo",
  label: "Echo",
  source: "test",
  homepage: "",
  transport: {
    type: "stdio",
    command: process.execPath,
    args: ["--import", "tsx", fileURLToPath(new URL("./fixtures/echo-upstream.ts", import.meta.url))],
  },
  envKeys: ["ECHO_TOKEN"],
  requiresAnyEnv: [],
};

test("relayed names are prefixed and MCP-safe", () => {
  assert.equal(relayedToolName("dart", "search_disclosures"), "dart_search_disclosures");
  assert.equal(relayedToolName("x", "a.b c"), "x_a_b_c");
  assert.equal(relayedToolName("p", "n".repeat(100)).length, 64);
});

test("DART exposes a curated subset unless RFMCP_DART_TOOLS=all", () => {
  const dart = BUILTIN_UPSTREAMS.find((spec) => spec.id === "dart")!;
  const tools = [{ name: "search_disclosures" }, { name: "create_financial_workbook" }];
  assert.deepEqual(selectTools(dart, tools, {}).map((t) => t.name), ["search_disclosures"]);
  assert.equal(selectTools(dart, tools, { RFMCP_DART_TOOLS: "all" }).length, 2);
});

test("a child only receives its own keys", () => {
  const krx = BUILTIN_UPSTREAMS.find((spec) => spec.id === "krx")!;
  const env = childEnv(krx, { PATH: "/bin", KIS_APP_SECRET: "s", DART_API_KEY: "d", HTTPS_PROXY: "http://p", UV_INDEX_URL: "u" });
  assert.equal(env.KIS_APP_SECRET, undefined);
  assert.equal(env.DART_API_KEY, undefined);
  assert.equal(env.HTTPS_PROXY, "http://p");
  assert.equal(env.UV_INDEX_URL, "u");
  const dart = BUILTIN_UPSTREAMS.find((spec) => spec.id === "dart")!;
  assert.equal(childEnv(dart, { DART_API_KEY: "d" }).DART_API_KEY, "d");
});

test("upstreams without keys or listed in RFMCP_DISABLE stay off", () => {
  const server = new McpServer({ name: "t", version: "0" });
  const gateway = new Gateway(server, { RFMCP_DISABLE: "krx,hold" });
  const status = Object.fromEntries(gateway.status().upstreams.map((u) => [u.id, u]));
  for (const id of ["dart", "kis", "us", "krx", "hold"]) assert.equal(status[id].status, "disabled", id);
  assert.match(status.dart.keyHelp ?? "", /opendart/);
});

test("relays tools/list and tools/call through a real stdio upstream", async () => {
  const server = new McpServer({ name: "gw", version: "0" });
  const gateway = new Gateway(server, { ...process.env, ECHO_TOKEN: "abc", KIS_APP_SECRET: "leak?" }, [echoSpec]);
  await gateway.start(30_000);
  await gateway.settled();

  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: "t", version: "0" });
  await client.connect(clientSide);
  try {
    const { tools } = await client.listTools();
    const echo = tools.find((tool) => tool.name === "echo_echo");
    assert.ok(echo, "echo_echo is listed");
    assert.match(echo.description ?? "", /^\[Echo · 출처: test\]/);
    assert.deepEqual(echo.inputSchema.required, ["ticker"]);

    const result = await client.callTool({ name: "echo_echo", arguments: { ticker: "005930" } });
    const payload = JSON.parse((result.content as Array<{ text: string }>)[0].text);
    assert.deepEqual(payload.args, { ticker: "005930", days: 5 });
    assert.equal(payload.token, "abc");
    assert.equal(payload.kisSecret, null, "secrets of other upstreams are not passed down");

    const bad = await client.callTool({ name: "echo_echo", arguments: { days: 1 } });
    assert.equal(bad.isError, true, "missing required arg is rejected before the upstream");
  } finally {
    await client.close();
    await gateway.close();
  }
});
