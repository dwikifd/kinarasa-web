import test from "node:test";
import assert from "node:assert/strict";

import { readFile } from "node:fs/promises";

import { SAMPLE_MENU } from "../src/data/sample-menu.js";
import { normalizeMenuList } from "../src/core/menu.js";
import { buildAiShoppingPrompt, buildCheckoutUrl } from "../src/core/checkout-url.js";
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
  assert.ok(homeHtml.includes("https://kinarasa.antechan.tech/llms.txt"));
  assert.ok(homeHtml.includes("Pesan lewat AI"));
  assert.ok(homeHtml.includes("OrderAction"));
  assert.ok(homeHtml.includes('href="/llms.txt"'));
  assert.ok(homeHtml.includes("cwie-mie-original"));
  assert.ok(homeHtml.includes("pedas-mantap"));
  assert.ok(!homeHtml.toLowerCase().includes("budget"));

  // AI picker modal + homepage quick actions
  const chatgptPrompt = buildAiShoppingPrompt("https://kinarasa.antechan.tech", "chatgpt");
  const geminiPrompt = buildAiShoppingPrompt("https://kinarasa.antechan.tech", "gemini");
  const metaPrompt = buildAiShoppingPrompt("https://kinarasa.antechan.tech", "meta");
  const claudePrompt = buildAiShoppingPrompt("https://kinarasa.antechan.tech", "claude");
  const perplexityPrompt = buildAiShoppingPrompt("https://kinarasa.antechan.tech", "perplexity");
  assert.ok(homeHtml.includes('id="open-ai-modal"'));
  assert.ok(homeHtml.includes('id="hero-ai-btn"'));
  assert.match(homeHtml, /id="hero-ai-btn"[^>]*>Pesan via AI</);
  assert.ok(!homeHtml.includes("Coba Pesan via ChatGPT"));
  assert.ok(homeHtml.includes('id="ai-picker"'));
  assert.ok(homeHtml.includes('data-ai-id="chatgpt"'));
  assert.ok(homeHtml.includes('data-ai-id="gemini"'));
  assert.ok(homeHtml.includes('data-ai-id="meta"'));
  assert.ok(homeHtml.includes('data-ai-id="claude"'));
  assert.ok(homeHtml.includes('data-ai-id="perplexity"'));
  assert.ok(homeHtml.includes("ChatGPT"));
  assert.ok(homeHtml.includes("Gemini"));
  assert.ok(homeHtml.includes("Muse (Meta AI)"));
  assert.ok(homeHtml.includes("Claude"));
  assert.ok(homeHtml.includes("Perplexity"));
  assert.ok(homeHtml.includes(`https://chatgpt.com/?q=${encodeURIComponent(chatgptPrompt)}`));
  assert.ok(homeHtml.includes("https://gemini.google.com/app"));
  assert.ok(homeHtml.includes("https://www.meta.ai/"));
  assert.ok(homeHtml.includes(`https://claude.ai/new?q=${encodeURIComponent(claudePrompt)}`));
  assert.ok(homeHtml.includes(`https://www.perplexity.ai/search?q=${encodeURIComponent(perplexityPrompt)}`));
  assert.ok(homeHtml.includes("src=chatgpt"));
  assert.ok(homeHtml.includes(geminiPrompt));
  assert.ok(homeHtml.includes(metaPrompt));
  assert.ok(homeHtml.includes(claudePrompt));
  assert.ok(homeHtml.includes(perplexityPrompt));
  assert.ok(homeHtml.includes('id="launch-ai-btn"'));
  assert.ok(homeHtml.includes("Buka di ChatGPT"));
  assert.ok(homeHtml.includes('id="copy-prompt-btn"'));
  assert.ok(homeHtml.includes("Salin Prompt"));
  assert.ok(homeHtml.includes("Salin prompt"));
  assert.ok(homeHtml.includes('data-ai-copy="meta"'));
  assert.ok(homeHtml.includes('data-ai-open="https://www.meta.ai/"'));
  assert.ok(homeHtml.includes("Simulasikan Link dari AI"));

  const appJs = await readFile(new URL("../public/app.js", import.meta.url), "utf8");
  assert.ok(appJs.includes("data-ai-id"));
  assert.ok(appJs.includes("Buka di "));
  assert.ok(appJs.includes("Prompt tersalin!"));
  assert.ok(appJs.includes("launch-ai-btn"));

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
  assert.ok(robotsTxt.includes("User-agent: Google-Extended"));
  assert.ok(robotsTxt.includes("User-agent: Meta-ExternalFetcher"));
  assert.ok(robotsTxt.includes("Sitemap: https://kinarasa.antechan.tech/sitemap.xml"));
  assert.ok(robotsTxt.includes("/mcp"));

  // openapi.json
  const apiSpecRes = await handleRequest(new Request("https://kinarasa.antechan.tech/openapi.json"));
  assert.equal(apiSpecRes.status, 200);
  const spec = await apiSpecRes.json();
  assert.equal(spec.openapi, "3.1.0");
  assert.ok(spec.paths["/api/orders"].post);
  assert.ok(spec.paths["/api/quote"].post);
  assert.ok(spec.paths["/api/orders/{order_code}"].get);
});

