/**
 * Shared order creation used by POST /api/orders and MCP create_order.
 */

import { resolveCustomerSession } from "../adapters/session.js";
import { quoteOrder, formatOrderItemsSummary } from "./pricing.js";
import {
  buildWhatsAppOrderMessage,
  formatWibTimestamp,
  generateOrderCode,
} from "./whatsapp.js";

export function sanitizeOrderStatus(order) {
  if (!order) return null;
  return {
    order_code: order.order_code,
    created_at: order.created_at || "",
    status: order.status || "Menunggu bayar",
    fulfillment: order.fulfillment || "pickup",
    fulfillment_label: order.fulfillment_label || "",
    items_summary: order.items_summary || "",
    items: Array.isArray(order.items)
      ? order.items.map((item) => ({
          slug: item.slug,
          name: item.name,
          qty: item.qty,
          option_ids: item.option_ids || [],
          options: (item.options || []).map((opt) => ({
            id: opt.id,
            label: opt.label,
            price_delta: opt.price_delta,
          })),
          unit_price: item.unit_price,
          line_total: item.line_total,
        }))
      : [],
    note: order.note || "",
    subtotal: order.subtotal || 0,
    payment_method: order.payment_method || "manual_qris",
    payment_status: order.payment_status || "unpaid",
    source: order.source || "web",
  };
}

export async function createStoreOrder({
  body,
  storeConfig,
  storage,
  payment,
  defaultSource = "web",
}) {
  const sessionResult = resolveCustomerSession(body);
  if (!sessionResult.ok) {
    return { ok: false, status: 400, error: sessionResult.error };
  }

  const fulfillment = body.fulfillment === "delivery" ? "delivery" : "pickup";
  const address = String(body.address || "").trim().slice(0, 300);
  if (fulfillment === "delivery" && address.length < 6) {
    return {
      ok: false,
      status: 400,
      error: "Masukkan alamat pengiriman lengkap (minimal 6 karakter) untuk Delivery.",
    };
  }

  const menuResult = await storage.getMenu();
  const quote = quoteOrder(body.items, menuResult.items);
  if (!quote.ok) {
    return {
      ok: false,
      status: 400,
      error: quote.errors[0] || "Pesanan tidak valid.",
      warnings: quote.warnings,
    };
  }

  const now = new Date();
  const orderCode = generateOrderCode(storeConfig.code_prefix, now);
  const paymentMethod = payment.resolvePaymentMethod(body.payment_method);
  const note = String(body.note || "").trim().slice(0, 240);
  const source = String(body.source || defaultSource).trim().slice(0, 40) || defaultSource;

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
    return {
      ok: true,
      status: 201,
      order,
      warnings: quote.warnings,
      persisted_to: persisted.persisted_to,
      payment: paymentPayload,
      whatsapp_message_preview: waMessagePreview,
      wa_url: paymentPayload.whatsapp_confirm_url,
    };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: err.message || "Gagal mencatat pesanan. Silakan coba lagi.",
    };
  }
}
