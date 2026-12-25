# TivoKit MCP Server (`tivokit-mcp-server`)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-green.svg)](https://nodejs.org)
[![MCP](https://img.shields.io/badge/MCP-Stdio%20JSON--RPC-purple.svg)](https://modelcontextprotocol.io)

A **zero-dependency Model Context Protocol (MCP) server** giving Claude Desktop, Cursor, Windsurf, and AI coding agents real-time, zero-proxy access to three practical B2B engineering & GTM intelligence tools:

| Tool | What It Does | Proxy / API Key Needed? |
| --- | --- | --- |
| `ats_jobs_search` | Live job postings & hiring-intent signals from **Greenhouse, Lever & Ashby** public JSON boards | None |
| `ai_readiness_audit` | Audits `/robots.txt` AI crawler rules (`GPTBot`, `OAI-SearchBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`), `/llms.txt`, and XML / `.xml.gz` sitemaps | None |
| `vendor_security_posture_scan` | Inspects HTTPS security headers (`HSTS`, `CSP`, `X-Frame-Options`, `Referrer-Policy`), RFC 9116 `/.well-known/security.txt`, and public Trust Center paths | None |


> **Instant Web Audit & Companion Pro Toolkits (No Install Needed):**
> - **Free Remote Streamable-HTTP MCP Endpoint:** `https://www.tivokit.com/api/public/mcp`
> - **Free Shareable Domain Security & AI-Readiness Scorecard:** https://www.tivokit.com/audit
> - **80-Answer SOC 2 / SIG Lite / ISO 27001 CSV Pack (`$1` Early-Adopter Launch · reg. `$19`):** https://www.tivokit.com/packs/vendor-security-answer-library
> - **Scheduled Multi-Domain Cloud Actors (`$1 / 1,000 results` on Apify Store):** https://apify.com/tivokit

---

## Quick Start (Zero Install via `npx`)

### Claude Desktop / Cursor / Windsurf (`mcpServers`)

```json
{
  "mcpServers": {
    "tivokit": {
      "command": "npx",
      "args": ["-y", "github:dev-tivokit/tivokit-mcp-server"]
    }
  }
}
```

### Run via Docker

```bash
docker build -t tivokit-mcp-server .
docker run -i --rm tivokit-mcp-server
```

### Local Development & Live Smoke Test

```bash
git clone https://github.com/dev-tivokit/tivokit-mcp-server.git
cd tivokit-mcp-server
npm test
```

---

## Example Prompts Inside Claude / Cursor

- *"Use `ats_jobs_search` to check if `stripe` on Greenhouse is currently hiring for Security or AI roles."*
- *"Run `ai_readiness_audit` on `linear.app` and tell me if ClaudeBot or PerplexityBot is blocked."*
- *"Run `vendor_security_posture_scan` on `supabase.com` and summarize their HSTS/CSP/security.txt baseline."*

---

## Security & Privacy

- Runs 100% locally via stdio JSON-RPC; zero telemetry, zero third-party npm dependencies.
- Built-in SSRF guard refuses `localhost`, private IP ranges, and non-public hosts.

---

## Need Scheduled / High-Volume Runs?

For multi-company scheduled crawls, recursive multi-shard `.xml.gz` extraction, and automated enterprise security questionnaire prep:

- **ATS Jobs Scraper (Apify Actor):** https://apify.com/tivokit/ats-jobs-scraper
- **Sitemap, `llms.txt` & AI-Readiness Extractor (Apify Actor):** https://apify.com/tivokit/sitemap-llms-txt-extractor
- **Vendor Trust Center & Security Posture Scanner (Apify Actor):** https://apify.com/tivokit/security-questionnaire-prep
- **Open Live Benchmark Dataset (Hugging Face):** https://huggingface.co/datasets/dev-tivokit/b2b-ai-readiness-security-benchmark
- **Browser Tools & Engineering Guides:** https://www.tivokit.com
