import test from "node:test";
import assert from "node:assert/strict";

import { SAMPLE_MENU } from "../src/data/sample-menu.js";
import { normalizeMenuList } from "../src/core/menu.js";
import {
  parseCheckoutItemsParam,
  serializeCheckoutItemsParam,
  quoteOrder,
} from "../src/core/pricing.js";
import {
  normalizeIndonesianPhone,
  generateOrderCode,
  buildWhatsAppCheckoutUrl,
} from "../src/core/whatsapp.js";
import { getStoreConfig } from "../src/config/store.js";
import { clearMenuCache } from "../src/adapters/storage.js";
import { handleRequest } from "../src/router.js";

const LIVE_MENU = normalizeMenuList(SAMPLE_MENU);

test("parseCheckoutItemsParam handles +, spaces, defaults, and casing", () => {
  const parsed = parseCheckoutItemsParam(
    "CWIE-MIE-ORIGINAL:2:pedas-mantap pangsit-goreng,es-kopi-susu-kinarasa"
  );
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[0], {
    slug: "cwie-mie-original",
    qty: 2,
    options: ["pedas-mantap", "pangsit-goreng"],
  });
  assert.deepEqual(parsed[1], {
    slug: "es-kopi-susu-kinarasa",
    qty: 1,
    options: [],
  });

  const roundTrip = serializeCheckoutItemsParam(parsed);
  assert.equal(
    roundTrip,
    "cwie-mie-original:2:pedas-mantap+pangsit-goreng,es-kopi-susu-kinarasa:1"
  );
});

test("quoteOrder calculates authoritative Rupiah prices and guards against sold-out/unknown items", () => {
  const quote = quoteOrder(
    [
      {
        slug: "cwie-mie-original",
        qty: 2,
        options: ["extra-pedas", "pangsit-goreng", "bakso-sapi"],
      },
      {
        slug: "cwie-mie-keju-pedas", // intentionally sold out in sample menu
        qty: 1,
        options: [],
      },
      {
        slug: "menu-khayalan-ai",
        qty: 1,
        options: [],
      },
      {
        slug: "es-kopi-susu-kinarasa",
        qty: 1,
        options: ["large", "oat-milk", "less-sugar"],
      },
    ],
    LIVE_MENU
  );

  assert.equal(quote.ok, true);
  assert.equal(quote.items.length, 2);
  // Cwie Mie Original (18000) + extra-pedas (2000) + pangsit-goreng (4000) + bakso-sapi (5000) = 29000 * 2 = 58000
  assert.equal(quote.items[0].unit_price, 29000);
  assert.equal(quote.items[0].line_total, 58000);
  // Required default "kuah-pisah" auto-filled
  assert.ok(quote.items[0].option_ids.includes("kuah-pisah"));

  // Es Kopi Susu (18000) + large (4000) + oat-milk (6000) + less-sugar (0) = 28000
  assert.equal(quote.items[1].unit_price, 28000);
  assert.equal(quote.subtotal, 86000);
  assert.equal(quote.total_qty, 3);
  assert.equal(quote.warnings.length, 2);
  assert.match(quote.warnings[0], /habis/i);
  assert.match(quote.warnings[1], /tidak ditemukan/i);
});

test("normalizeIndonesianPhone normalizes 08xx, +628xx, 8xx and rejects invalid input", () => {
  assert.equal(normalizeIndonesianPhone("0812-3456-7890").normalized, "6281234567890");
  assert.equal(normalizeIndonesianPhone("+62 813 9988 7766").normalized, "6281399887766");
  assert.equal(normalizeIndonesianPhone("8123456789").normalized, "628123456789");
  assert.equal(normalizeIndonesianPhone("12345").ok, false);
  assert.equal(normalizeIndonesianPhone("").ok, false);
});

test("generateOrderCode and buildWhatsAppCheckoutUrl produce valid format", () => {
  const code = generateOrderCode("KNR", new Date("2026-12-19T05:00:00Z"));
  assert.match(code, /^KNR-261219-[A-Z0-9]{4}$/);

  const store = getStoreConfig({ SELLER_WA: "6281299998888" });
  const url = buildWhatsAppCheckoutUrl(
    {
      order_code: code,
      customer_name: "Raka",
      customer_wa: "6281234567890",
      fulfillment: "delivery",
      fulfillment_label: "Delivery (ongkir konfirmasi WA)",
      address: "Jl. Mawar No. 5",
      items: [{ qty: 1, name: "Cwie Mie Original", options: [], line_total: 18000 }],
      subtotal: 18000,
      note: "Kuah pisah",
      payment_method: "manual_qris",
    },
    store
  );

  assert.ok(url.startsWith("https://wa.me/6281299998888?text="));
  const decoded = decodeURIComponent(url.split("?text=")[1]);
  assert.ok(decoded.includes(code));
  assert.ok(decoded.includes("Jl. Mawar No. 5"));
  assert.ok(decoded.includes("Belum termasuk ongkir"));
});

