/**
 * Unified Web-Standard request router shared by Cloudflare Pages Functions and local Node server.
 */

import { getStoreConfig } from "./config/store.js";
import { getStoreOpenStatus } from "./core/menu.js";
import { formatOrderItemsSummary, quoteOrder } from "./core/pricing.js";
import {
  buildWhatsAppOrderMessage,
  formatWibTimestamp,
  generateOrderCode,
} from "./core/whatsapp.js";
import { createStorageAdapter } from "./adapters/storage.js";
import { createPaymentAdapter } from "./adapters/payment.js";
import { resolveCustomerSession } from "./adapters/session.js";
import { renderHomePage } from "./render/home.js";
import { renderCheckoutPage } from "./render/checkout.js";
import { renderLlmsTxt } from "./render/llms.js";
import { renderSandboxOrdersPage } from "./render/sandbox.js";

const VALID_SANDBOX_STATUSES = [
  "Menunggu bayar",
  "Dibayar",
  "Diproses",
  "Selesai",
  "Dibatalkan",
];

function jsonResponse(data, { status = 200, cacheControl = "no-store", cors = true } = {}) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": cacheControl,
  };
  if (cors) {
    headers["Access-Control-Allow-Origin"] = "*";
    headers["Access-Control-Allow-Methods"] = "GET, POST, PATCH, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
  }
  return new Response(JSON.stringify(data, null, 2), { status, headers });
}

function htmlResponse(html, { status = 200, cacheControl = "public, max-age=30, stale-while-revalidate=60" } = {}) {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    },
  });
}

function textResponse(text, { status = 200, cacheControl = "public, max-age=30, stale-while-revalidate=60" } = {}) {
  return new Response(text, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": cacheControl,
      "Access-Control-Allow-Origin": "*",
    },
  });
}

function buildOpenApiSpec(storeConfig, baseUrl) {
  return {
    openapi: "3.1.0",
    info: {
      title: `${storeConfig.name} Agent Commerce API`,
      version: "0.1.0",
      description:
        "Lightweight AI-agent-friendly menu and ordering API for Kinarasa (Cwie Mie & Kopi). Ready for Phase 2 Custom GPT Actions or Remote MCP wrapper.",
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
    },
  };
}

function buildRobotsTxt(baseUrl) {
  return [
    "# Kinarasa welcomes AI shopping assistants and search crawlers",
    "User-agent: OAI-SearchBot",
    "Allow: /",
    "",
    "User-agent: ChatGPT-User",
    "Allow: /",
    "",
    "User-agent: Claude-Web",
    "Allow: /",
    "",
    "User-agent: ClaudeBot",
    "Allow: /",
    "",
    "User-agent: PerplexityBot",
    "Allow: /",
    "",
    "User-agent: *",
    "Allow: /",
    "Disallow: /sandbox-orders",
    "Disallow: /api/sandbox/",
    "",
    `# AI Agent Guide: ${baseUrl}/llms.txt`,
    `# Live Menu JSON: ${baseUrl}/menu.json`,
    "",
  ].join("\n");
}

