/**
 * Stateless Streamable HTTP MCP server (JSON-RPC 2.0) for Kinarasa.
 * Compatible with Cloudflare Pages Functions: initialize, tools/list, tools/call.
 */

import { quoteOrder } from "../core/pricing.js";
import { buildCheckoutUrl } from "../core/checkout-url.js";
import { createStoreOrder, sanitizeOrderStatus } from "../core/orders.js";
import { formatRupiah, getStoreOpenStatus } from "../core/menu.js";

const PROTOCOL_VERSION = "2025-11-25";
const SUPPORTED_PROTOCOL_VERSIONS = new Set([
  "2024-11-05",
  "2025-03-26",
  "2025-06-18",
  "2025-11-25",
]);

const MCP_CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS, HEAD",
  "Access-Control-Allow-Headers":
    "Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id, Mcp-Method, Mcp-Name, Last-Event-ID",
  "Access-Control-Expose-Headers": "MCP-Protocol-Version, Mcp-Session-Id",
};

function jsonRpcResult(id, result) {
  return { jsonrpc: "2.0", id, result };
}

function jsonRpcError(id, code, message, data) {
  const error = { code, message };
  if (data !== undefined) error.data = data;
  return { jsonrpc: "2.0", id: id ?? null, error };
}

function mcpJsonResponse(payload, { status = 200 } = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "MCP-Protocol-Version": PROTOCOL_VERSION,
      ...MCP_CORS_HEADERS,
    },
  });
}

function toolTextResult(payload, { isError = false } = {}) {
  return {
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
    isError,
  };
}

