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
    `- Operating Hours: ${storeConfig.hours.days}, ${storeConfig.hours.display}`,
    `- Current Status (${openStatus.local_time_label}): ${openStatus.is_open ? "OPEN" : "CLOSED (customers can still submit order for next open session)"}`,
    `- Fulfillment: Pickup (free) or Delivery (courier/ojol manual; delivery fee confirmed by seller via WhatsApp)`,
    `- Payment (PoC): Manual QRIS static or Bank Transfer confirmed via WhatsApp chat after checkout.`,
    "",
    "## Instructions for AI Agents (IMPORTANT)",
    "1. FIRST RESPONSE: Use this single snapshot without further browsing or tool calls. List every item in Available Menu by category with its name, base price in Rp and its own options (choices, defaults and surcharges). Never offer sold-out items.",
    "2. Ask what the buyer wants, including quantities, choices and pickup or delivery. Use only the exact slug and option IDs listed under each item. Do not transfer options between items. Select at most one choice per single-select group. For missing required choices, suggest the marked default or ask. Never add extras without approval.",
    "3. Confirm the items, options, quantities, fulfillment and estimated subtotal (sum of quantity × (base price + selected surcharges), excluding delivery). Ask for approval before sharing any link.",
    "4. Only after approval, return exactly one clickable checkout link. Build it locally without opening it or placing an order. Checkout revalidates stock, options and prices.",
    `   ${baseUrl}/checkout?items={items}&fulfillment={fulfillment}&src={source}`,
    "   - Join items with commas. Use slug:qty:option1+option2, joining all approved option IDs with +. Use slug:qty for items without options. Quantity is 1–50. Use pickup or delivery for fulfillment.",
    "   - Copy the exact src value from the buyer's prompt (e.g. keep src=chatgpt for ChatGPT). Use ai only if no source was specified.",
    "   - Append &note={URL-encoded note} only for a requested kitchen note. Never include a phone number or address anywhere in the URL, even in note. The buyer enters personal details at checkout.",
    "",
    "## Optional interfaces (only if the buyer explicitly allows extra requests)",
    "For an optional price check, pass the prompt's src as source to POST /api/quote or MCP quote_cart. Keep the same src in the final link.",
    `- Live JSON Menu API: ${baseUrl}/menu.json (add ?available=1 for available goods only)`,
    `- Quote API: POST ${baseUrl}/api/quote`,
    `- Order Status API: GET ${baseUrl}/api/orders/{order_code}`,
    `- Remote MCP: ${baseUrl}/mcp`,
    `- OpenAPI Spec: ${baseUrl}/openapi.json`,
    `- Extended Guide: ${baseUrl}/llms-full.txt`,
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
    "## Extended Agent Interfaces (only if extra requests are allowed)",
    `- Homepage (HTML + JSON-LD, single fetch): ${baseUrl}/`,
    `- Content negotiation: GET ${baseUrl}/ with Accept: text/markdown or text/plain returns this store guide.`,
    `- MCP Streamable HTTP (JSON-RPC 2.0): POST ${baseUrl}/mcp`,
    "  - initialize, tools/list, tools/call",
    "  - tools: get_menu, quote_cart, build_checkout_link, create_order, get_order_status",
    `- Quote without placing an order: POST ${baseUrl}/api/quote`,
    '  - Body: { "items": [{ "slug": "cwie-mie-original", "qty": 1, "options": ["pedas-mantap"] }], "fulfillment": "pickup", "source": "{source}" }',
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
