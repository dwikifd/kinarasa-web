/**
 * SSR soft-pastel storefront renderer for Kinarasa (/).
 * Renders full live menu, prices, options, availability badges, JSON-LD (schema.org/Menu),
 * and an AI-agent reference section directly in the initial HTML so ChatGPT/Claude/Gemini
 * read 100% accurate available goods on a single URL fetch without running JS.
 */

import { formatRupiah, getStoreOpenStatus, groupMenuByCategory } from "../core/menu.js";
import { buildAiShoppingPrompt } from "../core/checkout-url.js";
import { escapeHtml, safeJsonForScript } from "./escape.js";

function buildJsonLd(storeConfig, menuItems, baseUrl) {
  const grouped = groupMenuByCategory(menuItems);
  const checkoutTemplate = `${baseUrl}/checkout?items={slug}:{qty}:{opt1}+{opt2}&note={note}&fulfillment={fulfillment}&src=ai`;
  return {
    "@context": "https://schema.org",
    "@type": "Restaurant",
    name: storeConfig.name,
    description: storeConfig.description,
    url: `${baseUrl}/`,
    servesCuisine: ["Indonesian", "Cwie Mie", "Coffee"],
    priceRange: "Rp 14.000 - Rp 35.000",
    openingHours: `Mo-Su ${String(storeConfig.hours.open_hour).padStart(2, "0")}:00-${String(storeConfig.hours.close_hour).padStart(2, "0")}:00`,
    potentialAction: {
      "@type": "OrderAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: checkoutTemplate,
        actionPlatform: [
          "http://schema.org/DesktopWebPlatform",
          "http://schema.org/MobileWebPlatform",
        ],
      },
      deliveryMethod: [
        "http://purl.org/goodrelations/v1#DeliveryModePickUp",
        "http://purl.org/goodrelations/v1#DeliveryModeOwnFleet",
      ],
    },
    hasMenu: {
      "@type": "Menu",
      name: `Menu ${storeConfig.name}`,
      url: `${baseUrl}/menu.json`,
      hasMenuSection: grouped.map((section) => ({
        "@type": "MenuSection",
        name: section.category,
        hasMenuItem: section.items.map((item) => ({
          "@type": "MenuItem",
          identifier: item.slug,
          sku: item.slug,
          name: item.name,
          description: item.description,
          image: item.image_url.startsWith("http") ? item.image_url : `${baseUrl}${item.image_url}`,
          offers: {
            "@type": "Offer",
            priceCurrency: "IDR",
            price: item.price,
            availability: item.available
              ? "https://schema.org/InStock"
              : "https://schema.org/OutOfStock",
            url: `${baseUrl}/checkout?items=${encodeURIComponent(item.slug)}:1&src=ai`,
          },
        })),
      })),
    },
  };
}

function summarizeOptions(item) {
  if (!item.option_groups || item.option_groups.length === 0) return "";
  return item.option_groups.map((g) => g.name).join(" · ");
}