test("SSR /, /llms.txt, /menu.json, /robots.txt, /openapi.json expose live available goods cleanly", async () => {
  clearMenuCache();

  // Homepage SSR
  const homeRes = await handleRequest(new Request("https://kinarasa.antechan.tech/"));
  assert.equal(homeRes.status, 200);
  const homeHtml = await homeRes.text();
  assert.ok(homeHtml.includes("application/ld+json"));
  assert.ok(homeHtml.includes("https://schema.org/InStock"));
  assert.ok(homeHtml.includes("https://schema.org/OutOfStock"));
  assert.ok(homeHtml.includes("cwie-mie-original"));
  assert.ok(homeHtml.includes("/checkout?items="));
  assert.ok(
    homeHtml.includes(
      "Buka https://kinarasa.antechan.tech, tampilkan daftar menu Kinarasa yang tersedia hari ini, lalu bantu aku pesan."
    )
  );
  assert.ok(!homeHtml.toLowerCase().includes("budget"));

  // llms.txt
  const llmsRes = await handleRequest(new Request("https://kinarasa.antechan.tech/llms.txt"));
  assert.equal(llmsRes.status, 200);
  const llmsTxt = await llmsRes.text();
  assert.ok(llmsTxt.includes("FIRST RESPONSE"));
  assert.ok(llmsTxt.includes("## Available Menu (11 items currently available)"));
  assert.ok(llmsTxt.includes("Currently Sold Out (1 items — DO NOT OFFER)"));
  assert.ok(llmsTxt.includes("cwie-mie-keju-pedas"));

  // menu.json with available=1
  const menuRes = await handleRequest(
    new Request("https://kinarasa.antechan.tech/menu.json?available=1")
  );
  assert.equal(menuRes.status, 200);
  const menuJson = await menuRes.json();
  assert.equal(menuJson.store_id, "kinarasa");
  assert.equal(menuJson.items.length, 11);
  assert.ok(menuJson.items.every((i) => i.available === true));

  // robots.txt welcomes AI agents
  const robotsRes = await handleRequest(new Request("https://kinarasa.antechan.tech/robots.txt"));
  const robotsTxt = await robotsRes.text();
  assert.ok(robotsTxt.includes("User-agent: ChatGPT-User"));
  assert.ok(robotsTxt.includes("User-agent: OAI-SearchBot"));

  // openapi.json
  const apiSpecRes = await handleRequest(new Request("https://kinarasa.antechan.tech/openapi.json"));
  assert.equal(apiSpecRes.status, 200);
  const spec = await apiSpecRes.json();
  assert.equal(spec.openapi, "3.1.0");
  assert.ok(spec.paths["/api/orders"].post);
});

test("Checkout SSR & POST /api/orders + Sandbox Seller Sheet end-to-end flow", async () => {
  clearMenuCache();

  // 1. Pre-filled checkout link from AI containing 1 valid item + 1 sold-out item
  const checkoutRes = await handleRequest(
    new Request(
      "https://kinarasa.antechan.tech/checkout?items=cwie-mie-original:2:pedas-mantap+pangsit-goreng,cwie-mie-keju-pedas:1&note=kuah+pisah&src=ai"
    )
  );
  assert.equal(checkoutRes.status, 200);
  const checkoutHtml = await checkoutRes.text();
  assert.ok(checkoutHtml.includes("44.000"));
  assert.ok(checkoutHtml.includes("habis (sold out)"));
  assert.ok(checkoutHtml.includes("kuah pisah"));

  // 2. Reject delivery order missing address
  const badDeliveryRes = await handleRequest(
    new Request("https://kinarasa.antechan.tech/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_name: "Budi",
        customer_wa: "081234567890",
        fulfillment: "delivery",
        address: "",
        items: [{ slug: "cwie-mie-original", qty: 1 }],
      }),
    })
  );
  assert.equal(badDeliveryRes.status, 400);

  // 3. Submit valid order -> persists to sandbox store & returns wa.me + QRIS info
  const createRes = await handleRequest(
    new Request("https://kinarasa.antechan.tech/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_name: "Dina",
        customer_wa: "0812-9876-5432",
        fulfillment: "pickup",
        payment_method: "manual_qris",
        note: "kuah pisah",
        source: "ai",
        items: [
          { slug: "cwie-mie-original", qty: 1, options: ["pedas-mantap", "pangsit-goreng"] },
          { slug: "es-kopi-susu-kinarasa", qty: 1, options: ["less-sugar"] },
        ],
      }),
    })
  );
  assert.equal(createRes.status, 201);
  const created = await createRes.json();
  assert.equal(created.ok, true);
  assert.equal(created.persisted_to, "sandbox");
  assert.equal(created.order.customer_wa, "6281298765432");
  assert.equal(created.order.subtotal, 40000); // 22000 + 18000
  assert.equal(created.order.status, "Menunggu bayar");
  assert.equal(created.order.wa_verified, false);
  assert.ok(created.payment.whatsapp_confirm_url.startsWith("https://wa.me/"));

  // 4. Verify order appears in /sandbox-orders & status can be updated
  const sheetRes = await handleRequest(
    new Request("https://kinarasa.antechan.tech/sandbox-orders")
  );
  assert.equal(sheetRes.status, 200);
  const sheetHtml = await sheetRes.text();
  assert.ok(sheetHtml.includes(created.order.order_code));
  assert.ok(sheetHtml.includes("6281298765432"));

  const patchRes = await handleRequest(
    new Request(
      `https://kinarasa.antechan.tech/api/sandbox/orders/${created.order.order_code}/status`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "Dibayar" }),
      }
    )
  );
  assert.equal(patchRes.status, 200);
  const patched = await patchRes.json();
  assert.equal(patched.order.status, "Dibayar");
  assert.equal(patched.order.payment_status, "paid");
});

