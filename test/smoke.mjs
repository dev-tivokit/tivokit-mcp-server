import { spawn } from "node:child_process";
import assert from "node:assert/strict";

const child = spawn(process.execPath, ["src/index.js"], { stdio: ["pipe", "pipe", "pipe"] });
let buf = "";
const pending = new Map();

child.stdout.on("data", (chunk) => {
  buf += chunk.toString("utf8");
  let idx;
  while ((idx = buf.indexOf("\n")) !== -1) {
    const line = buf.slice(0, idx).trim();
    buf = buf.slice(idx + 1);
    if (!line) continue;
    const msg = JSON.parse(line);
    const resolve = pending.get(msg.id);
    if (resolve) {
      pending.delete(msg.id);
      resolve(msg);
    }
  }
});

let seq = 1;
function rpc(method, params = {}) {
  const id = seq++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout on ${method}`)), 25000);
    pending.set(id, (msg) => {
      clearTimeout(timer);
      resolve(msg);
    });
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });
}

try {
  const init = await rpc("initialize", { protocolVersion: "2024-11-05", clientInfo: { name: "smoke", version: "1.0" } });
  assert.equal(init.result.serverInfo.name, "tivokit-mcp-server");

  const list = await rpc("tools/list");
  assert.equal(list.result.tools.length, 3);
  console.log("PASS tools/list:", list.result.tools.map((t) => t.name).join(", "));

  const ats = await rpc("tools/call", {
    name: "ats_jobs_search",
    arguments: { provider: "greenhouse", slug: "stripe", limit: 3 },
  });
  const atsData = JSON.parse(ats.result.content[0].text);
  assert.ok(atsData.totalBoardJobs > 0, "Expected live Stripe Greenhouse jobs");
  console.log("PASS ats_jobs_search: stripe totalBoardJobs =", atsData.totalBoardJobs);

  const ai = await rpc("tools/call", {
    name: "ai_readiness_audit",
    arguments: { domain: "tivokit.com" },
  });
  const aiData = JSON.parse(ai.result.content[0].text);
  assert.equal(aiData.llmsTxtFound, true);
  assert.ok(aiData.aiReadinessScore >= 70);
  console.log("PASS ai_readiness_audit: tivokit.com score =", aiData.aiReadinessScore);

  const sec = await rpc("tools/call", {
    name: "vendor_security_posture_scan",
    arguments: { domain: "tivokit.com" },
  });
  const secData = JSON.parse(sec.result.content[0].text);
  assert.equal(secData.httpsStatus, 200);
  console.log("PASS vendor_security_posture_scan: tivokit.com score =", secData.securityPostureScore);

  console.log("ALL MCP SMOKE TESTS PASSED!");
} finally {
  child.kill();
}
