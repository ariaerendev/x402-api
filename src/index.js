// One Cloudflare Worker, several x402-paid hosts (routed by Host header). See README.md.
import { makeSite } from "./common.js";
import aigentra from "./sites/aigentra.js";
import ariaeren from "./sites/ariaeren.js";
import yukiyaki from "./sites/yukiyaki.js";
import zenzen from "./sites/zenzen.js";
import rektlabs from "./sites/rektlabs.js";
import { handleMcp } from "./mcp.js";
import { track, classify, uaClass, statsResponse } from "./stats.js";

export const defs = [aigentra, ariaeren, yukiyaki, zenzen, rektlabs];
for (const d of defs) d.siblings = defs.map((x) => x.host).filter((h) => h !== d.host);
const apps = {};
const get = (host) => (apps[host] ||= makeSite(defs.find((d) => d.host === host)));

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const host = url.hostname;
    const def = defs.find((d) => d.host === host) || aigentra; // workers.dev and others fall back to the aigentra API
    const path = url.pathname;
    if (path === "/stats") return statsResponse(env, request);

    if (path === "/mcp" || path === "/mcp/" || (path === "/mcp/all" && def.host === aigentra.host)) {
      const sites = path === "/mcp/all" ? defs.map((d) => get(d.host)) : [get(def.host)];
      const body = request.method === "POST" ? await request.clone().text() : "";
      const res = await handleMcp(request, env, sites);
      if (request.method === "POST" && body.includes('"tools/call"')) ctx.waitUntil((async () => {
        try {
          const rq = JSON.parse(body); const out = await res.clone().json();
          const tool = rq.params?.name || "?"; const r = out.result || {};
          const kind = r._meta?.["x402/payment-response"]?.success ? "paid" : (r.isError && r.structuredContent?.accepts) ? "challenge" : r.isError ? "error" : "ok_unpaid";
          const ep = def.endpoints.find((e) => path === "/mcp/all" ? tool.endsWith(e.path.replace(/^\/v1\//, "").replace(/\W+/g, "_")) : e.path.replace(/^\/v1\//, "").replace(/\W+/g, "_") === tool);
          const fake = { headers: new Headers(kind === "paid" ? { "payment-response": btoa(JSON.stringify(r._meta["x402/payment-response"])) } : {}) };
          await track(env, { host: def.host, path: `/mcp/${tool}`, kind, ua: "mcp-client", price: ep?.price, res: fake, channel: "mcp" });
        } catch {}
      })());
      return res;
    }

    const res = await get(def.host).fetch(request, env, ctx);
    if (path.startsWith("/v1/")) {
      const kind = classify(request, res);
      const ep = def.endpoints.find((e) => e.path === path);
      ctx.waitUntil(track(env, { host: def.host, path, kind, ua: uaClass(request), price: ep?.price, res, req: request }));
    }
    return res;
  },
};
