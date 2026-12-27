/**
 * Unified Web-Standard request router shared by Cloudflare Pages Functions and local Node server.
 */

import { getStoreConfig } from "./config/store.js";
import { getStoreOpenStatus } from "./core/menu.js";
import { quoteOrder } from "./core/pricing.js";
import { prefersMachineReadableText, preferredMachineReadableType } from "./core/accept.js";
import { buildCheckoutUrl } from "./core/checkout-url.js";
import { createStoreOrder, sanitizeOrderStatus } from "./core/orders.js";
import { createStorageAdapter } from "./adapters/storage.js";
import { createPaymentAdapter } from "./adapters/payment.js";
import { renderHomePage } from "./render/home.js";
import { renderCheckoutPage } from "./render/checkout.js";
import { renderLlmsTxt, renderLlmsFullTxt } from "./render/llms.js";
import { renderSandboxOrdersPage } from "./render/sandbox.js";
import { buildAgentCard, buildRobotsTxt, buildSitemapXml } from "./render/discovery.js";
import { handleMcpRequest } from "./mcp/server.js";

const VALID_SANDBOX_STATUSES = [
  "Menunggu bayar",
  "Dibayar",
  "Diproses",
  "Selesai",
  "Dibatalkan",
];

const CORS_ALLOW_METHODS = "GET, HEAD, POST, PATCH, OPTIONS";
const CORS_ALLOW_HEADERS =
  "Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id, Mcp-Method, Mcp-Name, Last-Event-ID";

function jsonResponse(data, { status = 200, cacheControl = "no-store", cors = true } = {}) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": cacheControl,
  };
  if (cors) {
    headers["Access-Control-Allow-Origin"] = "*";
    headers["Access-Control-Allow-Methods"] = CORS_ALLOW_METHODS;
    headers["Access-Control-Allow-Headers"] = CORS_ALLOW_HEADERS;
  }
  return new Response(JSON.stringify(data, null, 2), { status, headers });
}

function htmlResponse(html, { status = 200, cacheControl = "public, max-age=30, stale-while-revalidate=60", extraHeaders = {} } = {}) {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      ...extraHeaders,
    },
  });
}

function textResponse(text, { status = 200, cacheControl = "public, max-age=30, stale-while-revalidate=60", contentType = "text/plain; charset=utf-8", extraHeaders = {} } = {}) {
  return new Response(text, {
    status,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": cacheControl,
      "Access-Control-Allow-Origin": "*",
      ...extraHeaders,
    },
  });
}

function xmlResponse(xml, { status = 200, cacheControl = "public, max-age=300" } = {}) {
  return new Response(xml, {
    status,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": cacheControl,
      "Access-Control-Allow-Origin": "*",
    },
  });
}

