#!/usr/bin/env node
/**
 * TivoKit MCP Server (Zero-Dependency Node.js 20+ Stdio JSON-RPC 2.0)
 * Tools:
 *   1. ats_jobs_search              — Greenhouse / Lever / Ashby public JSON job board scraper
 *   2. ai_readiness_audit           — robots.txt AI bots, /llms.txt, and .xml/.xml.gz sitemap auditor
 *   3. vendor_security_posture_scan — HSTS/CSP headers, RFC 9116 security.txt & trust center probe
 *
 * License: MIT (https://github.com/dev-tivokit/tivokit-mcp-server)
 */

import zlib from "node:zlib";

const SERVER_INFO = {
  name: "tivokit-mcp-server",
  version: "1.1.0",
};

const USER_AGENT = "TivoKit-MCP/1.1 (+https://github.com/dev-tivokit/tivokit-mcp-server)";
const AI_BOTS = ["GPTBot", "OAI-SearchBot", "ClaudeBot", "PerplexityBot", "Google-Extended"];

function validatePublicDomain(raw) {
  const cleaned = String(raw || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .split("/")[0]
    .split(":")[0]
    .toLowerCase();
  if (!cleaned || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(cleaned)) {
    throw new Error(`Invalid public domain: "${raw}"`);
  }
  const blocked = [
    "localhost",
    "127.0.0.1",
    "0.0.0.0",
    "internal",
    "local",
    "metadata.google.internal",
  ];
  if (
    blocked.includes(cleaned) ||
    cleaned.endsWith(".local") ||
    cleaned.endsWith(".internal") ||
    /^\d+\.\d+\.\d+\.\d+$/.test(cleaned)
  ) {
    throw new Error(`Private or non-public host refused: "${cleaned}"`);
  }
  return cleaned;
}

async function fetchWithTimeout(url, timeoutMs = 12000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      redirect: "follow",
      signal: ctrl.signal,
      headers: { "User-Agent": USER_AGENT },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function toolAtsJobsSearch(args) {
  const provider = String(args?.provider || "").trim().toLowerCase();
  const slug = String(args?.slug || "").trim().toLowerCase();
  const keyword = String(args?.keyword || "").trim().toLowerCase();
  const remoteOnly = Boolean(args?.remote_only);
  const limit = Math.min(Math.max(Number(args?.limit || 20), 1), 100);

  if (!["greenhouse", "lever", "ashby"].includes(provider)) {
    throw new Error('provider must be one of: "greenhouse", "lever", "ashby"');
  }
  if (!slug || !/^[a-z0-9_-]+$/i.test(slug)) {
    throw new Error(`Invalid ATS company slug: "${slug}"`);
  }

  let jobs = [];
  if (provider === "greenhouse") {
    const res = await fetchWithTimeout(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`);
    if (!res.ok) throw new Error(`Greenhouse board "${slug}" returned HTTP ${res.status}`);
    const data = await res.json();
    jobs = (data.jobs || []).map((j) => ({
      ats: "greenhouse",
      company: slug,
      id: String(j.id),
      title: j.title || "",
      department: j.departments?.[0]?.name || "General",
      location: j.location?.name || "",
      isRemote: /remote/i.test(j.location?.name || ""),
      url: j.absolute_url || "",
      postedAt: j.updated_at || null,
    }));
  } else if (provider === "lever") {
    const res = await fetchWithTimeout(`https://api.lever.co/v0/postings/${slug}?mode=json`);
    if (!res.ok) throw new Error(`Lever board "${slug}" returned HTTP ${res.status}`);
    const data = await res.json();
    jobs = (Array.isArray(data) ? data : []).map((j) => ({
      ats: "lever",
      company: slug,
      id: String(j.id),
      title: j.text || "",
      department: j.categories?.team || j.categories?.department || "General",
      location: j.categories?.location || "",
      isRemote: /remote/i.test(`${j.categories?.location || ""} ${j.workplaceType || ""}`),
      url: j.hostedUrl || "",
      postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : null,
    }));
  } else if (provider === "ashby") {
    const res = await fetchWithTimeout(`https://api.ashbyhq.com/posting-api/job-board/${slug}`);
    if (!res.ok) throw new Error(`Ashby board "${slug}" returned HTTP ${res.status}`);
    const data = await res.json();
    jobs = (data.jobs || []).map((j) => ({
      ats: "ashby",
      company: slug,
      id: String(j.id || j.jobUrl || ""),
      title: j.title || "",
      department: j.department || j.team || "General",
      location: j.location || "",
      isRemote: Boolean(j.isRemote) || /remote/i.test(j.location || ""),
      url: j.jobUrl || "",
      postedAt: j.publishedAt || null,
    }));
  }

  const totalBoardJobs = jobs.length;
  if (keyword) {
    jobs = jobs.filter((j) =>
      `${j.title} ${j.department} ${j.location}`.toLowerCase().includes(keyword)
    );
  }
  if (remoteOnly) {
    jobs = jobs.filter((j) => j.isRemote);
  }

  return {
    provider,
    slug,
    totalBoardJobs,
    matchedCount: jobs.length,
    returnedCount: Math.min(jobs.length, limit),
    jobs: jobs.slice(0, limit),
    scaleNote: "For scheduled multi-company monitoring with delta alerts, see https://apify.com/tivokit/ats-jobs-scraper",
  };
}

function parseRobotsAiPolicy(robotsText) {
  const lines = robotsText
    .split(/\r?\n/)
    .map((l) => l.split("#")[0].trim())
    .filter(Boolean);
  const blocks = {};
  let current = [];
  const sitemaps = [];

  for (const line of lines) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (key === "user-agent") {
      current = [val.toLowerCase()];
      blocks[val.toLowerCase()] ??= { allow: [], disallow: [] };
    } else if ((key === "allow" || key === "disallow") && current.length) {
      for (const a of current) blocks[a][key].push(val);
    } else if (key === "sitemap" && val.startsWith("http")) {
      sitemaps.push(val);
    }
  }

  const wildcard = blocks["*"] || { allow: [], disallow: [] };
  const policy = {};
  for (const bot of AI_BOTS) {
    const rule = blocks[bot.toLowerCase()] || wildcard;
    const blocked = rule.disallow.includes("/") && !rule.allow.includes("/");
    policy[bot] = blocked ? "BLOCKED" : "ALLOWED";
  }
  return { policy, sitemaps };
}

async function fetchXmlMaybeGzip(url) {
  try {
    const res = await fetchWithTimeout(url, 10000);
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const isGz = url.endsWith(".gz") || (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b);
    return (isGz ? zlib.gunzipSync(buf) : buf).toString("utf8");
  } catch {
    return null;
  }
}

async function toolAiReadinessAudit(args) {
  const domain = validatePublicDomain(args?.domain);
  const base = `https://${domain}`;

  const [robotsRes, llmsRes, llmsFullRes] = await Promise.all([
    fetchWithTimeout(`${base}/robots.txt`).catch(() => null),
    fetchWithTimeout(`${base}/llms.txt`).catch(() => null),
    fetchWithTimeout(`${base}/llms-full.txt`).catch(() => null),
  ]);

  const robotsFound = Boolean(robotsRes?.ok);
  const robotsText = robotsFound ? await robotsRes.text() : "";
  const { policy, sitemaps } = robotsFound
    ? parseRobotsAiPolicy(robotsText)
    : { policy: Object.fromEntries(AI_BOTS.map((b) => [b, "UNKNOWN"])), sitemaps: [] };

  const llmsText = llmsRes?.ok ? await llmsRes.text() : "";
  const llmsFound = Boolean(llmsRes?.ok && !/<!doctype html|<html/i.test(llmsText.slice(0, 300)));
  const llmsFullText = llmsFullRes?.ok ? await llmsFullRes.text() : "";
  const llmsFullFound = Boolean(
    llmsFullRes?.ok && !/<!doctype html|<html/i.test(llmsFullText.slice(0, 300))
  );

  const primarySitemap = sitemaps[0] || `${base}/sitemap.xml`;
  const xml = await fetchXmlMaybeGzip(primarySitemap);
  const locs = xml ? [...xml.matchAll(/<loc>(.*?)<\/loc>/gi)].map((m) => m[1].trim()) : [];
  const isSitemapIndex = Boolean(xml && /<sitemapindex/i.test(xml));

  let score = 0;
  if (robotsFound) score += 20;
  if (locs.length > 0) score += 25;
  if (llmsFound) score += 30;
  if (llmsFullFound) score += 10;
  const allowedBots = Object.values(policy).filter((v) => v === "ALLOWED").length;
  score += Math.round((allowedBots / AI_BOTS.length) * 15);

  return {
    domain,
    aiReadinessScore: score,
    robotsTxtFound: robotsFound,
    aiCrawlerPolicy: policy,
    llmsTxtFound: llmsFound,
    llmsTxtBytes: llmsFound ? Buffer.byteLength(llmsText, "utf8") : 0,
    llmsFullTxtFound: llmsFullFound,
    sitemapChecked: primarySitemap,
    sitemapIsIndex: isSitemapIndex,
    topLevelSitemapLocs: locs.length,
    sampleUrls: locs.slice(0, 10),
    scaleNote: "For recursive multi-shard .xml.gz extraction across domains, see https://apify.com/tivokit/sitemap-llms-txt-extractor",
  };
}

async function toolVendorSecurityPostureScan(args) {
  const domain = validatePublicDomain(args?.domain);
  const base = `https://${domain}`;

  const [rootRes, secTxtRes, trustSubRes, securityPathRes] = await Promise.all([
    fetchWithTimeout(base).catch(() => null),
    fetchWithTimeout(`${base}/.well-known/security.txt`).catch(() => null),
    fetchWithTimeout(`https://trust.${domain}`).catch(() => null),
    fetchWithTimeout(`${base}/security`).catch(() => null),
  ]);

  const h = rootRes ? Object.fromEntries(rootRes.headers.entries()) : {};
  const headers = {
    hsts: Boolean(h["strict-transport-security"]),
    csp: Boolean(h["content-security-policy"]),
    xFrameOptions: Boolean(h["x-frame-options"]),
    xContentTypeOptions: Boolean(h["x-content-type-options"]),
    referrerPolicy: Boolean(h["referrer-policy"]),
  };

  const secTxt = secTxtRes?.ok ? await secTxtRes.text() : "";
  const hasSecurityTxt = Boolean(secTxtRes?.ok && /contact:/i.test(secTxt));
  const trustSubOk = Boolean(trustSubRes && trustSubRes.status >= 200 && trustSubRes.status < 400);
  const securityPageOk = Boolean(
    securityPathRes && securityPathRes.status >= 200 && securityPathRes.status < 400
  );

  let score = 0;
  if (rootRes?.ok) score += 20;
  if (headers.hsts) score += 20;
  if (headers.csp) score += 15;
  if (headers.xFrameOptions) score += 10;
  if (headers.xContentTypeOptions) score += 10;
  if (headers.referrerPolicy) score += 5;
  if (hasSecurityTxt) score += 10;
  if (trustSubOk || securityPageOk) score += 10;

  return {
    domain,
    httpsStatus: rootRes?.status || 0,
    securityPostureScore: score,
    headers,
    securityTxtFound: hasSecurityTxt,
    trustCenterSubdomainDetected: trustSubOk ? `https://trust.${domain}` : null,
    securityPageDetected: securityPageOk ? `${base}/security` : null,
    scaleNote: "For full 12-question enterprise security questionnaire triage, see https://apify.com/tivokit/security-questionnaire-prep",
  };
}

const TOOLS = [
  {
    name: "ats_jobs_search",
    description:
      "Fetch live job postings from Greenhouse, Lever, or Ashby public ATS JSON boards without proxies or headless browsers. Great for B2B hiring-intent signals.",
    inputSchema: {
      type: "object",
      properties: {
        provider: {
          type: "string",
          enum: ["greenhouse", "lever", "ashby"],
          description: "ATS provider name",
        },
        slug: {
          type: "string",
          description: 'Company ATS board slug (e.g., "stripe", "linear", "anthropic")',
        },
        keyword: {
          type: "string",
          description: 'Optional case-insensitive filter on title/department/location (e.g., "security", "ai", "revops")',
        },
        remote_only: {
          type: "boolean",
          description: "If true, return only remote-eligible postings",
        },
        limit: {
          type: "integer",
          description: "Maximum jobs to return (1-100, default 20)",
        },
      },
      required: ["provider", "slug"],
    },
  },
  {
    name: "ai_readiness_audit",
    description:
      "Audit any public domain for AI crawler policies in robots.txt (GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, Google-Extended), verified /llms.txt presence, and XML/gzip sitemap coverage.",
    inputSchema: {
      type: "object",
      properties: {
        domain: {
          type: "string",
          description: 'Root domain to audit (e.g., "stripe.com", "tivokit.com")',
        },
      },
      required: ["domain"],
    },
  },
  {
    name: "vendor_security_posture_scan",
    description:
      "Scan a B2B SaaS domain for baseline HTTPS security headers (HSTS, CSP, X-Frame-Options, Referrer-Policy), RFC 9116 /.well-known/security.txt, and public Trust Center / security pages.",
    inputSchema: {
      type: "object",
      properties: {
        domain: {
          type: "string",
          description: 'Vendor domain to scan (e.g., "linear.app", "tivokit.com")',
        },
      },
      required: ["domain"],
    },
  },
];

async function handleRequest(msg) {
  const { id, method, params } = msg;
  if (method === "notifications/initialized" || id === undefined) {
    return null;
  }
  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: params?.protocolVersion || "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
      },
    };
  }
  if (method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }
  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  }
  if (method === "tools/call") {
    const toolName = params?.name;
    const args = params?.arguments || {};
    try {
      let result;
      if (toolName === "ats_jobs_search") {
        result = await toolAtsJobsSearch(args);
      } else if (toolName === "ai_readiness_audit") {
        result = await toolAiReadinessAudit(args);
      } else if (toolName === "vendor_security_posture_scan") {
        result = await toolVendorSecurityPostureScan(args);
      } else {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: `Unknown tool: ${toolName}` },
        };
      }
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        },
      };
    } catch (err) {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          isError: true,
          content: [{ type: "text", text: `Tool error: ${err?.message || String(err)}` }],
        },
      };
    }
  }
  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

