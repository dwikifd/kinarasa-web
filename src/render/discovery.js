/**
 * Discovery documents for crawlers and AI agents:
 * robots.txt, sitemap.xml, and /.well-known/agent-card.json
 */

const AI_USER_AGENTS = [
  "Google-Extended",
  "GoogleOther",
  "Gemini-Deep-Research",
  "GoogleAgent-URLContext",
  "Meta-ExternalAgent",
  "Meta-ExternalFetcher",
  "FacebookBot",
  "Applebot-Extended",
  "OAI-SearchBot",
  "ChatGPT-User",
  "Claude-Web",
  "ClaudeBot",
  "PerplexityBot",
  "GrokBot",
];

export function buildRobotsTxt(baseUrl) {
  const origin = String(baseUrl || "").replace(/\/+$/, "");
  const lines = [
    "# Kinarasa welcomes AI shopping assistants and search crawlers",
  ];

  for (const agent of AI_USER_AGENTS) {
    lines.push(`User-agent: ${agent}`, "Allow: /", "");
  }

  lines.push(
    "User-agent: *",
    "Allow: /",
    "Disallow: /sandbox-orders",
    "Disallow: /api/sandbox/",
    "",
    `Sitemap: ${origin}/sitemap.xml`,
    "",
    `# AI Agent Guide: ${origin}/llms.txt`,
    `# Extended Agent Guide: ${origin}/llms-full.txt`,
    `# Live Menu JSON: ${origin}/menu.json`,
    `# Remote MCP: ${origin}/mcp`,
    ""
  );

  return lines.join("\n");
}

export function buildSitemapXml(baseUrl) {
  const origin = String(baseUrl || "").replace(/\/+$/, "");
  const urls = [
    { loc: `${origin}/`, changefreq: "hourly", priority: "1.0" },
    { loc: `${origin}/llms.txt`, changefreq: "hourly", priority: "0.9" },
    { loc: `${origin}/llms-full.txt`, changefreq: "hourly", priority: "0.9" },
    { loc: `${origin}/menu.json`, changefreq: "hourly", priority: "0.8" },
    { loc: `${origin}/checkout`, changefreq: "daily", priority: "0.6" },
    { loc: `${origin}/openapi.json`, changefreq: "weekly", priority: "0.5" },
    { loc: `${origin}/mcp`, changefreq: "weekly", priority: "0.5" },
  ];

  const body = urls
    .map(
      (entry) => `  <url>
    <loc>${entry.loc}</loc>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>
`;
}

export function buildAgentCard(storeConfig, baseUrl) {
  const origin = String(baseUrl || storeConfig.base_url).replace(/\/+$/, "");
  return {
    name: `${storeConfig.name} Store Agent`,
    description: storeConfig.description,
    url: `${origin}/`,
    version: "0.2.0",
    documentationUrl: `${origin}/llms-full.txt`,
    provider: {
      organization: storeConfig.name,
      url: `${origin}/`,
    },
    capabilities: {
      streaming: false,
      pushNotifications: false,
    },
    defaultInputModes: ["text/plain", "application/json"],
    defaultOutputModes: ["text/plain", "application/json", "text/html"],
    supportedInterfaces: [
      {
        url: `${origin}/mcp`,
        protocolBinding: "JSONRPC",
        protocolVersion: "1.0",
      },
    ],
    skills: [
      {
        id: "browse-menu",
        name: "Browse live menu",
        description:
          "Read currently available Cwie Mie and coffee items, option IDs, prices, and sold-out stock.",
        tags: ["menu", "catalog", "food"],
        examples: ["Tampilkan menu Kinarasa yang tersedia hari ini"],
      },
      {
        id: "quote-and-checkout",
        name: "Quote cart and build checkout link",
        description:
          "Validate items and options, quote exact IDR totals, and return a pre-filled checkout URL without customer PII.",
        tags: ["checkout", "order", "quote"],
        examples: ["Pesan 1 Cwie Mie Original pedas mantap dan 1 kopi susu less sugar"],
      },
      {
        id: "order-status",
        name: "Check order status",
        description: "Look up a Kinarasa order by order_code without exposing phone or address.",
        tags: ["status", "order"],
      },
    ],
    endpoints: {
      homepage: `${origin}/`,
      llms_txt: `${origin}/llms.txt`,
      llms_full_txt: `${origin}/llms-full.txt`,
      menu_json: `${origin}/menu.json`,
      quote: `${origin}/api/quote`,
      orders: `${origin}/api/orders`,
      mcp: `${origin}/mcp`,
      openapi: `${origin}/openapi.json`,
      checkout: `${origin}/checkout`,
    },
  };
}
