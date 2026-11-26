// Calls an MCP endpoint (default: live) with initialize, tools/list and an unpaid tools/call.
const url = process.argv[2] || "https://api.aigentra.xyz/mcp";
const call = async (body) => { const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify(body) }); const t = await r.text(); return { status: r.status, json: (() => { try { return JSON.parse(t); } catch { return t.slice(0, 300); } })() }; };
const init = await call({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1" } } });
console.log("initialize", init.status, JSON.stringify(init.json).slice(0, 200));
const list = await call({ jsonrpc: "2.0", id: 2, method: "tools/list" });
console.log("tools/list", list.status, (list.json.result?.tools || []).map((t) => t.name).join(","));
const first = list.json.result?.tools?.[0];
const args = {}; for (const k of first?.inputSchema?.required || []) args[k] = "bitcoin";
const tc = await call({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: first.name, arguments: args } });
const r = tc.json.result || {};
console.log("tools/call unpaid", tc.status, "isError=" + r.isError, "accepts=", JSON.stringify(r.structuredContent?.accepts?.[0]));