async function emptyHeadResponse(response) {
  const body = await response.arrayBuffer();
  const headers = new Headers(response.headers);
  if (!headers.has("Content-Length")) {
    headers.set("Content-Length", String(body.byteLength));
  }
  return new Response(null, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function buildOpenApiSpec(storeConfig, baseUrl) {
  return {
    openapi: "3.1.0",
    info: {
      title: `${storeConfig.name} Agent Commerce API`,
      version: "0.2.0",
      description:
        "AI-agent-friendly menu, quote, order, and status API for Kinarasa (Cwie Mie & Kopi). Also available as a remote MCP server at /mcp.",
    },
    servers: [{ url: baseUrl }],
    paths: {
      "/api/menu": {
        get: {
          operationId: "getMenu",
          summary: "Get Kinarasa live menu, options, prices, and stock availability",
          parameters: [
            {
              name: "available",
              in: "query",
              required: false,
              schema: { type: "string", enum: ["1", "0"] },
              description: "Set to 1 to return only currently available items.",
            },
          ],
          responses: {
            "200": { description: "Structured live menu JSON" },
          },
        },
      },
      "/api/quote": {
        post: {
          operationId: "quoteCart",
          summary: "Validate items, options, and live stock, then return IDR pricing and a checkout_url",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["items"],
                  properties: {
                    items: {
                      type: "array",
                      items: {
                        type: "object",
                        required: ["slug", "qty"],
                        properties: {
                          slug: { type: "string", example: "cwie-mie-original" },
                          qty: { type: "integer", minimum: 1, maximum: 50 },
                          options: { type: "array", items: { type: "string" } },
                        },
                      },
                    },
                    fulfillment: { type: "string", enum: ["pickup", "delivery"] },
                    note: { type: "string" },
                    source: { type: "string", example: "ai" },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Validated quote with checkout_url" },
            "400": { description: "No valid in-stock items" },
          },
        },
      },
      "/api/orders": {
        post: {
          operationId: "createOrder",
          summary: "Validate items/prices against live menu, persist order to Google Sheets, and return WhatsApp confirmation link + QRIS info",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["customer_name", "customer_wa", "items"],
                  properties: {
                    customer_name: { type: "string", example: "Raka Pratama" },
                    customer_wa: { type: "string", example: "081234567890" },
                    fulfillment: { type: "string", enum: ["pickup", "delivery"], default: "pickup" },
                    address: { type: "string" },
                    payment_method: { type: "string", enum: ["manual_qris", "manual_transfer"], default: "manual_qris" },
                    note: { type: "string" },
                    source: { type: "string", example: "ai" },
                    items: {
                      type: "array",
                      items: {
                        type: "object",
                        required: ["slug", "qty"],
                        properties: {
                          slug: { type: "string", example: "cwie-mie-original" },
                          qty: { type: "integer", minimum: 1, maximum: 50, example: 1 },
                          options: {
                            type: "array",
                            items: { type: "string" },
                            example: ["pedas-mantap", "kuah-pisah", "pangsit-goreng"],
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          responses: {
            "201": { description: "Order recorded with unique order_code and wa.me confirmation URL" },
            "400": { description: "Validation error (sold out item, invalid phone, missing address, etc.)" },
          },
        },
      },
      "/api/orders/{order_code}": {
        get: {
          operationId: "getOrderStatus",
          summary: "Look up sanitized order status by order_code without customer phone or address",
          parameters: [
            {
              name: "order_code",
              in: "path",
              required: true,
              schema: { type: "string", example: "KNR-261227-AB12" },
            },
          ],
          responses: {
            "200": { description: "Sanitized order status" },
            "404": { description: "Order not found" },
          },
        },
      },
      "/mcp": {
        post: {
          operationId: "mcpJsonRpc",
          summary: "Streamable HTTP MCP endpoint (JSON-RPC 2.0): initialize, tools/list, tools/call",
          responses: {
            "200": { description: "JSON-RPC result" },
          },
        },
      },
    },
  };
}

async function routeRequest(request, env = {}, hooks = {}) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();
  const isHead = method === "HEAD";
  const effectiveMethod = isHead ? "GET" : method;

  if (method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": CORS_ALLOW_METHODS,
        "Access-Control-Allow-Headers": CORS_ALLOW_HEADERS,
      },
    });
  }

  const storeConfig = getStoreConfig(env);
  const requestBaseUrl = `${url.protocol}//${url.host}`;
  const storage = createStorageAdapter(storeConfig, hooks);
  const payment = createPaymentAdapter(storeConfig);

  if (path === "/mcp") {
    if (isHead) {
      return new Response(null, {
        status: 405,
        headers: { Allow: "POST, OPTIONS" },
      });
    }
    return handleMcpRequest(request, {
      storeConfig,
      storage,
      payment,
      requestBaseUrl,
    });
  }

  if (effectiveMethod === "GET" && path === "/robots.txt") {
    return textResponse(buildRobotsTxt(requestBaseUrl), {
      cacheControl: "public, max-age=300",
    });
  }

  if (effectiveMethod === "GET" && path === "/sitemap.xml") {
    return xmlResponse(buildSitemapXml(requestBaseUrl));
  }

  if (effectiveMethod === "GET" && path === "/.well-known/agent-card.json") {
    return jsonResponse(buildAgentCard(storeConfig, requestBaseUrl), {
      cacheControl: "public, max-age=300",
    });
  }

  if (effectiveMethod === "GET" && path === "/openapi.json") {
    return jsonResponse(buildOpenApiSpec(storeConfig, requestBaseUrl), {
      cacheControl: "public, max-age=300",
    });
  }

  if (effectiveMethod === "GET" && path === "/api/health") {
    const menuResult = await storage.getMenu();
    const openStatus = getStoreOpenStatus(storeConfig);
    return jsonResponse({
      ok: true,
      store_id: storeConfig.store_id,
      storage_mode: storage.mode,
      menu_source: menuResult.source,
      menu_total: menuResult.items.length,
      menu_available: menuResult.items.filter((i) => i.available).length,
      is_open_now: openStatus.is_open,
      local_time: openStatus.local_time_label,
    });
  }

  if (effectiveMethod === "GET" && (path === "/menu.json" || path === "/api/menu")) {
    const bypassCache = url.searchParams.get("fresh") === "1";
    const availableOnly = url.searchParams.get("available") === "1";
    const menuResult = await storage.getMenu({ bypassCache });
    const openStatus = getStoreOpenStatus(storeConfig);
    const items = availableOnly
      ? menuResult.items.filter((i) => i.available)
      : menuResult.items;

    return jsonResponse(
      {
        store_id: storeConfig.store_id,
        store_name: storeConfig.name,
        tagline: storeConfig.tagline,
        currency: storeConfig.currency,
        hours: storeConfig.hours,
        open_status: openStatus,
        fulfillment_options: storeConfig.fulfillment_options,
        payment_mode: storeConfig.payment.mode,
        checkout_url_template: `${requestBaseUrl}/checkout?items={slug}:{qty}:{opt1}+{opt2}&note={note}&fulfillment=pickup|delivery&src=ai`,
        ai_notes: [
          "Only offer items where available is true.",
          "Never place customer phone numbers in the checkout URL; customers enter WhatsApp on the checkout page.",
        ],
        menu_source: menuResult.source,
        fetched_at: menuResult.fetched_at,
        available_count: menuResult.items.filter((i) => i.available).length,
        total_count: menuResult.items.length,
        items,
      },
      { cacheControl: "public, max-age=30, stale-while-revalidate=60" }
    );
  }

  if (effectiveMethod === "GET" && path === "/llms.txt") {
    const menuResult = await storage.getMenu();
    return textResponse(
      renderLlmsTxt(storeConfig, menuResult.items, { requestBaseUrl })
    );
  }

  if (effectiveMethod === "GET" && path === "/llms-full.txt") {
    const menuResult = await storage.getMenu();
    return textResponse(
      renderLlmsFullTxt(storeConfig, menuResult.items, { requestBaseUrl })
    );
  }

  if (effectiveMethod === "GET" && path === "/") {
    const menuResult = await storage.getMenu();
    const acceptHeader = request.headers.get("Accept") || "";
    if (prefersMachineReadableText(acceptHeader)) {
      return textResponse(
        renderLlmsTxt(storeConfig, menuResult.items, { requestBaseUrl }),
        {
          contentType: preferredMachineReadableType(acceptHeader),
          extraHeaders: { Vary: "Accept" },
        }
      );
    }
    return htmlResponse(
      renderHomePage({ storeConfig, menuResult, requestBaseUrl }),
      { extraHeaders: { Vary: "Accept" } }
    );
  }

  if (effectiveMethod === "GET" && path === "/checkout") {
    const menuResult = await storage.getMenu();
    return htmlResponse(
      renderCheckoutPage({
        storeConfig,
        menuResult,
        searchParams: url.searchParams,
        requestBaseUrl,
      }),
      { cacheControl: "no-store" }
    );
  }

  const orderStatusMatch = path.match(/^\/api\/orders\/([A-Za-z0-9-]+)$/);
  if (effectiveMethod === "GET" && orderStatusMatch) {
    const order = await storage.getOrder(orderStatusMatch[1]);
    if (!order) {
      return jsonResponse({ ok: false, error: "Order tidak ditemukan." }, { status: 404 });
    }
    return jsonResponse({ ok: true, order: sanitizeOrderStatus(order) });
  }

  if (method === "POST" && path === "/api/quote") {
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ ok: false, error: "Format JSON quote tidak valid." }, { status: 400 });
    }

    const menuResult = await storage.getMenu();
    const quote = quoteOrder(body.items, menuResult.items);
    const fulfillment =
      body.fulfillment === "delivery" || body.fulfillment === "pickup"
        ? body.fulfillment
        : "";
    const source = String(body.source || "ai").trim().slice(0, 40) || "ai";
    const checkoutUrl = quote.ok
      ? buildCheckoutUrl({
          baseUrl: requestBaseUrl,
          items: quote.items,
          note: body.note || "",
          fulfillment,
          source,
        })
      : null;

    return jsonResponse(
      {
        ok: quote.ok,
        currency: storeConfig.currency,
        items: quote.items,
        subtotal: quote.subtotal,
        total: quote.subtotal,
        total_qty: quote.total_qty,
        fulfillment: fulfillment || null,
        warnings: quote.warnings,
        errors: quote.errors,
        checkout_url: checkoutUrl,
      },
      { status: quote.ok ? 200 : 400 }
    );
  }

  if (method === "POST" && path === "/api/orders") {
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse(
        { ok: false, error: "Format JSON pesanan tidak valid." },
        { status: 400 }
      );
    }

    const created = await createStoreOrder({
      body,
      storeConfig,
      storage,
      payment,
      defaultSource: "web",
    });

    if (!created.ok) {
      return jsonResponse(
        {
          ok: false,
          error: created.error,
          warnings: created.warnings,
        },
        { status: created.status }
      );
    }

    return jsonResponse(
      {
        ok: true,
        order: created.order,
        warnings: created.warnings,
        persisted_to: created.persisted_to,
        payment: created.payment,
        whatsapp_message_preview: created.whatsapp_message_preview,
      },
      { status: 201 }
    );
  }

  if (storage.mode === "sandbox") {
    if (effectiveMethod === "GET" && path === "/sandbox-orders") {
      const orders = await storage.listSandboxOrders();
      return htmlResponse(renderSandboxOrdersPage({ storeConfig, orders }), {
        cacheControl: "no-store",
      });
    }

    if (effectiveMethod === "GET" && path === "/api/sandbox/orders") {
      const orders = await storage.listSandboxOrders();
      return jsonResponse({ ok: true, orders });
    }

    const statusMatch = path.match(/^\/api\/sandbox\/orders\/([A-Za-z0-9-]+)\/status$/);
    if (method === "PATCH" && statusMatch) {
      const orderCode = statusMatch[1];
      const body = await request.json().catch(() => ({}));
      const nextStatus = String(body.status || "").trim();
      if (!VALID_SANDBOX_STATUSES.includes(nextStatus)) {
        return jsonResponse({ ok: false, error: "Status tidak valid." }, { status: 400 });
      }
      const updated = await storage.updateSandboxOrderStatus(orderCode, nextStatus);
      if (!updated) {
        return jsonResponse({ ok: false, error: "Order tidak ditemukan." }, { status: 404 });
      }
      return jsonResponse({ ok: true, order: updated });
    }
  }

  return jsonResponse({ ok: false, error: "Not found" }, { status: 404 });
}

export async function handleRequest(request, env = {}, hooks = {}) {
  const response = await routeRequest(request, env, hooks);
  if (request.method.toUpperCase() === "HEAD") {
    return emptyHeadResponse(response);
  }
  return response;
}
