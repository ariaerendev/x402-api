// Remote MCP server (Streamable HTTP, stateless) with x402-paid tools. Mounted at /mcp on every host, and /mcp/all on api.aigentra.xyz.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createPaymentWrapper } from "@x402/mcp";
import { z } from "zod";
import { getServer, PAY_TO, NETWORK } from "./common.js";

let ready;
async function readyServer() {
  const s = getServer();
  ready ||= s.initialize().then(() => s);
  return ready;
}

const toolName = (path) => path.replace(/^\/v1\//, "").replace(/\W+/g, "_");

async function buildServer(sites, env) {
  const rs = await readyServer();
  const server = new McpServer({ name: sites.length > 1 ? "aigentra-x402-all" : sites[0].site.title, version: "1.0.0" });
  for (const app of sites) {
    for (const e of app.site.endpoints) {
      const accepts = await rs.buildPaymentRequirements({ scheme: "exact", network: NETWORK, payTo: PAY_TO, price: e.price, maxTimeoutSeconds: 120 });
      const paid = createPaymentWrapper(rs, { accepts, resource: { url: `https://${app.site.host}/mcp/tool/${toolName(e.path)}`, description: e.description.slice(0, 480), mimeType: "application/json" } });
      const props = Object.entries(e.inputSchema?.properties || {});
      const req = e.inputSchema?.required || [];
      const shape = {};
      for (const [k, v] of props) { let z0 = z.string().describe(v.description || k); shape[k] = req.includes(k) ? z0 : z0.optional(); }
      const name = sites.length > 1 ? `${app.site.host.split(".")[1]}_${toolName(e.path)}` : toolName(e.path);
      server.registerTool(name, { description: `${e.description} Price ${e.price} USDC per call (x402, Base).`, inputSchema: shape, annotations: { readOnlyHint: true, openWorldHint: true } },
        paid(async (args) => {
          const r = await app.invoke(e.path, args, env);
          return { content: [{ type: "text", text: r.body }], isError: r.status >= 400 };
        }));
    }
  }
  return server;
}

export async function handleMcp(request, env, sites) {
  if (request.method === "GET") return new Response(JSON.stringify({ error: "Use POST (Streamable HTTP, stateless). See /llms.txt" }), { status: 405, headers: { "content-type": "application/json", allow: "POST" } });
  const server = await buildServer(sites, env);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(request);
}