// Stdio transport supporting both newline-delimited JSON-RPC and Content-Length framing
let buffer = Buffer.alloc(0);
let useContentLength = false;

function writeMessage(obj) {
  const payload = JSON.stringify(obj);
  if (useContentLength) {
    const bytes = Buffer.byteLength(payload, "utf8");
    process.stdout.write(`Content-Length: ${bytes}\r\n\r\n${payload}`);
  } else {
    process.stdout.write(`${payload}\n`);
  }
}

async function processBuffer() {
  while (true) {
    const str = buffer.toString("utf8");
    if (str.startsWith("Content-Length:")) {
      useContentLength = true;
      const headerEnd = buffer.indexOf("\r\n\r\n");
      if (headerEnd === -1) return;
      const header = buffer.slice(0, headerEnd).toString("utf8");
      const m = header.match(/Content-Length:\s*(\d+)/i);
      if (!m) {
        buffer = buffer.slice(headerEnd + 4);
        continue;
      }
      const len = Number(m[1]);
      if (buffer.length < headerEnd + 4 + len) return;
      const body = buffer.slice(headerEnd + 4, headerEnd + 4 + len).toString("utf8");
      buffer = buffer.slice(headerEnd + 4 + len);
      await dispatchRaw(body);
    } else {
      const nl = buffer.indexOf("\n");
      if (nl === -1) return;
      const line = buffer.slice(0, nl).toString("utf8").trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      await dispatchRaw(line);
    }
  }
}

async function dispatchRaw(raw) {
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    return;
  }
  const resp = await handleRequest(msg);
  if (resp) writeMessage(resp);
}

process.stdin.on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  processBuffer().catch((err) => {
    process.stderr.write(`[tivokit-mcp-server] fatal parse error: ${err}\n`);
  });
});
