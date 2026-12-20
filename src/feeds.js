// News / feed endpoints (added 2026-12-20): RSS/Atom/JSON Feed -> JSON, developer news, crypto news, arXiv latest, tech news.
import { getJson, UA } from "./common.js";

const FEED_ACCEPT = "application/rss+xml, application/atom+xml, application/feed+json, application/json;q=0.9, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.5";
const MAX_BYTES = 3_000_000;

export function decodeEntities(t) {
  return (t || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ""; } })
    .replace(/&#(\d+);/g, (_, d) => { try { return String.fromCodePoint(parseInt(d, 10)); } catch { return ""; } })
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}
const clean = (t, max = 600) => {
  let s = decodeEntities(t || "");
  s = decodeEntities(s).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s;
};
const iso = (t) => { if (!t) return null; const d = new Date(decodeEntities(t).trim()); return isNaN(d) ? decodeEntities(t).trim() : d.toISOString(); };
const tagText = (xml, name) => { const m = xml.match(new RegExp("<" + name + "(?:\\s[^>]*)?(?:/>|>([\\s\\S]*?)</" + name + ">)", "i")); return m ? (m[1] ?? "") : null; };
const attr = (tag, name) => { const m = tag.match(new RegExp("\\s" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')", "i")); return m ? decodeEntities(m[1] ?? m[2]) : null; };

/** Parse RSS 2.0 / RSS 1.0 (RDF) / Atom / JSON Feed into { title, link, feedType, items:[{title,url,published,author,summary}] }. */
export function parseFeed(text, baseUrl) {
  const abs = (u) => { if (!u) return null; try { return new URL(decodeEntities(u).trim(), baseUrl).toString(); } catch { return decodeEntities(u).trim(); } };
  const t = text.replace(/^\uFEFF/, "").trim();
  if (t.startsWith("{")) {
    let j; try { j = JSON.parse(t); } catch { return null; }
    if (!j || !Array.isArray(j.items)) return null;
    return { title: j.title || null, link: abs(j.home_page_url || j.feed_url), feedType: "jsonfeed", items: j.items.map((it) => ({
      title: clean(it.title || "", 300) || null, url: abs(it.url || it.external_url), published: iso(it.date_published || it.date_modified),
      author: it.authors?.[0]?.name || it.author?.name || null, summary: clean(it.summary || it.content_text || it.content_html || "") || null })) };
  }
  if (/<feed[\s>]/i.test(t) && /<entry[\s>]/i.test(t) || (/<feed[\s>]/i.test(t) && /xmlns\s*=\s*["']http:\/\/www\.w3\.org\/2005\/Atom/i.test(t))) {
    const head = t.split(/<entry[\s>]/i)[0];
    const links = [...head.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);
    const alt = links.find((l) => (attr(l, "rel") || "alternate") === "alternate") || links[0];
    const entries = [...t.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi)].map((m) => m[1]);
    return { title: clean(tagText(head, "title") || "", 300) || null, link: alt ? abs(attr(alt, "href")) : null, feedType: "atom", items: entries.map((e) => {
      const ls = [...e.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);
      const l = ls.find((x) => (attr(x, "rel") || "alternate") === "alternate") || ls[0];
      const author = tagText(e, "name") ?? tagText(e, "dc:creator");
      return { title: clean(tagText(e, "title") || "", 300) || null, url: l ? abs(attr(l, "href")) : null, published: iso(tagText(e, "published") || tagText(e, "updated")),
        author: author ? clean(author, 120) : null, summary: clean(tagText(e, "summary") || tagText(e, "content") || "") || null };
    }) };
  }
  if (/<(rss|rdf:RDF|channel)[\s>]/i.test(t)) {
    const head = t.split(/<item[\s>]/i)[0];
    const items = [...t.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)].map((m) => m[1]);
    return { title: clean(tagText(head, "title") || "", 300) || null, link: abs(tagText(head, "link")), feedType: /<rdf:RDF/i.test(t) ? "rss1" : "rss", items: items.map((it) => {
      let link = tagText(it, "link");
      if (!link || !link.trim()) { const g = it.match(/<guid[^>]*isPermaLink\s*=\s*["']true["'][^>]*>([\s\S]*?)<\/guid>/i); link = g ? g[1] : null; }
      const author = tagText(it, "dc:creator") ?? tagText(it, "author");
      return { title: clean(tagText(it, "title") || "", 300) || null, url: abs(link), published: iso(tagText(it, "pubDate") || tagText(it, "dc:date")),
        author: author ? clean(author, 120).replace(/^.*\((.*)\)$/, "$1") : null, summary: clean(tagText(it, "description") || tagText(it, "content:encoded") || "") || null };
    }) };
  }
  return null;
}

// ---- SSRF protection ----
function ipv4Private(ip) {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !(n >= 0 && n <= 255))) return true;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0 && p[2] === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}
function ipPrivate(ip) {
  ip = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return ipv4Private(ip);
  if (ip.includes(":")) {
    if (ip === "::" || ip === "::1") return true;
    const m = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/); if (m) return ipv4Private(m[1]);
    const m2 = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/); if (m2) { const hi = parseInt(m2[1], 16), lo = parseInt(m2[2], 16); return ipv4Private([hi >> 8, hi & 255, lo >> 8, lo & 255].join(".")); }
    return /^(fc|fd)/.test(ip) || /^fe[89ab]/.test(ip) || /^ff/.test(ip) || /^64:ff9b:/.test(ip) || /^2001:db8/.test(ip);
  }
  return false;
}
const isIpLiteral = (h) => /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.startsWith("[") || (/^[0-9.]+$/.test(h)) || /^0x[0-9a-f]+$/i.test(h);
async function doh(name, type) {
  try { const d = await getJson(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, { ttl: 60, ms: 3000, retries: 0, init: { headers: { accept: "application/dns-json" } } }); return (d.Answer || []).filter((a) => a.type === 1 || a.type === 28).map((a) => a.data); }
  catch { return null; }
}
/** Returns an error string if the URL is not a safe public http(s) URL, else null. */
export async function unsafeUrl(u) {
  if (u.protocol !== "http:" && u.protocol !== "https:") return "only http(s) feed urls are allowed";
  if (u.username || u.password) return "urls with credentials are not allowed";
  if (u.port && !["80", "443", "8080", "8443"].includes(u.port)) return "only standard web ports are allowed";
  const h = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!h || h === "localhost" || !h.includes(".") && !h.startsWith("[") || /\.(local|internal|localhost|lan|home|corp|intranet)$/.test(h) || h === "metadata.google.internal") return "private or internal hosts are not allowed";
  if (isIpLiteral(h)) { if (!/^\d+\.\d+\.\d+\.\d+$/.test(h) && !h.startsWith("[")) return "non-standard IP notation is not allowed"; if (ipPrivate(h)) return "private or internal hosts are not allowed"; return null; }
  const [a, aaaa] = await Promise.all([doh(h, "A"), doh(h, "AAAA")]);
  for (const ip of [...(a || []), ...(aaaa || [])]) if (ipPrivate(ip)) return "host resolves to a private or internal address";
  return null;
}

async function readCapped(r, max) {
  const reader = r.body?.getReader(); if (!reader) return "";
  const chunks = []; let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.byteLength; if (n > max) { try { await reader.cancel(); } catch {} const e = new Error("feed larger than " + Math.round(max / 1e6) + " MB"); e.status = 400; throw e; } chunks.push(value); }
  const buf = new Uint8Array(n); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.byteLength; }
  let cs = ((r.headers.get("content-type") || "").match(/charset\s*=\s*"?([\w-]+)/i) || [])[1];
  if (!cs) { const head = new TextDecoder("latin1").decode(buf.slice(0, 200)); cs = (head.match(/encoding\s*=\s*["']([\w-]+)/i) || [])[1]; }
  try { return new TextDecoder(cs || "utf-8").decode(buf); } catch { return new TextDecoder("utf-8").decode(buf); }
}

/** Fetch a public feed with manual redirect following; every hop is SSRF-checked. Throws errors with status 400 (bad/blocked url) or 503 (upstream failure). */
export async function fetchFeed(rawUrl, { ms = 9000, ttl = 180 } = {}) {
  let cur; try { cur = new URL(rawUrl); } catch { const e = new Error("valid url is required"); e.status = 400; throw e; }
  for (let hop = 0; hop <= 4; hop++) {
    const bad = await unsafeUrl(cur); if (bad) { const e = new Error(bad); e.status = 400; throw e; }
    let r;
    try { r = await fetch(cur.toString(), { headers: { "user-agent": UA, accept: FEED_ACCEPT }, redirect: "manual", signal: AbortSignal.timeout(ms), cf: { cacheTtl: ttl, cacheEverything: true } }); }
    catch (err) { const e = new Error("feed fetch failed: " + String(err?.name === "TimeoutError" ? "timeout" : err?.message || err).slice(0, 80)); e.status = 503; throw e; }
    const loc = r.headers.get("location");
    if (r.status >= 300 && r.status < 400 && loc) { try { await r.body?.cancel(); } catch {} try { cur = new URL(loc, cur); } catch { const e = new Error("bad redirect"); e.status = 503; throw e; } continue; }
    if (!r.ok) { try { await r.body?.cancel(); } catch {} const e = new Error(`feed upstream ${r.status}`); e.status = r.status === 404 ? 404 : 503; throw e; }
    return { text: await readCapped(r, MAX_BYTES), finalUrl: cur.toString() };
  }
  const e = new Error("too many redirects"); e.status = 503; throw e;
}

const upstreamFail = (msg) => { const e = new Error(msg); e.status = 503; return e; };
const lim = (v, def, max) => Math.min(Math.max(parseInt(v || String(def), 10) || def, 1), max);
const byDateDesc = (a, b) => (Date.parse(b.published || "") || 0) - (Date.parse(a.published || "") || 0);

async function parsedFeed(url, opts) {
  const { text, finalUrl } = await fetchFeed(url, opts);
  const f = parseFeed(text, finalUrl);
  if (!f) { const e = new Error("url did not return a recognizable RSS, Atom or JSON feed"); e.status = 400; throw e; }
  return { ...f, finalUrl };
}

const DEFAULT_FEED = "https://hnrss.org/frontpage";

export const webFeeds = {
  path: "/v1/web/feeds", price: "$0.002",
  description: "Convert any public RSS 2 0, Atom or JSON Feed URL into clean structured JSON with feed title, link, feed type and items (title, url, published, author, summary). Default feed if url is omitted: Hacker News front page (hnrss org). Only public http(s) URLs; private, loopback and metadata addresses are blocked. Price $0.002 per call.",
  input: { url: DEFAULT_FEED, limit: "10" },
  inputSchema: { properties: { url: { type: "string", format: "uri", description: "Public http(s) URL of an RSS, Atom or JSON feed (default: https://hnrss.org/frontpage)" }, limit: { type: "string", description: "Max items to return, 1-50 (default 10)" } } },
  output: { url: DEFAULT_FEED, title: "Hacker News: Front Page", link: "https://news.ycombinator.com/", feedType: "rss", count: 1, items: [{ title: "Example story", url: "https://example.com/story", published: "2026-12-20T01:00:00.000Z", author: "user", summary: "Short summary of the item" }] },
  handler: async (c) => {
    const raw = (c.req.query("url") || "").trim() || DEFAULT_FEED;
    const limit = lim(c.req.query("limit"), 10, 50);
    let f;
    try { f = await parsedFeed(raw); }
    catch (e) { if (e.status === 400 || e.status === 404) return c.json({ error: e.message }, e.status); throw e; }
    const items = f.items.slice(0, limit);
    return c.json({ url: raw, finalUrl: f.finalUrl, title: f.title, link: f.link, feedType: f.feedType, count: items.length, totalItems: f.items.length, items });
  },
};

export const newsDev = {
  path: "/v1/news/dev", price: "$0.002",
  description: "Latest developer and tech news from Lobsters and DEV Community with title, url, score, comments, tags, author and publish time, merged newest or hottest first. Optional source (all, lobsters, devto), tag (DEV Community tag such as javascript) and limit. Price $0.002 per call.",
  input: { source: "all", limit: "15" },
  inputSchema: { properties: { source: { type: "string", enum: ["all", "lobsters", "devto"], description: "Default all (both sources merged)" }, tag: { type: "string", description: "Optional DEV Community tag filter, e.g. javascript, ai, webdev" }, sort: { type: "string", enum: ["hot", "new"], description: "hot (default) keeps source ranking; new sorts by publish time" }, limit: { type: "string", description: "1-30, default 15" } } },
  output: { source: "all", count: 1, items: [{ source: "lobsters", title: "Example dev story", url: "https://example.com", discussionUrl: "https://lobste.rs/s/abc", score: 120, comments: 30, tags: ["rust"], author: "user", published: "2026-12-20T01:00:00.000Z" }] },
  handler: async (c) => {
    const source = (c.req.query("source") || "all").toLowerCase();
    if (!["all", "lobsters", "devto"].includes(source)) return c.json({ error: "source must be all, lobsters or devto" }, 400);
    const tag = (c.req.query("tag") || "").trim().toLowerCase();
    if (tag && !/^[a-z0-9-]{1,40}$/.test(tag)) return c.json({ error: "invalid tag" }, 400);
    const limit = lim(c.req.query("limit"), 15, 30);
    const jobs = [];
    if (source !== "devto" && !tag) jobs.push(getJson("https://lobste.rs/hottest.json", { ttl: 180, ms: 7000 }).then((d) => (Array.isArray(d) ? d : []).map((s) => ({ source: "lobsters", title: s.title, url: s.url || s.comments_url, discussionUrl: s.comments_url, score: s.score, comments: s.comment_count, tags: s.tags || [], author: s.submitter_user, published: iso(s.created_at) }))));
    if (source !== "lobsters") jobs.push(getJson(`https://dev.to/api/articles?per_page=30${tag ? `&tag=${encodeURIComponent(tag)}` : ""}`, { ttl: 180, ms: 7000 }).then((d) => (Array.isArray(d) ? d : []).map((a) => ({ source: "devto", title: a.title, url: a.url, discussionUrl: a.url, score: a.positive_reactions_count ?? a.public_reactions_count ?? null, comments: a.comments_count ?? null, tags: a.tag_list || [], author: a.user?.username || null, published: iso(a.published_timestamp || a.published_at) }))));
    const res = await Promise.allSettled(jobs);
    let items = res.filter((r) => r.status === "fulfilled").flatMap((r) => r.value);
    const failed = res.filter((r) => r.status === "rejected").length;
    if (!items.length) throw upstreamFail("developer news sources unavailable");
    if (c.req.query("sort") === "new") items.sort(byDateDesc);
    else if (res.length === 2) { // interleave both sources so neither dominates
      const [a, b] = res.map((r) => (r.status === "fulfilled" ? r.value : [])); items = []; for (let i = 0; i < Math.max(a.length, b.length); i++) { if (a[i]) items.push(a[i]); if (b[i]) items.push(b[i]); }
    }
    items = items.slice(0, limit);
    return c.json({ source: tag && source !== "lobsters" ? "devto" : source, ...(tag ? { tag } : {}), count: items.length, items, sourcesOk: res.length - failed, sourcesFailed: failed });
  },
};

const CRYPTO_FEEDS = [
  ["coindesk", "https://www.coindesk.com/arc/outboundfeeds/rss/"],
  ["cointelegraph", "https://cointelegraph.com/rss"],
  ["decrypt", "https://decrypt.co/feed"],
  ["bitcoinmagazine", "https://bitcoinmagazine.com/.rss/full/"],
  ["news.bitcoin.com", "https://news.bitcoin.com/feed/"],
  ["blockworks", "https://blockworks.co/feed"],
];
export const newsCrypto = {
  path: "/v1/news/crypto", price: "$0.002",
  description: "Latest crypto and Web3 news headlines merged from CoinDesk, Cointelegraph, Decrypt, Bitcoin Magazine and other public feeds, newest first, with title, url, source, published time and summary. Falls back across sources if one feed is down. Optional source and limit. Informational only, not financial advice. Price $0.002 per call.",
  input: { limit: "15" },
  inputSchema: { properties: { source: { type: "string", enum: ["all", ...CRYPTO_FEEDS.map((f) => f[0])], description: "Default all (merged)" }, limit: { type: "string", description: "1-40, default 15" } } },
  output: { count: 1, sources: ["coindesk", "decrypt"], items: [{ source: "coindesk", title: "Example crypto headline", url: "https://www.coindesk.com/example", published: "2026-12-20T01:00:00.000Z", author: null, summary: "Short summary" }] },
  handler: async (c) => {
    const source = (c.req.query("source") || "all").toLowerCase();
    const chosen = source === "all" ? CRYPTO_FEEDS : CRYPTO_FEEDS.filter((f) => f[0] === source);
    if (!chosen.length) return c.json({ error: "source must be all or one of " + CRYPTO_FEEDS.map((f) => f[0]).join(", ") }, 400);
    const limit = lim(c.req.query("limit"), 15, 40);
    const res = await Promise.allSettled(chosen.map(async ([name, url]) => (await parsedFeed(url, { ttl: 180, ms: 8000 })).items.map((it) => ({ source: name, ...it }))));
    const ok = res.map((r, i) => (r.status === "fulfilled" && r.value.length ? chosen[i][0] : null)).filter(Boolean);
    let items = res.filter((r) => r.status === "fulfilled").flatMap((r) => r.value);
    if (!items.length) throw upstreamFail("all crypto news feeds unavailable");
    const seen = new Set();
    items = items.filter((it) => { const k = (it.url || it.title || "").toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).sort(byDateDesc).slice(0, limit);
    return c.json({ count: items.length, sources: ok, sourcesFailed: chosen.map((f) => f[0]).filter((n) => !ok.includes(n)), items, note: "Informational only, not financial advice." });
  },
};

const ARXIV_CATS = ["cs.AI", "cs.LG", "cs.CL", "cs.CV", "cs.CR", "cs.SE", "cs.DC", "cs.RO", "cs.NE", "cs.IR", "cs.HC", "cs.MA", "stat.ML", "cs.NI", "cs.PL", "cs.AR", "cs.DB", "cs.GT", "cs.CY", "cs.SI", "eess.SP", "quant-ph", "econ.GN", "q-bio.NC", "math.OC", "physics.soc-ph"];
export const newsArxiv = {
  path: "/v1/news/arxiv", price: "$0.002",
  description: "Latest arXiv papers in an AI or computer science category such as cs AI, cs LG or cs CL, newest first, with title, authors, abstract, published date, categories, PDF link and arXiv id. Optional keyword filter and limit. Price $0.002 per call.",
  input: { category: "cs.AI", limit: "10" },
  inputSchema: { properties: { category: { type: "string", description: "arXiv category, default cs.AI (cs.LG, cs.CL, cs.CV, cs.CR, cs.SE, stat.ML, ...)" }, q: { type: "string", description: "Optional keyword filter within the category" }, limit: { type: "string", description: "1-50, default 10" } } },
  output: { category: "cs.AI", count: 1, papers: [{ arxivId: "2612.00001", title: "Example paper", authors: ["A. Author"], summary: "Abstract...", published: "2026-12-19T18:00:00Z", updated: "2026-12-19T18:00:00Z", categories: ["cs.AI"], primaryCategory: "cs.AI", absUrl: "https://arxiv.org/abs/2612.00001", pdfUrl: "https://arxiv.org/pdf/2612.00001" }] },
  handler: async (c) => {
    const category = (c.req.query("category") || c.req.query("cat") || "cs.AI").trim();
    if (!/^[a-z-]+(\.[A-Za-z-]{2,})?$/i.test(category) || category.length > 20) return c.json({ error: "invalid category, e.g. cs.AI" }, 400);
    const q = (c.req.query("q") || "").trim().slice(0, 100).replace(/["\\]/g, "");
    const limit = lim(c.req.query("limit"), 10, 50);
    const sq = `cat:${encodeURIComponent(category)}${q ? `+AND+all:%22${encodeURIComponent(q)}%22` : ""}`;
    let xml;
    try {
      const r = await fetch(`https://export.arxiv.org/api/query?search_query=${sq}&sortBy=submittedDate&sortOrder=descending&max_results=${limit}`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(12000), cf: { cacheTtl: 600, cacheEverything: true } });
      if (!r.ok) throw new Error("arxiv " + r.status);
      xml = await r.text();
    } catch (e) { throw upstreamFail("arXiv API unavailable: " + String(e.message || e).slice(0, 60)); }
    const papers = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => {
      const id = decodeEntities(tagText(e, "id") || "").trim(); const arxivId = id.replace(/^https?:\/\/arxiv\.org\/abs\//, "").replace(/v\d+$/, "");
      return { arxivId, title: clean(tagText(e, "title") || "", 400), authors: [...e.matchAll(/<author>\s*<name>([^<]+)<\/name>/g)].map((m) => decodeEntities(m[1]).trim()), summary: clean(tagText(e, "summary") || "", 2500),
        published: iso(tagText(e, "published")), updated: iso(tagText(e, "updated")), categories: [...e.matchAll(/<category\s+term="([^"]+)"/g)].map((m) => m[1]), primaryCategory: (e.match(/<arxiv:primary_category\s+term="([^"]+)"/) || [])[1] || null,
        comment: tagText(e, "arxiv:comment") ? clean(tagText(e, "arxiv:comment"), 300) : null, absUrl: `https://arxiv.org/abs/${arxivId}`, pdfUrl: `https://arxiv.org/pdf/${arxivId}` };
    }).filter((p) => p.arxivId && !/^https?:/.test(p.arxivId));
    if (!papers.length && !q) throw upstreamFail("arXiv returned no papers for " + category);
    return c.json({ category, ...(q ? { query: q } : {}), count: papers.length, papers, source: "arXiv API (export.arxiv.org)", knownCategories: ARXIV_CATS });
  },
};

const TECH_FEEDS = [
  ["techcrunch", "https://techcrunch.com/feed/"],
  ["theverge", "https://www.theverge.com/rss/index.xml"],
  ["arstechnica", "https://feeds.arstechnica.com/arstechnica/index"],
  ["hackernews", "https://hnrss.org/frontpage"],
];
export const newsTech = {
  path: "/v1/news/tech", price: "$0.002",
  description: "Latest technology news headlines merged from TechCrunch, The Verge, Ars Technica and the Hacker News front page, newest first, with title, url, source, published time, author and summary. Falls back across sources if one feed is down. Optional source and limit. Price $0.002 per call.",
  input: { limit: "15" },
  inputSchema: { properties: { source: { type: "string", enum: ["all", ...TECH_FEEDS.map((f) => f[0])], description: "Default all (merged)" }, limit: { type: "string", description: "1-40, default 15" } } },
  output: { count: 1, sources: ["techcrunch", "theverge"], items: [{ source: "techcrunch", title: "Example tech headline", url: "https://techcrunch.com/example", published: "2026-12-20T01:00:00.000Z", author: "Reporter", summary: "Short summary" }] },
  handler: async (c) => {
    const source = (c.req.query("source") || "all").toLowerCase();
    const chosen = source === "all" ? TECH_FEEDS : TECH_FEEDS.filter((f) => f[0] === source);
    if (!chosen.length) return c.json({ error: "source must be all or one of " + TECH_FEEDS.map((f) => f[0]).join(", ") }, 400);
    const limit = lim(c.req.query("limit"), 15, 40);
    const res = await Promise.allSettled(chosen.map(async ([name, url]) => (await parsedFeed(url, { ttl: 180, ms: 8000 })).items.map((it) => ({ source: name, ...it }))));
    const ok = res.map((r, i) => (r.status === "fulfilled" && r.value.length ? chosen[i][0] : null)).filter(Boolean);
    let items = res.filter((r) => r.status === "fulfilled").flatMap((r) => r.value);
    if (!items.length) throw upstreamFail("all tech news feeds unavailable");
    const seen = new Set();
    items = items.filter((it) => { const k = (it.url || it.title || "").toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).sort(byDateDesc).slice(0, limit);
    return c.json({ count: items.length, sources: ok, sourcesFailed: chosen.map((f) => f[0]).filter((n) => !ok.includes(n)), items });
  },
};

export const feedEndpoints = [webFeeds, newsDev, newsCrypto, newsArxiv, newsTech];