export async function handleRequest(request, env = {}, hooks = {}) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();

  if (method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      },
    });
  }

  const storeConfig = getStoreConfig(env);
  const requestBaseUrl = `${url.protocol}//${url.host}`;
  const storage = createStorageAdapter(storeConfig, hooks);
  const payment = createPaymentAdapter(storeConfig);

  // 1. Robots.txt (AI crawler friendly)
  if (method === "GET" && path === "/robots.txt") {
    return textResponse(buildRobotsTxt(requestBaseUrl), {
      cacheControl: "public, max-age=300",
    });
  }

  // 2. OpenAPI spec (Phase 2 GPT Actions / MCP readiness)
  if (method === "GET" && path === "/openapi.json") {
    return jsonResponse(buildOpenApiSpec(storeConfig, requestBaseUrl), {
      cacheControl: "public, max-age=300",
    });
  }

  // 3. Health / diagnostics endpoint
  if (method === "GET" && path === "/api/health") {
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

  // 4. Live Menu JSON (/menu.json & /api/menu)
  if (method === "GET" && (path === "/menu.json" || path === "/api/menu")) {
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
        checkout_url_template: `${requestBaseUrl}/checkout?items={slug}:{qty}:{opt1}+{opt2}&note={note}&src=ai`,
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

  // 5. Dynamic /llms.txt
  if (method === "GET" && path === "/llms.txt") {
    const menuResult = await storage.getMenu();
    return textResponse(
      renderLlmsTxt(storeConfig, menuResult.items, { requestBaseUrl })
    );
  }

  // 6. SSR Homepage (/)
  if (method === "GET" && path === "/") {
    const menuResult = await storage.getMenu();
    return htmlResponse(
      renderHomePage({ storeConfig, menuResult, requestBaseUrl })
    );
  }

  // 7. SSR Checkout (/checkout)
  if (method === "GET" && path === "/checkout") {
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

  // 8. Create Order API (POST /api/orders)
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

    const sessionResult = resolveCustomerSession(body);
    if (!sessionResult.ok) {
      return jsonResponse({ ok: false, error: sessionResult.error }, { status: 400 });
    }

    const fulfillment = body.fulfillment === "delivery" ? "delivery" : "pickup";
    const address = String(body.address || "").trim().slice(0, 300);
    if (fulfillment === "delivery" && address.length < 6) {
      return jsonResponse(
        { ok: false, error: "Masukkan alamat pengiriman lengkap (minimal 6 karakter) untuk Delivery." },
        { status: 400 }
      );
    }

    const menuResult = await storage.getMenu();
    const quote = quoteOrder(body.items, menuResult.items);
    if (!quote.ok) {
      return jsonResponse(
        {
          ok: false,
          error: quote.errors[0] || "Pesanan tidak valid.",
          warnings: quote.warnings,
        },
        { status: 400 }
      );
    }

    const now = new Date();
    const orderCode = generateOrderCode(storeConfig.code_prefix, now);
    const paymentMethod = payment.resolvePaymentMethod(body.payment_method);
    const note = String(body.note || "").trim().slice(0, 240);
    const source = String(body.source || "web").trim().slice(0, 40) || "web";

    const order = {
      store_id: storeConfig.store_id,
      order_code: orderCode,
      created_at: formatWibTimestamp(now),
      status: "Menunggu bayar",
      customer_name: sessionResult.session.customer_name,
      customer_wa: sessionResult.session.customer_wa,
      wa_verified: sessionResult.session.wa_verified,
      fulfillment,
      fulfillment_label:
        fulfillment === "delivery"
          ? "Delivery (ongkir konfirmasi WA)"
          : "Ambil Sendiri (Pickup)",
      address: fulfillment === "delivery" ? address : "",
      items: quote.items,
      items_summary: formatOrderItemsSummary(quote.items),
      note,
      subtotal: quote.subtotal,
      payment_method: paymentMethod,
      payment_status: "unpaid",
      payment_ref: "",
      source,
    };

    try {
      const persisted = await storage.createOrder(order);
      const paymentPayload = payment.buildCheckoutPayment(order);
      const waMessagePreview = buildWhatsAppOrderMessage(order, storeConfig);

      return jsonResponse(
        {
          ok: true,
          order,
          warnings: quote.warnings,
          persisted_to: persisted.persisted_to,
          payment: paymentPayload,
          whatsapp_message_preview: waMessagePreview,
        },
        { status: 201 }
      );
    } catch (err) {
      return jsonResponse(
        {
          ok: false,
          error: err.message || "Gagal mencatat pesanan. Silakan coba lagi.",
        },
        { status: 502 }
      );
    }
  }

  // 9. Sandbox Seller Dashboard (only when Google Sheets webhook is not yet configured)
  if (storage.mode === "sandbox") {
    if (method === "GET" && path === "/sandbox-orders") {
      const orders = await storage.listSandboxOrders();
      return htmlResponse(renderSandboxOrdersPage({ storeConfig, orders }), {
        cacheControl: "no-store",
      });
    }

    if (method === "GET" && path === "/api/sandbox/orders") {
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