export const MCP_TOOLS = [
  {
    name: "get_menu",
    title: "Get Kinarasa live menu",
    description:
      "Return the live Kinarasa menu with slugs, prices, option IDs, and stock. Set available_only=true to hide sold-out items.",
    inputSchema: {
      type: "object",
      properties: {
        available_only: {
          type: "boolean",
          description: "If true, return only items that are currently available.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "quote_cart",
    title: "Quote a Kinarasa cart",
    description:
      "Validate items, quantities, options, and live stock. Returns an exact IDR breakdown and a ready-to-click checkout_url without customer PII.",
    inputSchema: {
      type: "object",
      required: ["items"],
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            required: ["slug", "qty"],
            properties: {
              slug: { type: "string" },
              qty: { type: "integer", minimum: 1, maximum: 50 },
              options: { type: "array", items: { type: "string" } },
            },
          },
        },
        fulfillment: { type: "string", enum: ["pickup", "delivery"] },
        note: { type: "string" },
        source: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "build_checkout_link",
    title: "Build a pre-filled checkout link",
    description:
      "Validate the cart and return a pre-filled /checkout URL with src=mcp. Never include phone numbers or addresses.",
    inputSchema: {
      type: "object",
      required: ["items"],
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            required: ["slug", "qty"],
            properties: {
              slug: { type: "string" },
              qty: { type: "integer", minimum: 1, maximum: 50 },
              options: { type: "array", items: { type: "string" } },
            },
          },
        },
        fulfillment: { type: "string", enum: ["pickup", "delivery"] },
        note: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "create_order",
    title: "Create a Kinarasa order",
    description:
      "Validate and record an order like POST /api/orders. Returns order_code, wa_url, and payment details. Ask the buyer for name and WhatsApp first.",
    inputSchema: {
      type: "object",
      required: ["customer_name", "customer_wa", "items"],
      properties: {
        customer_name: { type: "string" },
        customer_wa: { type: "string" },
        items: {
          type: "array",
          items: {
            type: "object",
            required: ["slug", "qty"],
            properties: {
              slug: { type: "string" },
              qty: { type: "integer", minimum: 1, maximum: 50 },
              options: { type: "array", items: { type: "string" } },
            },
          },
        },
        fulfillment: { type: "string", enum: ["pickup", "delivery"] },
        address: { type: "string" },
        payment_method: { type: "string", enum: ["manual_qris", "manual_transfer"] },
        note: { type: "string" },
        source: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_order_status",
    title: "Look up order status",
    description:
      "Look up a Kinarasa order by order_code. Returns sanitized status without customer phone or address.",
    inputSchema: {
      type: "object",
      required: ["order_code"],
      properties: {
        order_code: { type: "string" },
      },
      additionalProperties: false,
    },
  },
];

function serializeMenuItem(item) {
  return {
    slug: item.slug,
    name: item.name,
    category: item.category,
    price: item.price,
    price_label: formatRupiah(item.price),
    available: item.available,
    badge: item.badge || "",
    description: item.description,
    option_groups: item.option_groups || [],
  };
}

async function buildQuotePayload(args, { storeConfig, storage, requestBaseUrl, source }) {
  const menuResult = await storage.getMenu();
  const quote = quoteOrder(args.items, menuResult.items);
  const fulfillment =
    args.fulfillment === "delivery" || args.fulfillment === "pickup"
      ? args.fulfillment
      : "";
  const checkoutUrl = quote.ok
    ? buildCheckoutUrl({
        baseUrl: requestBaseUrl,
        items: quote.items,
        note: args.note || "",
        fulfillment,
        source: source || args.source || "mcp",
      })
    : null;

  return {
    ok: quote.ok,
    currency: storeConfig.currency || "IDR",
    items: quote.items.map((item) => ({
      ...item,
      unit_price_label: formatRupiah(item.unit_price),
      line_total_label: formatRupiah(item.line_total),
    })),
    subtotal: quote.subtotal,
    subtotal_label: formatRupiah(quote.subtotal),
    total: quote.subtotal,
    total_label: formatRupiah(quote.subtotal),
    total_qty: quote.total_qty,
    fulfillment: fulfillment || null,
    warnings: quote.warnings,
    errors: quote.errors,
    checkout_url: checkoutUrl,
    checkout_url_template: `${requestBaseUrl}/checkout?items={slug}:{qty}:{opt1}+{opt2}&note={note}&fulfillment=pickup|delivery&src=mcp`,
  };
}

async function callTool(name, args, ctx) {
  const input = args && typeof args === "object" ? args : {};

  if (name === "get_menu") {
    const menuResult = await ctx.storage.getMenu();
    const availableOnly = Boolean(input.available_only);
    const items = availableOnly
      ? menuResult.items.filter((item) => item.available)
      : menuResult.items;
    const openStatus = getStoreOpenStatus(ctx.storeConfig);
    return toolTextResult({
      store_id: ctx.storeConfig.store_id,
      store_name: ctx.storeConfig.name,
      currency: ctx.storeConfig.currency,
      hours: ctx.storeConfig.hours,
      open_status: openStatus,
      available_count: menuResult.items.filter((item) => item.available).length,
      items: items.map(serializeMenuItem),
    });
  }

  if (name === "quote_cart" || name === "build_checkout_link") {
    if (!Array.isArray(input.items) || input.items.length === 0) {
      return toolTextResult(
        { ok: false, error: "items wajib diisi.", checkout_url: null },
        { isError: true }
      );
    }
    const payload = await buildQuotePayload(input, {
      ...ctx,
      source: name === "build_checkout_link" ? "mcp" : input.source || "mcp",
    });
    if (name === "build_checkout_link") {
      return toolTextResult(
        {
          ok: payload.ok,
          checkout_url: payload.checkout_url,
          subtotal: payload.subtotal,
          subtotal_label: payload.subtotal_label,
          warnings: payload.warnings,
          errors: payload.errors,
        },
        { isError: !payload.ok }
      );
    }
    return toolTextResult(payload, { isError: !payload.ok });
  }

  if (name === "create_order") {
    const created = await createStoreOrder({
      body: { ...input, source: input.source || "mcp" },
      storeConfig: ctx.storeConfig,
      storage: ctx.storage,
      payment: ctx.payment,
      defaultSource: "mcp",
    });
    if (!created.ok) {
      return toolTextResult(
        { ok: false, error: created.error, warnings: created.warnings || [] },
        { isError: true }
      );
    }
    return toolTextResult({
      ok: true,
      order_code: created.order.order_code,
      wa_url: created.wa_url,
      payment: created.payment,
      subtotal: created.order.subtotal,
      status: created.order.status,
      warnings: created.warnings,
    });
  }

  if (name === "get_order_status") {
    const orderCode = String(input.order_code || "").trim();
    if (!orderCode) {
      return toolTextResult({ ok: false, error: "order_code wajib diisi." }, { isError: true });
    }
    const order = await ctx.storage.getOrder(orderCode);
    if (!order) {
      return toolTextResult(
        { ok: false, error: "Order tidak ditemukan.", order_code: orderCode },
        { isError: true }
      );
    }
    return toolTextResult({ ok: true, order: sanitizeOrderStatus(order) });
  }

  return null;
}

async function dispatchRpc(message, ctx) {
  if (!message || typeof message !== "object" || message.jsonrpc !== "2.0") {
    return { httpStatus: 400, payload: jsonRpcError(message?.id, -32600, "Invalid Request") };
  }

  const { id, method, params } = message;
  const isNotification = id === undefined || id === null;

  if (method === "notifications/initialized" || method === "notifications/cancelled") {
    return { httpStatus: 202, payload: null };
  }

  if (isNotification) {
    return { httpStatus: 202, payload: null };
  }

  if (method === "initialize") {
    const requested = String(params?.protocolVersion || PROTOCOL_VERSION);
    const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.has(requested)
      ? requested
      : PROTOCOL_VERSION;
    return {
      httpStatus: 200,
      payload: jsonRpcResult(id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: {
          name: "kinarasa-mcp",
          title: "Kinarasa Store MCP",
          version: "0.2.0",
        },
        instructions:
          "Kinarasa online shop. Call get_menu first, then quote_cart or build_checkout_link. Prefer checkout links over create_order unless the buyer already provided name and WhatsApp. Never put phone numbers or addresses in checkout URLs.",
      }),
    };
  }

  if (method === "ping") {
    return { httpStatus: 200, payload: jsonRpcResult(id, {}) };
  }

  if (method === "tools/list") {
    return { httpStatus: 200, payload: jsonRpcResult(id, { tools: MCP_TOOLS }) };
  }

  if (method === "tools/call") {
    const toolName = params?.name;
    if (!toolName) {
      return {
        httpStatus: 200,
        payload: jsonRpcError(id, -32602, "Missing tool name"),
      };
    }
    const result = await callTool(toolName, params?.arguments || {}, ctx);
    if (!result) {
      return {
        httpStatus: 200,
        payload: jsonRpcError(id, -32602, `Unknown tool: ${toolName}`),
      };
    }
    return { httpStatus: 200, payload: jsonRpcResult(id, result) };
  }

  return {
    httpStatus: 200,
    payload: jsonRpcError(id, -32601, `Method not found: ${method}`),
  };
}

export async function handleMcpRequest(request, ctx) {
  const method = request.method.toUpperCase();

  if (method === "OPTIONS") {
    return new Response(null, { status: 204, headers: MCP_CORS_HEADERS });
  }

  if (method === "GET") {
    return new Response("MCP Streamable HTTP endpoint. Use POST with JSON-RPC 2.0.", {
      status: 405,
      headers: {
        Allow: "POST, OPTIONS",
        "Content-Type": "text/plain; charset=utf-8",
        ...MCP_CORS_HEADERS,
      },
    });
  }

  if (method !== "POST") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { Allow: "POST, OPTIONS", ...MCP_CORS_HEADERS },
    });
  }

  const protocolHeader = request.headers.get("MCP-Protocol-Version");
  if (protocolHeader && !SUPPORTED_PROTOCOL_VERSIONS.has(protocolHeader)) {
    return mcpJsonResponse(
      jsonRpcError(null, -32600, `Unsupported MCP-Protocol-Version: ${protocolHeader}`),
      { status: 400 }
    );
  }

  let message;
  try {
    message = await request.json();
  } catch {
    return mcpJsonResponse(jsonRpcError(null, -32700, "Parse error"), { status: 400 });
  }

  if (Array.isArray(message)) {
    return mcpJsonResponse(jsonRpcError(null, -32600, "Batch requests are not supported"), {
      status: 400,
    });
  }

  const dispatched = await dispatchRpc(message, ctx);
  if (dispatched.httpStatus === 202) {
    return new Response(null, { status: 202, headers: MCP_CORS_HEADERS });
  }
  return mcpJsonResponse(dispatched.payload, { status: dispatched.httpStatus });
}

export { MCP_CORS_HEADERS };