test("Google Sheets Apps Script adapter reads live stock changes and posts order rows", async () => {
  clearMenuCache();
  const originalFetch = globalThis.fetch;
  const capturedCalls = [];

  globalThis.fetch = async (url, init = {}) => {
    capturedCalls.push({ url: String(url), method: init.method || "GET", body: init.body });
    if ((init.method || "GET") === "GET") {
      return new Response(
        JSON.stringify({
          ok: true,
          items: [
            {
              slug: "cwie-mie-original",
              name: "Cwie Mie Original",
              category: "Cwie Mie",
              price: 19000,
              available: true,
              description: "Live from Google Sheets",
              option_groups_json: "[]",
              sort_order: 1,
            },
            {
              slug: "es-kopi-susu-kinarasa",
              name: "Es Kopi Susu Kinarasa",
              category: "Kopi",
              price: 18000,
              available: false,
              description: "Habis di Sheets",
              option_groups_json: "[]",
              sort_order: 2,
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(JSON.stringify({ ok: true, row: 7 }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    const env = {
      SHEETS_WEBHOOK_URL: "https://script.google.com/macros/s/demo/exec",
      SHEETS_SECRET: "top-secret-test",
      SELLER_WA: "6281211112222",
    };

    const menuRes = await handleRequest(
      new Request("https://kinarasa.antechan.tech/menu.json?available=1"),
      env
    );
    const menuData = await menuRes.json();
    assert.equal(menuData.menu_source, "google_sheets");
    assert.equal(menuData.items.length, 1);
    assert.equal(menuData.items[0].price, 19000);
    assert.ok(capturedCalls[0].url.includes("secret=top-secret-test"));

    const orderRes = await handleRequest(
      new Request("https://kinarasa.antechan.tech/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer_name: "Ayu",
          customer_wa: "085712345678",
          items: [{ slug: "cwie-mie-original", qty: 2 }],
        }),
      }),
      env
    );
    assert.equal(orderRes.status, 201);
    const orderPayload = await orderRes.json();
    assert.equal(orderPayload.persisted_to, "google_sheets");
    assert.equal(orderPayload.order.subtotal, 38000);

    const postBody = JSON.parse(capturedCalls[1].body);
    assert.equal(postBody.secret, "top-secret-test");
    assert.equal(postBody.order.customer_wa, "6285712345678");
  } finally {
    globalThis.fetch = originalFetch;
    clearMenuCache();
  }
});

test("Real HTTP server serves SSR pages and accepts POST /api/orders over loopback TCP", async () => {
  const { createServer } = await import("node:http");
  const serverOrders = [];
  const srv = createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host}`);
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
    const webReq = new Request(url.toString(), {
      method: req.method,
      headers: req.headers,
      body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
    });
    const webRes = await handleRequest(
      webReq,
      {},
      {
        loadSandboxOrders: async () => serverOrders,
        saveSandboxOrder: async (o) => {
          serverOrders.unshift(o);
        },
        updateSandboxOrderStatus: async (code, status) => {
          const hit = serverOrders.find((o) => o.order_code === code);
          if (!hit) return null;
          hit.status = status;
          return hit;
        },
      }
    );
    const headers = {};
    webRes.headers.forEach((v, k) => {
      headers[k] = v;
    });
    res.writeHead(webRes.status, headers);
    res.end(Buffer.from(await webRes.arrayBuffer()));
  });

  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const { port } = srv.address();
  try {
    const postRes = await fetch(`http://127.0.0.1:${port}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_name: "Raka Pratama",
        customer_wa: "0812-3456-7890",
        fulfillment: "delivery",
        address: "Jl. Soekarno Hatta No. 12, Malang",
        payment_method: "manual_qris",
        note: "kuah pisah",
        source: "ai",
        items: [
          { slug: "cwie-mie-original", qty: 1, options: ["pedas-mantap", "pangsit-goreng"] },
          { slug: "es-kopi-susu-kinarasa", qty: 1, options: ["large", "less-sugar"] },
        ],
      }),
    });
    assert.equal(postRes.status, 201);
    const data = await postRes.json();
    assert.equal(data.ok, true);
    assert.equal(data.order.subtotal, 44000);
    assert.equal(data.order.customer_wa, "6281234567890");
    assert.equal(serverOrders.length, 1);

    const sheetRes = await fetch(`http://127.0.0.1:${port}/sandbox-orders`);
    assert.equal(sheetRes.status, 200);
    const sheetHtml = await sheetRes.text();
    assert.ok(sheetHtml.includes(data.order.order_code));
    assert.ok(sheetHtml.includes("Raka Pratama"));
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
});