test("HEAD on GET routes returns 200 with empty body and matching content-type", async () => {
  clearMenuCache();
  const paths = [
    "/",
    "/llms.txt",
    "/llms-full.txt",
    "/menu.json",
    "/api/menu",
    "/openapi.json",
    "/checkout",
    "/robots.txt",
    "/sitemap.xml",
    "/.well-known/agent-card.json",
    "/api/health",
  ];

  for (const path of paths) {
    const getRes = await handleRequest(new Request(`https://kinarasa.antechan.tech${path}`));
    const headRes = await handleRequest(
      new Request(`https://kinarasa.antechan.tech${path}`, { method: "HEAD" })
    );
    assert.equal(getRes.status, 200, `GET ${path}`);
    assert.equal(headRes.status, 200, `HEAD ${path}`);
    assert.equal(headRes.headers.get("Content-Type"), getRes.headers.get("Content-Type"));
    assert.equal(await headRes.text(), "");
    assert.ok(Number(headRes.headers.get("Content-Length")) > 0, `HEAD ${path} content-length`);
  }
});

test("GET / negotiates llms.txt when Accept prefers text/markdown or text/plain", async () => {
  clearMenuCache();

  const htmlRes = await handleRequest(
    new Request("https://kinarasa.antechan.tech/", {
      headers: { Accept: "text/html,application/xhtml+xml,*/*;q=0.8" },
    })
  );
  assert.equal(htmlRes.status, 200);
  assert.match(htmlRes.headers.get("Content-Type"), /text\/html/);
  assert.equal(htmlRes.headers.get("Vary"), "Accept");

  const mdRes = await handleRequest(
    new Request("https://kinarasa.antechan.tech/", {
      headers: { Accept: "text/markdown" },
    })
  );
  assert.equal(mdRes.status, 200);
  assert.match(mdRes.headers.get("Content-Type"), /text\/markdown/);
  assert.equal(mdRes.headers.get("Vary"), "Accept");
  const mdBody = await mdRes.text();
  assert.ok(mdBody.includes("FIRST RESPONSE"));
  assert.ok(mdBody.includes("cwie-mie-original"));

  const plainRes = await handleRequest(
    new Request("https://kinarasa.antechan.tech/", {
      headers: { Accept: "text/plain" },
    })
  );
  assert.match(plainRes.headers.get("Content-Type"), /text\/plain/);
  assert.ok((await plainRes.text()).includes("Available Menu"));
});

