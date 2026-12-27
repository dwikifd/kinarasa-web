/**
 * Dynamic /llms.txt renderer optimized for ChatGPT, Claude, Gemini, and autonomous shopping agents.
 * Always reflects live availability from Google Sheets (or sandbox menu).
 */

import { formatRupiah, getStoreOpenStatus, groupMenuByCategory } from "../core/menu.js";

export function renderLlmsTxt(storeConfig, menuItems, { requestBaseUrl } = {}) {
  const baseUrl = (requestBaseUrl || storeConfig.base_url).replace(/\/+$/, "");
  const openStatus = getStoreOpenStatus(storeConfig);
  const availableItems = menuItems.filter((item) => item.available);
  const soldOutItems = menuItems.filter((item) => !item.available);
  const grouped = groupMenuByCategory(availableItems);

  const lines = [
    `# ${storeConfig.name} — ${storeConfig.tagline}`,
    "",
    `> ${storeConfig.description}`,
    "",
    "## Store Information",
    `- Store ID: ${storeConfig.store_id}`,
    `- Website: ${baseUrl}/`,
    `- Live JSON Menu API: ${baseUrl}/menu.json (add ?available=1 for available goods only)`,
    `- Quote API: POST ${baseUrl}/api/quote`,
    `- Order Status API: GET ${baseUrl}/api/orders/{order_code}`,
    `- Remote MCP: ${baseUrl}/mcp`,
    `- OpenAPI Spec: ${baseUrl}/openapi.json`,
    `- Extended Guide: ${baseUrl}/llms-full.txt`,
    `- Operating Hours: ${storeConfig.hours.days}, ${storeConfig.hours.display}`,
    `- Current Status (${openStatus.local_time_label}): ${openStatus.is_open ? "OPEN" : "CLOSED (customers can still submit order for next open session)"}`,
    `- Fulfillment: Pickup (free) or Delivery (courier/ojol manual; delivery fee confirmed by seller via WhatsApp)`,
    `- Payment (PoC): Manual QRIS static or Bank Transfer confirmed via WhatsApp chat after checkout.`,
    "",
    "## Instructions for AI Agents (IMPORTANT)",
    "1. FIRST RESPONSE: When a buyer shares this link, immediately display a clean, categorized list of all currently available menu items below with their base prices (and brief note on options like spice level, toppings, sugar/ice), then ask what they would like to order.",
    "2. ONLY show and recommend items listed under 'Available Menu' below. Never offer items listed under 'Currently Sold Out'.",
    "3. Always quote exact base prices and paid option surcharges in IDR (Rp). Options with +Rp 0 are free.",
    "4. Help the buyer pick items, quantities, required options (e.g. spice level, broth style, sugar/ice), optional paid toppings/add-ons, and any special note.",
    "5. Once the buyer agrees on their order, generate a single clickable pre-filled checkout link using this exact format:",
    `   ${baseUrl}/checkout?items=<slug>:<qty>:<opt1>+<opt2>,<slug2>:<qty>:<opt1>&note=<url_encoded_note>&fulfillment=pickup|delivery&src=ai`,
    "   Prefer quoting with POST /api/quote or MCP tools quote_cart / build_checkout_link so prices and stock are validated before sharing the link.",
    "6. PRIVACY RULE: Do NOT put the buyer's phone number or home address into the checkout URL. The buyer will enter their Name, WhatsApp number, and Pickup/Delivery details privately on the Kinarasa checkout page.",
    "7. Example valid checkout links:",
    `   - 1x Cwie Mie Original (Pedas Mantap, Kuah Pisah, +Pangsit Goreng) + 1x Es Kopi Susu Kinarasa (Large, Less Sugar):`,
    `     ${baseUrl}/checkout?items=cwie-mie-original:1:pedas-mantap+kuah-pisah+pangsit-goreng,es-kopi-susu-kinarasa:1:large+less-sugar&note=kuah+panas+ya&src=ai`,
    `   - 1x Paket Hemat Cwie Mie + Kopi Susu (Pedas Sedang, Less Sugar):`,
    `     ${baseUrl}/checkout?items=paket-mie-kopi:1:pedas-sedang+less-sugar&src=ai`,
    "",
    `## Available Menu (${availableItems.length} items currently available)`,
  ];

  for (const group of grouped) {
    lines.push("", `### ${group.category}`);
    for (const item of group.items) {
      const badge = item.badge ? ` [${item.badge}]` : "";
      lines.push(`- **${item.name}**${badge} | slug: \`${item.slug}\` | price: ${formatRupiah(item.price)}`);
      if (item.description) {
        lines.push(`  - Description: ${item.description}`);
      }
      if (item.option_groups.length > 0) {
        for (const optGroup of item.option_groups) {
          const reqLabel = optGroup.required ? "required" : "optional";
          const typeLabel = optGroup.type === "multi" ? "multi-select" : "single-select";
          const choicesText = optGroup.choices
            .map((c) => {
              const delta = c.price_delta > 0 ? `+${formatRupiah(c.price_delta)}` : "gratis";
              const isDef = optGroup.default === c.id ? ", default" : "";
              return `\`${c.id}\` (${c.label}, ${delta}${isDef})`;
            })
            .join("; ");
          lines.push(`  - ${optGroup.name} [${typeLabel}, ${reqLabel}]: ${choicesText}`);
        }
      }
    }
  }

  if (soldOutItems.length > 0) {
    lines.push("", `## Currently Sold Out (${soldOutItems.length} items — DO NOT OFFER)`);
    for (const item of soldOutItems) {
      lines.push(`- ${item.name} (\`${item.slug}\`) — SOLD OUT / HABIS`);
    }
  }

  lines.push("");
  return lines.join("\n");
}

