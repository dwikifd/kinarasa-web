/**
 * Indonesian WhatsApp phone normalizer, unique order code generator,
 * and pre-filled wa.me confirmation link builder.
 */

import { formatRupiah } from "./menu.js";

export function normalizeIndonesianPhone(rawPhone) {
  if (typeof rawPhone !== "string" && typeof rawPhone !== "number") {
    return { ok: false, normalized: "", error: "Nomor WhatsApp wajib diisi." };
  }
  const digits = String(rawPhone).replace(/\D/g, "");
  if (!digits) {
    return { ok: false, normalized: "", error: "Nomor WhatsApp wajib diisi." };
  }

  let normalized = digits;
  if (normalized.startsWith("0")) {
    normalized = "62" + normalized.slice(1);
  } else if (normalized.startsWith("8")) {
    normalized = "62" + normalized;
  }

  if (!normalized.startsWith("628") || normalized.length < 10 || normalized.length > 15) {
    return {
      ok: false,
      normalized: "",
      error: "Masukkan nomor WhatsApp Indonesia yang valid (contoh: 081234567890).",
    };
  }

  return { ok: true, normalized, error: "" };
}

export function generateOrderCode(prefix = "KNR", now = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(now);
  const yy = parts.find((p) => p.type === "year")?.value || "26";
  const mm = parts.find((p) => p.type === "month")?.value || "01";
  const dd = parts.find((p) => p.type === "day")?.value || "01";

  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  const randomBytes = new Uint8Array(4);
  if (globalThis.crypto && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(randomBytes);
  } else {
    for (let i = 0; i < randomBytes.length; i += 1) {
      randomBytes[i] = Math.floor(Math.random() * 256);
    }
  }
  for (let i = 0; i < 4; i += 1) {
    suffix += alphabet[randomBytes[i] % alphabet.length];
  }

  return `${prefix}-${yy}${mm}${dd}-${suffix}`;
}

export function formatWibTimestamp(now = new Date()) {
  const formatter = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${formatter.format(now)} WIB`;
}

export function buildWhatsAppOrderMessage(order, storeConfig) {
  const lines = [
    `Halo ${storeConfig.name}! Saya mau konfirmasi pesanan:`,
    "",
    `*Kode Order:* ${order.order_code}`,
    `*Nama:* ${order.customer_name}`,
    `*No. WA:* +${order.customer_wa}`,
    `*Tipe:* ${order.fulfillment_label}`,
  ];

  if (order.fulfillment === "delivery" && order.address) {
    lines.push(`*Alamat:* ${order.address}`);
  }

  lines.push("", "*Detail Pesanan:*");
  for (const item of order.items) {
    const optLabels = (item.options || [])
      .map((o) => (o.price_delta > 0 ? `+${o.label}` : o.label))
      .join(", ");
    const suffix = optLabels ? ` (${optLabels})` : "";
    lines.push(`- ${item.qty}x ${item.name}${suffix} = ${formatRupiah(item.line_total)}`);
  }

  lines.push("");
  if (order.note) {
    lines.push(`*Catatan:* ${order.note}`);
  }
  lines.push(`*Subtotal:* ${formatRupiah(order.subtotal)}`);
  if (order.fulfillment === "delivery") {
    lines.push("_(Belum termasuk ongkir — mohon info ongkirnya ya)_");
  }

  const payLabel =
    order.payment_method === "manual_transfer"
      ? `Transfer Bank (${storeConfig.payment.bank_transfer.bank_name})`
      : "QRIS Statis";
  lines.push(`*Metode Bayar:* ${payLabel}`);
  lines.push("", "Saya akan kirim bukti transfer/QRIS setelah konfirmasi dari Kinarasa. Terima kasih!");

  return lines.join("\n");
}

export function buildWhatsAppCheckoutUrl(order, storeConfig) {
  const text = buildWhatsAppOrderMessage(order, storeConfig);
  return `https://wa.me/${storeConfig.whatsapp.number}?text=${encodeURIComponent(text)}`;
}