test("discovery files, JSON-LD OrderAction, quote API, and sanitized order status", async () => {
  clearMenuCache();

  const fullRes = await handleRequest(new Request("https://kinarasa.antechan.tech/llms-full.txt"));
  assert.equal(fullRes.status, 200);
  const fullTxt = await fullRes.text();
  assert.ok(fullTxt.includes("/mcp"));
  assert.ok(fullTxt.includes("/api/quote"));
  assert.ok(fullTxt.includes("/api/orders"));
  assert.ok(fullTxt.includes("cwie-mie-original"));

  const sitemapRes = await handleRequest(new Request("https://kinarasa.antechan.tech/sitemap.xml"));
  assert.equal(sitemapRes.status, 200);
  const sitemapXml = await sitemapRes.text();
  assert.ok(sitemapXml.includes("https://kinarasa.antechan.tech/llms.txt"));
  assert.ok(sitemapXml.includes("https://kinarasa.antechan.tech/mcp"));

  const cardRes = await handleRequest(
    new Request("https://kinarasa.antechan.tech/.well-known/agent-card.json")
  );
  assert.equal(cardRes.status, 200);
  const card = await cardRes.json();
  assert.equal(card.name.includes("Kinarasa"), true);
  assert.ok(Array.isArray(card.skills) && card.skills.length > 0);

  const homeHtml = await (
    await handleRequest(new Request("https://kinarasa.antechan.tech/"))
  ).text();
  assert.ok(homeHtml.includes('"@type":"OrderAction"') || homeHtml.includes('"@type": "OrderAction"'));
  assert.ok(homeHtml.includes("/checkout?items="));
  assert.ok(homeHtml.includes("MenuItem"));

  const badQuote = await handleRequest(
    new Request("https://kinarasa.antechan.tech/api/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: [{ slug: "cwie-mie-keju-pedas", qty: 1 }] }),
    })
  );
  assert.equal(badQuote.status, 400);

  const quoteRes = await handleRequest(
    new Request("https://kinarasa.antechan.tech/api/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [
          { slug: "cwie-mie-original", qty: 1, options: ["pedas-mantap", "pangsit-goreng"] },
          { slug: "es-kopi-susu-kinarasa", qty: 1, options: ["less-sugar"] },
        ],
        fulfillment: "delivery",
        source: "gemini",
        note: "kuah pisah",
      }),
    })
  );
  assert.equal(quoteRes.status, 200);
  const quote = await quoteRes.json();
  assert.equal(quote.ok, true);
  assert.equal(quote.subtotal, 40000);
  assert.ok(quote.checkout_url.includes("/checkout?"));
  assert.ok(quote.checkout_url.includes("src=gemini"));
  assert.ok(quote.checkout_url.includes("fulfillment=delivery"));
  assert.ok(!quote.checkout_url.includes("0812"));

  const createdRes = await handleRequest(
    new Request("https://kinarasa.antechan.tech/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_name: "Sinta",
        customer_wa: "081298761111",
        fulfillment: "pickup",
        items: [{ slug: "americano", qty: 1, options: ["hot"] }],
        source: "mcp",
      }),
    })
  );
  assert.equal(createdRes.status, 201);
  const created = await createdRes.json();

  const statusRes = await handleRequest(
    new Request(`https://kinarasa.antechan.tech/api/orders/${created.order.order_code}`)
  );
  assert.equal(statusRes.status, 200);
  const statusPayload = await statusRes.json();
  assert.equal(statusPayload.ok, true);
  assert.equal(statusPayload.order.order_code, created.order.order_code);
  assert.equal(statusPayload.order.status, "Menunggu bayar");
  assert.equal(statusPayload.order.customer_wa, undefined);
  assert.equal(statusPayload.order.address, undefined);
  assert.ok(!JSON.stringify(statusPayload).includes("6281298761111"));
});