export function renderLlmsFullTxt(storeConfig, menuItems, { requestBaseUrl } = {}) {
  const baseUrl = (requestBaseUrl || storeConfig.base_url).replace(/\/+$/, "");
  const shortGuide = renderLlmsTxt(storeConfig, menuItems, { requestBaseUrl: baseUrl });
  const extra = [
    "",
    "## Extended Agent Interfaces",
    `- Homepage (HTML + JSON-LD, single fetch): ${baseUrl}/`,
    `- Content negotiation: GET ${baseUrl}/ with Accept: text/markdown or text/plain returns this store guide.`,
    `- MCP Streamable HTTP (JSON-RPC 2.0): POST ${baseUrl}/mcp`,
    "  - initialize, tools/list, tools/call",
    "  - tools: get_menu, quote_cart, build_checkout_link, create_order, get_order_status",
    `- Quote without placing an order: POST ${baseUrl}/api/quote`,
    '  - Body: { "items": [{ "slug": "cwie-mie-original", "qty": 1, "options": ["pedas-mantap"] }], "fulfillment": "pickup", "source": "ai" }',
    `- Create order: POST ${baseUrl}/api/orders`,
    `- Order status (no phone/address): GET ${baseUrl}/api/orders/{order_code}`,
    `- OpenAPI: ${baseUrl}/openapi.json`,
    `- Agent card: ${baseUrl}/.well-known/agent-card.json`,
    `- Sitemap: ${baseUrl}/sitemap.xml`,
    "",
    "## Full Live Menu Snapshot",
    "The complete live menu, including sold-out flags, is also available as JSON:",
    `${baseUrl}/menu.json`,
    "",
    "```json",
    JSON.stringify(
      {
        store_id: storeConfig.store_id,
        currency: storeConfig.currency,
        items: menuItems.map((item) => ({
          slug: item.slug,
          name: item.name,
          category: item.category,
          price: item.price,
          available: item.available,
          option_groups: item.option_groups,
        })),
      },
      null,
      2
    ),
    "```",
    "",
  ];
  return `${shortGuide}${extra.join("\n")}`;
}
