import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({ name: "echo", version: "1" });
server.registerTool(
  "echo",
  { description: "Echo back", inputSchema: { ticker: z.string(), days: z.number().int().default(5) } },
  async (args) => ({
    content: [
      {
        type: "text",
        text: JSON.stringify({ args, token: process.env.ECHO_TOKEN ?? null, kisSecret: process.env.KIS_APP_SECRET ?? null }),
      },
    ],
  }),
);
await server.connect(new StdioServerTransport());
