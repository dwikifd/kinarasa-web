/**
 * Store configuration for Kinarasa.
 * Isolated by store_id so future Phase 2/3 multi-seller MCP can load multiple store configs cleanly.
 */
export function getStoreConfig(env = {}) {
  const baseUrl = (env.STORE_BASE_URL || "https://kinarasa.antechan.tech").replace(/\/+$/, "");
  const openHour = Number.parseInt(env.STORE_OPEN_HOUR || "10", 10);
  const closeHour = Number.parseInt(env.STORE_CLOSE_HOUR || "21", 10);

  return {
    store_id: "kinarasa",
    code_prefix: "KNR",
    name: "Kinarasa",
    tagline: "Cwie Mie Hangat & Kopi Susu Rumahan",
    description:
      "Kedai UMKM Kinarasa menyajikan cwie mie tipis kenyal dengan kuah kaldu gurih dan racikan kopi susu rumahan. Pesan langsung di web atau lewat AI agent favoritmu, lalu konfirmasi bayar via WhatsApp.",
    base_url: baseUrl,
    currency: "IDR",
    timezone: "Asia/Jakarta",
    timezone_label: "WIB",
    hours: {
      open_hour: Number.isFinite(openHour) ? openHour : 10,
      close_hour: Number.isFinite(closeHour) ? closeHour : 21,
      display: `${String(Number.isFinite(openHour) ? openHour : 10).padStart(2, "0")}:00 – ${String(Number.isFinite(closeHour) ? closeHour : 21).padStart(2, "0")}:00 WIB`,
      days: "Setiap hari",
    },
    location: {
      city: "Indonesia",
      pickup_note: "Ambil langsung di kedai Kinarasa setelah pesanan dikonfirmasi penjual di WhatsApp.",
      delivery_note: "Pengiriman via kurir lokal / ojol manual. Ongkir akan dikonfirmasi penjual lewat chat WhatsApp sebelum dikirim.",
    },
    whatsapp: {
      // Replace SELLER_WA env var with Kinarasa's real WhatsApp number (format: 628xxxxxxxxxx).
      number: (env.SELLER_WA || "6281200000000").replace(/\D/g, ""),
      is_placeholder: !env.SELLER_WA,
      display: env.SELLER_WA ? `+${env.SELLER_WA.replace(/\D/g, "")}` : "+62 812-0000-0000 (Placeholder PoC)",
    },
    payment: {
      // Phase 1: manual static QRIS & bank transfer confirmed in WhatsApp.
      // Phase 2 hook: swap to dynamic_qris provider without changing checkout or Sheets order schema.
      mode: env.PAYMENT_MODE || "manual",
      qris_image_url: env.QRIS_IMAGE_URL || "/qris-placeholder.svg",
      qris_is_placeholder: !env.QRIS_IMAGE_URL,
      bank_transfer: {
        bank_name: env.BANK_NAME || "BCA (Placeholder PoC)",
        account_number: env.BANK_ACCOUNT_NUMBER || "1234567890",
        account_holder: env.BANK_ACCOUNT_HOLDER || "Kinarasa UMKM",
        is_placeholder: !env.BANK_ACCOUNT_NUMBER,
      },
    },
    integrations: {
      sheets_webhook_url: env.SHEETS_WEBHOOK_URL || "",
      sheets_secret: env.SHEETS_SECRET || "",
      storage_mode: env.SHEETS_WEBHOOK_URL ? "google_sheets" : "sandbox",
    },
    fulfillment_options: [
      {
        id: "pickup",
        label: "Ambil Sendiri (Pickup)",
        note: "Gratis ongkir · siap ~15–20 menit setelah bayar terkonfirmasi.",
      },
      {
        id: "delivery",
        label: "Delivery (Kurir / Ojol Manual)",
        note: "Ongkir belum termasuk total — dikonfirmasi penjual via WhatsApp.",
      },
    ],
  };
}