export function renderHomePage({ storeConfig, menuResult, requestBaseUrl }) {
  const rawBaseUrl = (requestBaseUrl || storeConfig.base_url).replace(/\/+$/, "");
  const isLocalHost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(rawBaseUrl);
  const baseUrl = isLocalHost ? storeConfig.base_url : rawBaseUrl;
  const menuItems = menuResult.items || [];
  const availableItems = menuItems.filter((item) => item.available);
  const soldOutItems = menuItems.filter((item) => !item.available);
  const openStatus = getStoreOpenStatus(storeConfig);
  const categories = ["Semua", ...Array.from(new Set(menuItems.map((i) => i.category)))];
  const jsonLd = buildJsonLd(storeConfig, menuItems, baseUrl);
  const isSandbox = storeConfig.integrations.storage_mode === "sandbox";

  const chatGptPrompt = buildAiShoppingPrompt(baseUrl, "chatgpt");
  const aiAssistants = [
    {
      id: "chatgpt",
      label: "ChatGPT",
      href: `https://chatgpt.com/?q=${encodeURIComponent(buildAiShoppingPrompt(baseUrl, "chatgpt"))}`,
      prompt: buildAiShoppingPrompt(baseUrl, "chatgpt"),
      copyFirst: false,
    },
    {
      id: "gemini",
      label: "Gemini",
      href: "https://gemini.google.com/app",
      prompt: buildAiShoppingPrompt(baseUrl, "gemini"),
      copyFirst: true,
      copyPrompt: buildAiShoppingPrompt(baseUrl, "gemini"),
    },
    {
      id: "meta",
      label: "Muse (Meta AI)",
      href: "https://www.meta.ai/",
      prompt: buildAiShoppingPrompt(baseUrl, "meta"),
      copyFirst: true,
      copyPrompt: buildAiShoppingPrompt(baseUrl, "meta"),
    },
    {
      id: "claude",
      label: "Claude",
      href: `https://claude.ai/new?q=${encodeURIComponent(buildAiShoppingPrompt(baseUrl, "claude"))}`,
      prompt: buildAiShoppingPrompt(baseUrl, "claude"),
      copyFirst: false,
    },
    {
      id: "perplexity",
      label: "Perplexity",
      href: `https://www.perplexity.ai/search?q=${encodeURIComponent(buildAiShoppingPrompt(baseUrl, "perplexity"))}`,
      prompt: buildAiShoppingPrompt(baseUrl, "perplexity"),
      copyFirst: false,
    },
  ];
  const defaultAssistant = aiAssistants[0];

  const cardsHtml = menuItems
    .map((item) => {
      const optSummary = summarizeOptions(item);
      const statusBadge = item.available
        ? `<span class="pill pill--sage">Tersedia</span>`
        : `<span class="pill pill--rose">Habis hari ini</span>`;
      const highlightBadge = item.badge
        ? `<span class="pill pill--butter">${escapeHtml(item.badge)}</span>`
        : "";

      const actionBtn = item.available
        ? `<button class="btn btn--soft" type="button" data-open-item="${escapeHtml(item.slug)}">+ Pilih Opsi</button>`
        : `<button class="btn btn--disabled" type="button" disabled>Stok Habis</button>`;

      return `
        <article
          class="menu-card${item.available ? "" : " menu-card--soldout"}"
          data-category="${escapeHtml(item.category)}"
          data-available="${item.available ? "true" : "false"}"
          data-slug="${escapeHtml(item.slug)}"
          data-price="${item.price}"
          data-stock="${item.available ? "in_stock" : "sold_out"}"
        >
          <div class="menu-card__media">
            <img
              src="${escapeHtml(item.image_url)}"
              alt="${escapeHtml(item.name)}"
              loading="lazy"
              width="480"
              height="360"
            >
            <div class="menu-card__badges">
              ${statusBadge}
              ${highlightBadge}
            </div>
          </div>

          <div class="menu-card__body">
            <div class="menu-card__meta">
              <span class="menu-card__cat">${escapeHtml(item.category)}</span>
              <span class="menu-card__price">${escapeHtml(formatRupiah(item.price))}</span>
            </div>
            <h3 class="menu-card__title">${escapeHtml(item.name)}</h3>
            <p class="menu-card__desc">${escapeHtml(item.description)}</p>
            ${
              optSummary
                ? `<p class="menu-card__opts">Opsi: ${escapeHtml(optSummary)}</p>`
                : ""
            }
          </div>

          <div class="menu-card__foot">
            <code class="menu-card__slug">${escapeHtml(item.slug)}</code>
            ${actionBtn}
          </div>
        </article>`;
    })
    .join("");

  const agentReferenceRows = availableItems
    .map((item) => {
      const opts = (item.option_groups || [])
        .map((g) => {
          const req = g.required ? "wajib" : "opsional";
          const choices = g.choices
            .map((c) => `${c.id}${c.price_delta > 0 ? ` (+${c.price_delta})` : " (gratis)"}`)
            .join(", ");
          return `${g.name} [${req}]: ${choices}`;
        })
        .join(" | ");
      return `<li data-agent-item="${escapeHtml(item.slug)}" data-available="true" data-price="${item.price}"><strong>${escapeHtml(item.name)}</strong> (<code>${escapeHtml(item.slug)}</code>) — ${escapeHtml(formatRupiah(item.price))} · stok: tersedia${opts ? `. Opsi: ${escapeHtml(opts)}` : ""}</li>`;
    })
    .join("");

  const aiQuickActionsHtml = aiAssistants
    .map((assistant) => {
      if (assistant.href && assistant.copyFirst) {
        return `<a class="ai-quick-btn" href="${escapeHtml(assistant.href)}" target="_blank" rel="noopener noreferrer" data-ai-copy="${escapeHtml(assistant.id)}" data-ai-prompt="${escapeHtml(assistant.copyPrompt || assistant.prompt)}" data-ai-open="${escapeHtml(assistant.href)}">${escapeHtml(assistant.label)}</a>`;
      }
      if (assistant.href) {
        return `<a class="ai-quick-btn" href="${escapeHtml(assistant.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(assistant.label)}</a>`;
      }
      return `<button class="ai-quick-btn" type="button" data-ai-copy="${escapeHtml(assistant.id)}" data-ai-prompt="${escapeHtml(assistant.copyPrompt || assistant.prompt)}">${escapeHtml(assistant.label)}</button>`;
    })
    .join("");

  const aiPickerHtml = aiAssistants
    .map((assistant, idx) => {
      const selected = idx === 0;
      return `<button
              class="ai-picker__option${selected ? " is-selected" : ""}"
              type="button"
              role="radio"
              aria-checked="${selected ? "true" : "false"}"
              data-ai-id="${escapeHtml(assistant.id)}"
              data-ai-label="${escapeHtml(assistant.label)}"
              data-ai-href="${escapeHtml(assistant.href)}"
              data-ai-prompt="${escapeHtml(assistant.prompt)}"
              data-ai-copy-first="${assistant.copyFirst ? "true" : "false"}"
            >
              <strong>${escapeHtml(assistant.label)}</strong>
              <span>${assistant.copyFirst ? "Salin otomatis, lalu tempel" : "Prompt terisi otomatis"}</span>
            </button>`;
    })
    .join("");

  const soldOutListHtml =
    soldOutItems.length > 0
      ? `<p><strong>Sedang habis (jangan ditawarkan):</strong> ${soldOutItems
          .map((i) => `${escapeHtml(i.name)} (<code>${escapeHtml(i.slug)}</code>)`)
          .join(", ")}.</p>`
      : "";

  const categoryButtonsHtml = categories
    .map(
      (cat, idx) =>
        `<button class="chip${idx === 0 ? " is-active" : ""}" type="button" data-category-filter="${escapeHtml(cat)}" aria-pressed="${idx === 0 ? "true" : "false"}">${escapeHtml(cat)}</button>`
    )
    .join("");

  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#FBF7F2">

    <title>${escapeHtml(storeConfig.name)} — ${escapeHtml(storeConfig.tagline)}</title>
    <meta name="description" content="${escapeHtml(storeConfig.description)}">
    <link rel="canonical" href="${escapeHtml(baseUrl)}/">
    <link rel="alternate" type="application/json" title="Kinarasa Live Menu JSON" href="/menu.json">
    <link rel="alternate" type="text/plain" title="Kinarasa AI Agent Guide (llms.txt)" href="/llms.txt">
    <link rel="alternate" type="text/plain" title="Kinarasa Extended AI Guide" href="/llms-full.txt">
    <link rel="sitemap" type="application/xml" href="/sitemap.xml">
    <link rel="icon" type="image/svg+xml" href="/favicon.svg">

    <meta property="og:title" content="${escapeHtml(storeConfig.name)} — ${escapeHtml(storeConfig.tagline)}">
    <meta property="og:description" content="${escapeHtml(storeConfig.description)}">
    <meta property="og:type" content="website">
    <meta property="og:url" content="${escapeHtml(baseUrl)}/">
    <meta property="og:image" content="${escapeHtml(baseUrl)}/assets/cwie-mie.jpg">

    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link
      href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
      rel="stylesheet"
    >

    <link rel="stylesheet" href="/styles.css">
    <script type="application/ld+json">${safeJsonForScript(jsonLd)}</script>
  </head>
  <body>
    <div class="pastel-bg" aria-hidden="true"></div>

    <header class="topbar">
      <div class="container topbar__inner">
        <a class="brand" href="/">
          <span class="brand__mark" aria-hidden="true">K</span>
          <span class="brand__text">
            <strong>${escapeHtml(storeConfig.name)}</strong>
            <small>Cwie Mie &amp; Kopi</small>
          </span>
        </a>

        <nav class="topbar__nav" aria-label="Navigasi utama">
          <a class="topbar__link topbar__link--menu" href="#menu">Menu</a>
          <button class="topbar__link topbar__link--ai" type="button" id="open-ai-modal">Pesan via AI</button>
          ${
            isSandbox
              ? `<a class="topbar__link topbar__link--sandbox" href="/sandbox-orders">Sheet Demo</a>`
              : ""
          }
          <a class="topbar__cart" href="/checkout" id="header-cart-link" aria-label="Buka keranjang checkout">
            <span>Keranjang</span>
            <span class="topbar__badge" id="header-cart-count">0</span>
          </a>
        </nav>
      </div>
    </header>

    <main>
      <section class="hero">
        <div class="container hero__grid">
          <div class="hero__copy">
            <div class="hero__pills">
              <span class="status-pill ${openStatus.is_open ? "status-pill--open" : "status-pill--closed"}">
                <span class="status-dot" aria-hidden="true"></span>
                ${escapeHtml(openStatus.status_text)}
              </span>
              ${
                isSandbox
                  ? `<span class="pill pill--butter">Mode Sandbox PoC</span>`
                  : `<span class="pill pill--sage">Live Google Sheets</span>`
              }
            </div>

            <h1 class="hero__title">
              Cwie mie hangat &amp; kopi susu rumahan —
              <span>gampang dipesan manusia maupun AI.</span>
            </h1>

            <p class="hero__lead">
              Pilih menu langsung di bawah, atau buka ChatGPT, Gemini, Muse, Claude, atau Perplexity supaya AI langsung tampilkan daftar menu tersedia hari ini dan bantu pesan lewat chat.
            </p>

            <div class="hero__actions">
              <a class="btn btn--primary" href="#menu">Lihat Menu (${availableItems.length} Tersedia)</a>
              <button class="btn btn--lilac" type="button" id="hero-ai-btn">Pesan via AI</button>
            </div>

            <div class="ai-quick" aria-label="Pesan lewat AI">
              <p class="ai-quick__label">Pesan lewat AI</p>
              <div class="ai-quick__row">
                ${aiQuickActionsHtml}
                <button class="ai-quick-btn ai-quick-btn--copy" type="button" data-ai-copy="ai" data-ai-prompt="${escapeHtml(buildAiShoppingPrompt(baseUrl, "ai"))}">Salin prompt</button>
              </div>
              <p class="ai-quick__status" id="ai-quick-status" aria-live="polite"></p>
            </div>

            <dl class="hero__facts">
              <div>
                <dt>Pengambilan</dt>
                <dd>Pickup &amp; Delivery (ongkir konfirmasi WA)</dd>
              </div>
              <div>
                <dt>Pembayaran PoC</dt>
                <dd>QRIS statis / transfer · konfirmasi via WA</dd>
              </div>
            </dl>
          </div>

          <div class="hero__visual" aria-label="Foto menu unggulan Kinarasa">
            <figure class="photo-card photo-card--primary">
              <img src="/assets/cwie-mie.jpg" alt="Cwie Mie Original Kinarasa dengan kuah kaldu dan pangsit goreng" width="480" height="360">
              <figcaption>
                <strong>Cwie Mie Original</strong>
                <span>Mulai Rp 18.000</span>
              </figcaption>
            </figure>

            <figure class="photo-card photo-card--secondary">
              <img src="/assets/kopi-susu.jpg" alt="Es Kopi Susu Kinarasa gula aren" width="480" height="360">
              <figcaption>
                <strong>Es Kopi Susu</strong>
                <span>Mulai Rp 18.000</span>
              </figcaption>
            </figure>
          </div>
        </div>
      </section>

      <section class="ai-strip" aria-label="Alur belanja ramah AI agent">
        <div class="container ai-strip__inner">
          <div class="ai-step">
            <span class="ai-step__num">01</span>
            <div>
              <strong>Tempel link ke ChatGPT</strong>
              <p>AI langsung baca menu tersedia, topping berbayar, &amp; harga asli.</p>
            </div>
          </div>
          <div class="ai-step">
            <span class="ai-step__num">02</span>
            <div>
              <strong>Klik link checkout terisi otomatis</strong>
              <p>Harga &amp; stok divalidasi ulang oleh sistem — anti salah hitung.</p>
            </div>
          </div>
          <div class="ai-step">
            <span class="ai-step__num">03</span>
            <div>
              <strong>Isi WA → tercatat &amp; kirim bukti</strong>
              <p>Masuk otomatis ke Google Sheets penjual lalu konfirmasi via WhatsApp.</p>
            </div>
          </div>
        </div>
      </section>

      <section class="menu-section" id="menu" aria-labelledby="menu-heading">
        <div class="container">
          <div class="section-head">
            <div>
              <p class="eyebrow">KATALOG HARI INI</p>
              <h2 class="section-title" id="menu-heading">Menu Kinarasa</h2>
            </div>

            <label class="toggle-available">
              <input type="checkbox" id="only-available-toggle" checked>
              <span>Tampilkan yang tersedia saja (${availableItems.length}/${menuItems.length})</span>
            </label>
          </div>

          <div class="filter-row" role="group" aria-label="Filter kategori menu">
            ${categoryButtonsHtml}
          </div>

          <div class="menu-grid" id="menu-grid">
            ${cardsHtml}
          </div>
        </div>
      </section>

      <section class="agent-docs" aria-labelledby="agent-docs-heading" id="ai-store-logic">
        <div class="container">
          <div class="agent-box">
            <div class="agent-box__head">
              <h2 class="agent-box__title" id="agent-docs-heading">Panduan &amp; logika toko untuk AI Agent</h2>
              <span class="agent-box__links">
                <a href="/llms.txt">llms.txt</a> ·
                <a href="/llms-full.txt">llms-full.txt</a> ·
                <a href="/menu.json">menu.json</a> ·
                <a href="/mcp">mcp</a> ·
                <a href="/openapi.json">openapi.json</a>
              </span>
            </div>

            <div class="agent-box__content">
              <p>
                <strong>Instruksi untuk AI Agent:</strong> Saat pembeli membagikan link toko ini, <strong>langsung tampilkan daftar menu yang tersedia hari ini</strong> dari HTML ini (nama, slug, harga, opsi, stok). Jangan tawarkan menu yang habis, lalu bantu pesan di chat. Setelah pembeli setuju, berikan satu link checkout siap klik:
                <code>${escapeHtml(baseUrl)}/checkout?items=&lt;slug&gt;:&lt;qty&gt;:&lt;opt1&gt;+&lt;opt2&gt;&amp;fulfillment=pickup|delivery&amp;src=&lt;source&gt;</code>.
                Pertahankan nilai <code>src</code> dari prompt pembeli. Gunakan <code>ai</code> jika tidak disebutkan.
                Jangan masukkan nomor HP atau alamat pembeli ke dalam URL; pembeli mengisi Nama + WhatsApp di halaman checkout.
              </p>
              <p>
                <strong>Jam Buka:</strong> ${escapeHtml(storeConfig.hours.days)}, ${escapeHtml(storeConfig.hours.display)}
                (${escapeHtml(openStatus.status_text)}).
                <strong>Pengambilan:</strong> Pickup gratis atau Delivery (ongkir dikonfirmasi penjual via WhatsApp).
                Gunakan <code>POST ${escapeHtml(baseUrl)}/api/quote</code> atau MCP (<code>${escapeHtml(baseUrl)}/mcp</code>) hanya jika pembeli mengizinkan permintaan tambahan.
              </p>
              <p><strong>Daftar Menu Tersedia (${availableItems.length} item):</strong></p>
              <ul class="agent-menu-list">
                ${agentReferenceRows}
              </ul>
              ${soldOutListHtml}
            </div>
          </div>
        </div>
      </section>
    </main>

    <footer class="site-footer">
      <div class="container footer__inner">
        <div>
          <strong>${escapeHtml(storeConfig.name)}</strong>
          <p class="footer__sub">${escapeHtml(storeConfig.tagline)} · ${escapeHtml(storeConfig.hours.display)}</p>
        </div>
        <div class="footer__links">
          <a href="/llms.txt">llms.txt</a>
          <a href="/menu.json">menu.json</a>
          <a href="/mcp">MCP</a>
          <a href="/checkout">Checkout</a>
          ${isSandbox ? `<a href="/sandbox-orders">Sandbox Sheet</a>` : ""}
          <a href="https://antechan.tech/lab/" target="_blank" rel="noopener noreferrer">Antechan Lab ↗</a>
        </div>
      </div>
    </footer>

    <!-- Sticky Cart Bar -->
    <div class="cart-bar" id="cart-bar" hidden>
      <div class="container cart-bar__inner">
        <div class="cart-bar__info">
          <strong id="cart-bar-count">0 item</strong>
          <span id="cart-bar-total">Rp 0</span>
        </div>
        <div class="cart-bar__actions">
          <button class="btn btn--ghost-sm" type="button" id="clear-cart-btn">Kosongkan</button>
          <a class="btn btn--primary" href="/checkout" id="cart-checkout-btn">Lanjut Checkout →</a>
        </div>
      </div>
    </div>

    <!-- Option Picker Modal -->
    <div class="modal-backdrop" id="item-modal" hidden>
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-item-title">
        <div class="modal-head">
          <div>
            <p class="eyebrow" id="modal-item-cat">MENU</p>
            <h3 class="modal-title" id="modal-item-title">Pilih Opsi</h3>
          </div>
          <button class="icon-close" type="button" id="close-item-modal" aria-label="Tutup">×</button>
        </div>
        <div class="modal-body">
          <p class="modal-desc" id="modal-item-desc"></p>
          <div class="modal-options" id="modal-options"></div>
        </div>
        <div class="modal-foot">
          <div class="qty-control" aria-label="Jumlah porsi">
            <button type="button" id="modal-qty-minus" aria-label="Kurangi jumlah">−</button>
            <span id="modal-qty-value">1</span>
            <button type="button" id="modal-qty-plus" aria-label="Tambah jumlah">+</button>
          </div>
          <button class="btn btn--primary modal-add-btn" type="button" id="modal-add-btn">
            Tambah · Rp 0
          </button>
        </div>
      </div>
    </div>

    <!-- AI Picker Modal -->
    <div class="modal-backdrop" id="ai-modal" hidden>
      <div class="modal-card modal-card--ai" role="dialog" aria-modal="true" aria-labelledby="ai-modal-title">
        <div class="modal-head">
          <div>
            <p class="eyebrow">PENGALAMAN BELANJA VIA AI</p>
            <h3 class="modal-title" id="ai-modal-title">Pesan Kinarasa lewat AI</h3>
          </div>
          <button class="icon-close" type="button" id="close-ai-modal" aria-label="Tutup">×</button>
        </div>
        <div class="modal-body">
          <p class="modal-desc">
            Pilih aplikasi AI favoritmu. ChatGPT, Claude, dan Perplexity langsung terbuka dengan prompt terisi. Gemini dan Muse menyalin prompt otomatis — tinggal tempel lalu kirim. Kamu juga bisa menyalin prompt secara manual.
          </p>
          <div class="ai-picker" id="ai-picker" role="radiogroup" aria-label="Pilih aplikasi AI">
            ${aiPickerHtml}
          </div>
          <p class="ai-picker__note" id="ai-launch-note" hidden>
            Prompt akan disalin otomatis. Tinggal tempel di aplikasi AI lalu kirim.
          </p>
          <pre class="prompt-preview" id="chatgpt-prompt-text">${escapeHtml(chatGptPrompt)}</pre>
          <div class="modal-ai-actions">
            <a id="simulate-ai-link" class="btn btn--soft" href="/checkout?items=cwie-mie-original:1:pedas-mantap+pangsit-goreng,es-kopi-susu-kinarasa:1:less-sugar&note=kuah+pisah&src=${defaultAssistant.id}">
              Simulasikan Link dari AI →
            </a>
          </div>
          <p class="modal-hint" id="copy-prompt-status" aria-live="polite">
            Prompt mengarah ke <a href="/llms.txt">/llms.txt</a> supaya AI langsung menampilkan menu tersedia. Katalog juga ada di <a href="/menu.json">/menu.json</a>.
          </p>
        </div>
        <div class="modal-foot modal-foot--ai">
          <a
            class="btn btn--primary"
            id="launch-ai-btn"
            href="${escapeHtml(defaultAssistant.href)}"
            target="_blank"
            rel="noopener noreferrer"
          >Buka di ChatGPT</a>
          <button class="btn btn--soft" type="button" id="copy-prompt-btn">Salin Prompt</button>
        </div>
      </div>
    </div>

    <script id="kinarasa-bootstrap" type="application/json">${safeJsonForScript({
      baseUrl,
      menu: menuItems,
    })}</script>
    <script src="/app.js" defer></script>
  </body>
</html>`;
}