test("MCP initialize, tools/list, tools/call, and CORS preflight", async () => {
  clearMenuCache();

  const preflight = await handleRequest(
    new Request("https://kinarasa.antechan.tech/mcp", { method: "OPTIONS" })
  );
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), "*");

  const initRes = await handleRequest(
    new Request("https://kinarasa.antechan.tech/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-11-25",
          capabilities: {},
          clientInfo: { name: "test-client", version: "1.0.0" },
        },
      }),
    })
  );
  assert.equal(initRes.status, 200);
  const initPayload = await initRes.json();
  assert.equal(initPayload.result.serverInfo.name, "kinarasa-mcp");
  assert.ok(initPayload.result.capabilities.tools);

  const initializedNote = await handleRequest(
    new Request("https://kinarasa.antechan.tech/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    })
  );
  assert.equal(initializedNote.status, 202);

  const listRes = await handleRequest(
    new Request("https://kinarasa.antechan.tech/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
    })
  );
  const listPayload = await listRes.json();
  const toolNames = listPayload.result.tools.map((tool) => tool.name);
  assert.deepEqual(toolNames, [
    "get_menu",
    "quote_cart",
    "build_checkout_link",
    "create_order",
    "get_order_status",
  ]);

  const menuCall = await handleRequest(
    new Request("https://kinarasa.antechan.tech/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "get_menu", arguments: { available_only: true } },
      }),
    })
  );
  const menuPayload = await menuCall.json();
  assert.equal(menuPayload.result.isError, false);
  assert.equal(menuPayload.result.structuredContent.items.length, 11);

  const quoteCall = await handleRequest(
    new Request("https://kinarasa.antechan.tech/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: {
          name: "quote_cart",
          arguments: {
            items: [{ slug: "paket-mie-kopi", qty: 1, options: ["pedas-sedang", "less-sugar"] }],
            fulfillment: "pickup",
          },
        },
      }),
    })
  );
  const quotePayload = await quoteCall.json();
  assert.equal(quotePayload.result.structuredContent.ok, true);
  assert.ok(quotePayload.result.structuredContent.checkout_url.includes("src=mcp"));

  const linkCall = await handleRequest(
    new Request("https://kinarasa.antechan.tech/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: {
          name: "build_checkout_link",
          arguments: {
            items: [{ slug: "cwie-mie-original", qty: 2, options: ["pedas-mantap"] }],
          },
        },
      }),
    })
  );
  const linkPayload = await linkCall.json();
  assert.equal(linkPayload.result.structuredContent.ok, true);
  assert.ok(linkPayload.result.structuredContent.checkout_url.includes("cwie-mie-original:2"));

  const createCall = await handleRequest(
    new Request("https://kinarasa.antechan.tech/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 6,
        method: "tools/call",
        params: {
          name: "create_order",
          arguments: {
            customer_name: "Raka",
            customer_wa: "081234567890",
            items: [{ slug: "pangsit-goreng-porsi", qty: 1 }],
          },
        },
      }),
    })
  );
  const createPayload = await createCall.json();
  assert.equal(createPayload.result.structuredContent.ok, true);
  assert.ok(createPayload.result.structuredContent.order_code.startsWith("KNR-"));
  assert.ok(createPayload.result.structuredContent.wa_url.startsWith("https://wa.me/"));

  const statusCall = await handleRequest(
    new Request("https://kinarasa.antechan.tech/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 7,
        method: "tools/call",
        params: {
          name: "get_order_status",
          arguments: { order_code: createPayload.result.structuredContent.order_code },
        },
      }),
    })
  );
  const statusPayload = await statusCall.json();
  assert.equal(statusPayload.result.structuredContent.ok, true);
  assert.equal(statusPayload.result.structuredContent.order.customer_wa, undefined);
});

