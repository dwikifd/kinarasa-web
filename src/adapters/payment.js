/**
 * Payment adapter — Phase 1 manual QRIS/transfer with clean extension point
 * for Phase 2 dynamic QRIS payment gateway & webhook integration.
 */

import { buildWhatsAppCheckoutUrl } from "../core/whatsapp.js";

export const ALLOWED_PAYMENT_METHODS = ["manual_qris", "manual_transfer"];

export function createPaymentAdapter(storeConfig) {
  function resolvePaymentMethod(requested) {
    const clean = String(requested || "").trim().toLowerCase();
    if (ALLOWED_PAYMENT_METHODS.includes(clean)) return clean;
    return "manual_qris";
  }

  function buildCheckoutPayment(order) {
    const waUrl = buildWhatsAppCheckoutUrl(order, storeConfig);

    // Phase 2 hook: if storeConfig.payment.mode === "dynamic_qris",
    // call payment gateway API here and return { type: "dynamic_qris", qr_string, expires_at, payment_ref }.
    return {
      mode: "manual",
      method: order.payment_method,
      payment_status: "unpaid",
      payment_ref: "",
      qris_image_url: storeConfig.payment.qris_image_url,
      qris_is_placeholder: storeConfig.payment.qris_is_placeholder,
      bank_transfer: storeConfig.payment.bank_transfer,
      whatsapp_confirm_url: waUrl,
      instructions:
        order.payment_method === "manual_transfer"
          ? [
              `Transfer sesuai subtotal ke ${storeConfig.payment.bank_transfer.bank_name} ${storeConfig.payment.bank_transfer.account_number} a.n. ${storeConfig.payment.bank_transfer.account_holder}.`,
              "Jika memilih Delivery, tunggu konfirmasi ongkir dari penjual terlebih dahulu di WhatsApp.",
              "Klik tombol WhatsApp di bawah untuk mengirim ringkasan pesanan & bukti bayar.",
            ]
          : [
              "Scan kode QRIS statis Kinarasa sesuai total pesanan (jika Delivery, tunggu konfirmasi ongkir di WA terlebih dahulu).",
              "Simpan screenshot bukti pembayaran.",
              "Klik tombol WhatsApp di bawah untuk mengirim kode order & bukti bayar ke penjual.",
            ],
    };
  }

  return {
    resolvePaymentMethod,
    buildCheckoutPayment,
  };
}
