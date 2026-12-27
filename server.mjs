/**
 * Zero-dependency local Node.js development server mirroring Cloudflare Pages Functions.
 * Serves static assets from `public/` and persists sandbox orders to `.local-sandbox/orders.json`.
 */

import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleRequest } from "./src/router.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");
const SANDBOX_DIR = path.join(__dirname, ".local-sandbox");
const SANDBOX_FILE = path.join(SANDBOX_DIR, "orders.json");

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
};

async function loadSandboxOrders() {
  try {
    const raw = await fs.readFile(SANDBOX_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function saveSandboxOrder(order) {
  const orders = await loadSandboxOrders();
  orders.unshift(order);
  await fs.mkdir(SANDBOX_DIR, { recursive: true });
  await fs.writeFile(SANDBOX_FILE, JSON.stringify(orders.slice(0, 200), null, 2));
}

async function updateSandboxOrderStatus(orderCode, status) {
  const orders = await loadSandboxOrders();
  const target = orders.find((o) => o.order_code === orderCode);
  if (!target) return null;
  target.status = status;
  if (["Dibayar", "Diproses", "Selesai"].includes(status)) {
    target.payment_status = "paid";
  }
  await fs.mkdir(SANDBOX_DIR, { recursive: true });
  await fs.writeFile(SANDBOX_FILE, JSON.stringify(orders, null, 2));
  return target;
}

async function tryServeStatic(reqPath, res, headOnly = false) {
  const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, "");
  const fullPath = path.join(PUBLIC_DIR, safePath);
  if (!fullPath.startsWith(PUBLIC_DIR)) return false;

  try {
    const stat = await fs.stat(fullPath);
    if (!stat.isFile()) return false;
    const ext = path.extname(fullPath).toLowerCase();
    const content = await fs.readFile(fullPath);
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "Cache-Control": "public, max-age=60",
    });
    res.end(headOnly ? undefined : content);
    return true;
  } catch {
    return false;
  }
}

async function readRequestBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const PORT = Number.parseInt(process.env.PORT || "8788", 10);
const HOST = process.env.HOST || "127.0.0.1";

const server = http.createServer(async (req, res) => {
  try {
    const origin = `http://${req.headers.host || `${HOST}:${PORT}`}`;
    const url = new URL(req.url || "/", origin);

    const dynamicFilePaths = new Set([
      "/llms.txt",
      "/llms-full.txt",
      "/menu.json",
      "/openapi.json",
      "/robots.txt",
      "/sitemap.xml",
      "/.well-known/agent-card.json",
    ]);
    if (
      (req.method === "GET" || req.method === "HEAD") &&
      /\.[a-z0-9]+$/i.test(url.pathname) &&
      !dynamicFilePaths.has(url.pathname)
    ) {
      const served = await tryServeStatic(url.pathname, res, req.method === "HEAD");
      if (served) return;
    }

    const bodyBuffer =
      req.method === "GET" || req.method === "HEAD" ? undefined : await readRequestBody(req);

    const webRequest = new Request(url.toString(), {
      method: req.method,
      headers: req.headers,
      body: bodyBuffer && bodyBuffer.length > 0 ? bodyBuffer : undefined,
    });

    const webResponse = await handleRequest(webRequest, process.env, {
      loadSandboxOrders,
      saveSandboxOrder,
      updateSandboxOrderStatus,
    });

    const headers = {};
    webResponse.headers.forEach((value, key) => {
      headers[key] = value;
    });
    res.writeHead(webResponse.status, headers);
    const outBuffer = Buffer.from(await webResponse.arrayBuffer());
    res.end(outBuffer);
  } catch (err) {
    res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: false, error: err.message }));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Kinarasa PoC server listening at http://${HOST}:${PORT}`);
  console.log(`Storage mode: ${process.env.SHEETS_WEBHOOK_URL ? "google_sheets" : "sandbox (.local-sandbox/orders.json)"}`);
});