test("one-fetch guide scopes choices and defaults to each available item", async () => {
  clearMenuCache();
  const res = await handleRequest(new Request("https://shop.test/llms.txt"));
  const guide = await res.text();
  assert.match(guide, /single snapshot without further browsing or tool calls/i);
  assert.match(guide, /only after approval, return exactly one clickable checkout link/i);
  assert.match(guide, /src value from the buyer's prompt/i);
  assert.match(guide, /never include a phone number or address/i);
  assert.doesNotMatch(guide, /src=ai|prefer quoting/i);
  const [instructions, optional] = guide.split("only if the buyer explicitly allows extra requests");
  assert.doesNotMatch(instructions, /\/api\/quote|quote_cart|build_checkout_link/);
  assert.match(optional, /POST \/api\/quote or MCP quote_cart/);

  const available = guide.split("## Available Menu")[1].split("## Currently Sold Out")[0];
  assert.doesNotMatch(available, /cwie-mie-keju-pedas/);
  const entries = available.split("\n- **");
  for (const slug of ["cwie-mie-bakso", "cwie-mie-jamur"]) {
    const noodles = entries.find((entry) => entry.includes(`slug: \`${slug}\``));
    assert.match(noodles, /`pedas-sedang` \(Pedas Sedang, gratis, default\)/);
    assert.match(noodles, /`kuah-pisah` \(Kuah Pisah, gratis, default\)/);
    assert.match(noodles, /`extra-pedas` .*?\+Rp 2\.000/);
  }
  const coffee = entries.find((entry) => entry.includes("slug: `americano`"));
  assert.match(coffee, /`iced` \(Iced \(Dingin\), gratis, default\)/);
  assert.match(coffee, /`reguler` \(Reguler \(12oz\), gratis, default\)/);
  assert.match(coffee, /`normal-sugar` \(Normal Sugar, gratis, default\)/);
  assert.match(coffee, /`no-sugar` \(No Sugar, gratis\)/);
  assert.doesNotMatch(coffee, /normal-ice|less-ice|oat-milk/);
});

test("picker prompts and the one-fetch URL template prefill a revalidated pickup cart", async () => {
  clearMenuCache();
  const base = "https://shop.test";
  const home = await (await handleRequest(new Request(base))).text();
  assert.match(home, /id="simulate-ai-link"[^>]*src=chatgpt"/);
  const items = [
    { slug: "cwie-mie-bakso", qty: 1, options: ["pedas-sedang", "kuah-pisah"] },
    { slug: "cwie-mie-jamur", qty: 1, options: ["pedas-sedang", "kuah-pisah"] },
    { slug: "americano", qty: 1, options: ["iced", "reguler", "no-sugar"] },
  ];

  const defaults = quoteOrder(items.map(({ slug }) => ({ slug, qty: 1 })), LIVE_MENU);
  assert.deepEqual(defaults.items.map((item) => item.option_ids), [
    ["pedas-sedang", "kuah-pisah"],
    ["pedas-sedang", "kuah-pisah"],
    ["iced", "reguler", "normal-sugar"],
  ]);

  const picker = new Map(
    [...home.matchAll(/data-ai-id="([^"]+)"[^>]*data-ai-prompt="([^"]+)"/g)]
      .map(([, id, prompt]) => [id, prompt])
  );
  for (const provider of ["chatgpt", "gemini", "meta", "claude", "perplexity"]) {
    const prompt = picker.get(provider);
    assert.equal(prompt, buildAiShoppingPrompt(base, provider));
    assert.match(prompt, /tanpa browsing tambahan/);
    const [, guideUrl] = prompt.match(/(https:\/\/\S+\/llms\.txt)/);
    const [, source] = prompt.match(/src=(\w+)/);
    assert.equal(source, provider);

    // Fill the template from the one guide response, without calling quote or MCP.
    const guide = await (await handleRequest(new Request(guideUrl))).text();
    const [template] = guide.match(/https:\/\/\S+\/checkout\?\S+/);
    const link = template
      .replace("{items}", serializeCheckoutItemsParam(items))
      .replace("{fulfillment}", "pickup")
      .replace("{source}", source);
    assert.equal(link, buildCheckoutUrl({ baseUrl: base, items, fulfillment: "pickup", source }));
    assert.deepEqual([...new URL(link).searchParams.keys()], ["items", "fulfillment", "src"]);

    const checkout = await handleRequest(new Request(link));
    assert.equal(checkout.status, 200);
    const html = await checkout.text();
    const [, json] = html.match(/id="kinarasa-checkout-bootstrap"[^>]*>(.*?)<\/script>/);
    const data = JSON.parse(json);
    assert.equal(data.source, provider);
    assert.equal(data.initialFulfillment, "pickup");
    assert.equal(data.initialNote, "");
    assert.deepEqual(
      data.initialItems.map(({ slug, qty, option_ids }) => ({ slug, qty, options: option_ids })),
      items
    );
    assert.match(html, /id="checkout-subtotal">Rp 61\.000</);
    assert.doesNotMatch(html, /Beberapa item disesuaikan/);
  }
});

test("checkout supports fulfillment prefill and AI source banner", async () => {
  clearMenuCache();
  const checkoutRes = await handleRequest(
    new Request(
      "https://kinarasa.antechan.tech/checkout?items=cwie-mie-original:1:pedas-mantap&fulfillment=delivery&src=gemini"
    )
  );
  assert.equal(checkoutRes.status, 200);
  const html = await checkoutRes.text();
  assert.ok(html.includes('id="ai-checkout-banner"'));
  assert.ok(html.includes("Gemini"));
  assert.ok(html.includes("Nama"));
  assert.ok(html.includes("WhatsApp"));
  assert.match(html, /name="fulfillment" value="delivery" checked/);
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

