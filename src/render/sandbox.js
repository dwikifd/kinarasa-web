/**
 * Sandbox Seller Dashboard (/sandbox-orders).
 * Mirrors the exact columns & workflow of Kinarasa's Google Sheets `Orders` tab
 * when running locally or before SHEETS_WEBHOOK_URL is connected.
 */

import { formatRupiah } from "../core/menu.js";
import { escapeHtml } from "./escape.js";

const STATUSES = ["Menunggu bayar", "Dibayar", "Diproses", "Selesai", "Dibatalkan"];

export function renderSandboxOrdersPage({ storeConfig, orders }) {
  const rowsHtml =
    orders.length === 0
      ? `<tr>
          <td colspan="10" class="sheet-empty">
            Belum ada pesanan masuk di mode sandbox. Coba buat pesanan dari <a href="/">halaman menu</a> atau lewat <a href="/checkout?items=cwie-mie-original:1:pedas-mantap+pangsit-goreng,es-kopi-susu-kinarasa:1:less-sugar&note=kuah+pisah&src=ai">simulasi link ChatGPT</a>!
          </td>
        </tr>`
      : orders
          .map((o) => {
            const waReply = `https://wa.me/${encodeURIComponent(o.customer_wa)}?text=${encodeURIComponent(
              `Halo ${o.customer_name}, konfirmasi pesanan Kinarasa ${o.order_code}`
            )}`;
            const optionsHtml = STATUSES.map(
              (s) => `<option value="${escapeHtml(s)}"${o.status === s ? " selected" : ""}>${escapeHtml(s)}</option>`
            ).join("");

            return `<tr data-order-code="${escapeHtml(o.order_code)}">
              <td><code>${escapeHtml(o.order_code)}</code></td>
              <td>${escapeHtml(o.created_at)}</td>
              <td>
                <select class="sheet-status-select" data-status-select="${escapeHtml(o.order_code)}" aria-label="Status pesanan ${escapeHtml(o.order_code)}">
                  ${optionsHtml}
                </select>
              </td>
              <td><strong>${escapeHtml(o.customer_name)}</strong></td>
              <td><code>+${escapeHtml(o.customer_wa)}</code></td>
              <td><a class="sheet-wa-link" href="${escapeHtml(waReply)}" target="_blank" rel="noopener noreferrer">Chat WA ↗</a></td>
              <td>${escapeHtml(o.fulfillment_label)}${o.address ? `<br><small>${escapeHtml(o.address)}</small>` : ""}</td>
              <td>${escapeHtml(o.items_summary)}${o.note ? `<br><small>Catatan: ${escapeHtml(o.note)}</small>` : ""}</td>
              <td><strong>${escapeHtml(formatRupiah(o.subtotal))}</strong><br><small>${escapeHtml(o.payment_method)} · ${escapeHtml(o.payment_status)}</small></td>
              <td><span class="pill pill--lilac">${escapeHtml(o.source)}</span></td>
            </tr>`;
          })
          .join("");

  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#FBF7F2">
    <meta name="robots" content="noindex, nofollow">
    <title>Sandbox Seller Sheet — ${escapeHtml(storeConfig.name)}</title>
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
            <small>Simulasi Google Sheets Penjual</small>
          </span>
        </a>
        <nav class="topbar__nav">
          <a class="topbar__link" href="/">← Halaman Menu</a>
          <a class="topbar__link" href="/checkout">Checkout</a>
        </nav>
      </div>
    </header>

    <main class="checkout-page">
      <div class="container">
        <div class="checkout-head">
          <p class="eyebrow">SANDBOX MODE · SIMULASI TAB ORDERS GOOGLE SHEETS</p>
          <h1 class="section-title">Dashboard Pesanan Masuk (${orders.length})</h1>
        </div>

        <div class="notice notice--butter">
          Ini simulasi lokal yang meniru kolom persis tab <code>Orders</code> di Google Sheets Kinarasa.
          Setelah kamu memasang <code>SHEETS_WEBHOOK_URL</code> (lihat <code>google-sheets/SETUP.md</code>), semua pesanan otomatis masuk ke Google Sheets asli.
        </div>

        <div class="sheet-wrap">
          <table class="sheet-table">
            <thead>
              <tr>
                <th>order_code</th>
                <th>created_at</th>
                <th>status</th>
                <th>customer_name</th>
                <th>customer_wa</th>
                <th>wa_reply</th>
                <th>fulfillment</th>
                <th>items_summary</th>
                <th>subtotal</th>
                <th>source</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </div>
      </div>
    </main>

    <script>
      document.querySelectorAll("[data-status-select]").forEach(function (select) {
        select.addEventListener("change", function () {
          var code = select.getAttribute("data-status-select");
          fetch("/api/sandbox/orders/" + encodeURIComponent(code) + "/status", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: select.value })
          }).then(function (res) {
            if (res.ok) window.location.reload();
          });
        });
      });
    </script>
  </body>
</html>`;
}
