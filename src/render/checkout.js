/**
 * SSR Checkout Page (/checkout).
 * Supports both:
 *  - Pre-filled AI Agent checkout links: /checkout?items=slug:qty:opt1+opt2&note=...&src=ai
 *  - Human storefront cart passed via query string or hydrated from localStorage
 *
 * Server re-validates every item, option, stock availability, and Rupiah total to prevent AI hallucination.
 */

import { formatRupiah, getStoreOpenStatus } from "../core/menu.js";
import { parseCheckoutItemsParam, quoteOrder } from "../core/pricing.js";
import { isAiCheckoutSource, normalizeCheckoutSource } from "../core/checkout-url.js";
import { escapeHtml, safeJsonForScript } from "./escape.js";

const AI_SOURCE_LABELS = {
  ai: "AI Agent",
  chatgpt: "ChatGPT",
  claude: "Claude",
  perplexity: "Perplexity",
  gemini: "Gemini",
  meta: "Muse (Meta AI)",
  mcp: "MCP",
};

export function renderCheckoutPage({ storeConfig, menuResult, searchParams, requestBaseUrl }) {
  const baseUrl = (requestBaseUrl || storeConfig.base_url).replace(/\/+$/, "");
  const menuItems = menuResult.items || [];
  const openStatus = getStoreOpenStatus(storeConfig);
  const isSandbox = storeConfig.integrations.storage_mode === "sandbox";

  const rawItemsParam = searchParams.get("items") || "";
  const prefillNote = (searchParams.get("note") || "").trim().slice(0, 240);
  const sourceParam = normalizeCheckoutSource(
    searchParams.get("src") || (rawItemsParam ? "link" : "web"),
    rawItemsParam ? "link" : "web"
  );
  const fulfillmentParam = String(searchParams.get("fulfillment") || "")
    .trim()
    .toLowerCase();
  const initialFulfillment = fulfillmentParam === "delivery" ? "delivery" : "pickup";
  const isAiSource = isAiCheckoutSource(sourceParam);

  const parsedFromUrl = parseCheckoutItemsParam(rawItemsParam);
  const initialQuote =
    parsedFromUrl.length > 0 ? quoteOrder(parsedFromUrl, menuItems) : null;

  const warningsHtml =
    initialQuote && initialQuote.warnings.length > 0
      ? `<div class="notice notice--rose" id="checkout-warnings" role="alert">
          <strong>Beberapa item disesuaikan otomatis oleh sistem:</strong>
          <ul>${initialQuote.warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul>
        </div>`
      : `<div class="notice notice--rose" id="checkout-warnings" role="alert" hidden></div>`;

  const aiBannerHtml = isAiSource
    ? `<div class="notice notice--lilac" id="ai-checkout-banner">
        <strong>Keranjang disiapkan oleh ${escapeHtml(AI_SOURCE_LABELS[sourceParam] || "AI Agent")}.</strong>
        Item, stok, dan total harga sudah divalidasi ulang. Kamu hanya perlu isi <strong>Nama</strong> + <strong>WhatsApp</strong>, lalu lanjut konfirmasi.
      </div>`
    : rawItemsParam && initialQuote && initialQuote.items.length > 0
      ? `<div class="notice notice--lilac">
          <strong>Pesanan dimuat dari tautan cepat</strong> —
          seluruh item, stok tersedia, dan total harga sudah divalidasi ulang langsung dari katalog ${escapeHtml(storeConfig.name)}.
        </div>`
      : "";

  const closedBannerHtml = !openStatus.is_open
    ? `<div class="notice notice--butter">
        <strong>Info jam buka:</strong> ${escapeHtml(openStatus.status_text)}.
      </div>`
    : "";

  const serverItemsHtml =
    initialQuote && initialQuote.items.length > 0
      ? initialQuote.items
          .map((item) => {
            const optsText = (item.options || [])
              .map((o) => (o.price_delta > 0 ? `+${o.label} (${formatRupiah(o.price_delta)})` : o.label))
              .join(" · ");
            return `<li class="summary-item">
              <div class="summary-item__main">
                <strong>${escapeHtml(item.name)}</strong>
                ${optsText ? `<p class="summary-item__opts">${escapeHtml(optsText)}</p>` : ""}
                <span class="summary-item__unit">${item.qty} × ${escapeHtml(formatRupiah(item.unit_price))}</span>
              </div>
              <div class="summary-item__right">
                <strong>${escapeHtml(formatRupiah(item.line_total))}</strong>
              </div>
            </li>`;
          })
          .join("")
      : `<li class="summary-empty">Memuat keranjang… jika kosong, silakan pilih menu dulu dari halaman utama.</li>`;

  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#FBF7F2">
    <meta name="robots" content="noindex, nofollow">

    <title>Checkout — ${escapeHtml(storeConfig.name)}</title>
    <link rel="icon" type="image/svg+xml" href="/favicon.svg">

    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link
      href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
      rel="stylesheet"
    >

    <link rel="stylesheet" href="/styles.css">
  </head>
  <body>
    <div class="pastel-bg" aria-hidden="true"></div>

    <header class="topbar">
      <div class="container topbar__inner">
        <a class="brand" href="/">
          <span class="brand__mark" aria-hidden="true">K</span>
          <span class="brand__text">
            <strong>${escapeHtml(storeConfig.name)}</strong>
            <small>Checkout Pesanan</small>
          </span>
        </a>

        <nav class="topbar__nav" aria-label="Navigasi checkout">
          <a class="topbar__link" href="/">← Kembali ke Menu</a>
          ${
            isSandbox
              ? `<a class="topbar__link topbar__link--sandbox" href="/sandbox-orders">Sheet Demo</a>`
              : ""
          }
        </nav>
      </div>
    </header>

    <main class="checkout-page">
      <div class="container">
        <div class="checkout-head">
          <p class="eyebrow">KONFIRMASI PESANAN</p>
          <h1 class="section-title">Cek pesanan &amp; lanjut ke WhatsApp</h1>
        </div>

        ${aiBannerHtml}
        ${closedBannerHtml}
        ${warningsHtml}

        <!-- Active Checkout Form View -->
        <div class="checkout-grid" id="checkout-active-view">
          <section class="panel" aria-labelledby="summary-heading">
            <div class="panel__head">
              <h2 class="panel__title" id="summary-heading">Ringkasan Pesanan</h2>
              <a class="text-link" href="/#menu">+ Tambah menu</a>
            </div>

            <ul class="summary-list" id="checkout-summary-list">
              ${serverItemsHtml}
            </ul>

            <div class="summary-totals">
              <div class="summary-row">
                <span>Subtotal tervalidasi</span>
                <strong id="checkout-subtotal">${escapeHtml(formatRupiah(initialQuote ? initialQuote.subtotal : 0))}</strong>
              </div>
              <p class="summary-note" id="delivery-fee-note" hidden>
                Ongkir belum termasuk subtotal — penjual akan mengonfirmasi ongkir di chat WhatsApp.
              </p>
            </div>
          </section>

          <section class="panel" aria-labelledby="form-heading">
            <h2 class="panel__title" id="form-heading">Data Pembeli &amp; Pembayaran</h2>

            <form class="order-form" id="checkout-form" novalidate>
              <div class="field">
                <label for="customer-name">Nama Pembeli</label>
                <input
                  id="customer-name"
                  name="customer_name"
                  type="text"
                  autocomplete="name"
                  placeholder="Contoh: Raka Pratama"
                  required
                >
              </div>

              <div class="field">
                <label for="customer-wa">Nomor HP / WhatsApp</label>
                <input
                  id="customer-wa"
                  name="customer_wa"
                  type="tel"
                  inputmode="tel"
                  autocomplete="tel"
                  placeholder="Contoh: 081234567890"
                  required
                >
                <small class="field__hint">
                  Dipakai sebagai pembeda sesi pesanan di dashboard penjual &amp; untuk konfirmasi dari Kinarasa.
                </small>
              </div>

              <fieldset class="field">
                <legend>Metode Pengambilan</legend>
                <div class="choice-cards">
                  <label class="choice-card">
                    <input type="radio" name="fulfillment" value="pickup"${initialFulfillment === "pickup" ? " checked" : ""}>
                    <span>
                      <strong>Ambil Sendiri (Pickup)</strong>
                      <small>Gratis ongkir · siap ~15–20 mnt</small>
                    </span>
                  </label>
                  <label class="choice-card">
                    <input type="radio" name="fulfillment" value="delivery"${initialFulfillment === "delivery" ? " checked" : ""}>
                    <span>
                      <strong>Delivery (Kurir / Ojol)</strong>
                      <small>Ongkir dikonfirmasi di WA</small>
                    </span>
                  </label>
                </div>
              </fieldset>

              <div class="field" id="address-field" hidden>
                <label for="customer-address">Alamat Pengiriman &amp; Patokan</label>
                <textarea
                  id="customer-address"
                  name="address"
                  rows="2"
                  placeholder="Contoh: Jl. Soekarno Hatta No. 12, depan apotek"
                ></textarea>
              </div>

              <fieldset class="field">
                <legend>Metode Pembayaran (Manual di WA)</legend>
                <div class="choice-cards">
                  <label class="choice-card">
                    <input type="radio" name="payment_method" value="manual_qris" checked>
                    <span>
                      <strong>QRIS Statis</strong>
                      <small>Scan QRIS &amp; kirim bukti di WA</small>
                    </span>
                  </label>
                  <label class="choice-card">
                    <input type="radio" name="payment_method" value="manual_transfer">
                    <span>
                      <strong>Transfer Bank</strong>
                      <small>${escapeHtml(storeConfig.payment.bank_transfer.bank_name)}</small>
                    </span>
                  </label>
                </div>
              </fieldset>

              <div class="field">
                <label for="order-note">Catatan Tambahan (Opsional)</label>
                <textarea
                  id="order-note"
                  name="note"
                  rows="2"
                  placeholder="Contoh: minta sendok plastik, sambal dipisah"
                >${escapeHtml(prefillNote)}</textarea>
              </div>

              <div class="notice notice--rose" id="form-error" role="alert" hidden></div>

              <button class="btn btn--primary btn--block" type="submit" id="submit-order-btn">
                Catat Pesanan &amp; Lanjut ke WhatsApp
              </button>

              <p class="form-footnote">
                Pesanan langsung tercatat ke Google Sheets Kinarasa dengan kode order unik sebelum chat WhatsApp dibuka.
              </p>
            </form>
          </section>
        </div>

        <!-- Post-Order Confirmation View -->
        <section class="confirmation-card" id="order-confirmation-view" hidden aria-live="polite">
          <div class="confirmation-head">
            <span class="pill pill--sage">Pesanan Tercatat!</span>
            <h2 class="confirmation-title">Tinggal konfirmasi &amp; kirim bukti bayar di WhatsApp</h2>
            <p class="confirmation-sub" id="confirm-storage-note">
              Pesananmu sudah masuk ke dashboard penjual dengan kode order berikut:
            </p>
            <div class="order-code-box">
              <span class="order-code-label">KODE ORDER</span>
              <strong class="order-code-value" id="confirm-order-code">KNR-000000-XXXX</strong>
              <button class="btn btn--ghost-sm" type="button" id="copy-order-code-btn">Salin Kode</button>
            </div>
          </div>

          <div class="confirmation-grid">
            <div class="payment-box">
              <h3 class="panel__title" id="confirm-payment-heading">Pembayaran via QRIS Statis</h3>
              <div class="qris-frame" id="confirm-qris-wrap">
                <img src="${escapeHtml(storeConfig.payment.qris_image_url)}" alt="QRIS Kinarasa" width="240" height="240">
              </div>
              <div class="bank-box" id="confirm-bank-wrap" hidden>
                <p><strong>${escapeHtml(storeConfig.payment.bank_transfer.bank_name)}</strong></p>
                <p class="bank-number" id="confirm-bank-number">${escapeHtml(storeConfig.payment.bank_transfer.account_number)}</p>
                <p>a.n. ${escapeHtml(storeConfig.payment.bank_transfer.account_holder)}</p>
                <button class="btn btn--ghost-sm" type="button" id="copy-bank-btn">Salin No. Rekening</button>
              </div>
              <ol class="payment-steps" id="confirm-payment-steps"></ol>
            </div>

            <div class="wa-box">
              <h3 class="panel__title">Ringkasan untuk Chat WhatsApp</h3>
              <pre class="wa-preview" id="confirm-wa-preview"></pre>
              <a
                class="btn btn--whatsapp btn--block"
                id="confirm-wa-link"
                href="#"
                target="_blank"
                rel="noopener noreferrer"
              >
                Buka WhatsApp &amp; Konfirmasi Pesanan →
              </a>
              <div class="confirm-extra-links">
                ${
                  isSandbox
                    ? `<a class="text-link" href="/sandbox-orders">Lihat pesanan masuk di Sheet Demo →</a>`
                    : ""
                }
                <a class="text-link" href="/">Pesan lagi di Kinarasa</a>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>

    <script id="kinarasa-checkout-bootstrap" type="application/json">${safeJsonForScript({
      baseUrl,
      menu: menuItems,
      hasUrlItems: rawItemsParam.length > 0,
      source: sourceParam,
      initialItems: initialQuote ? initialQuote.items : [],
      initialNote: prefillNote,
      initialFulfillment,
      storageMode: storeConfig.integrations.storage_mode,
    })}</script>
    <script src="/app.js" defer></script>
  </body>
</html>`;
}
