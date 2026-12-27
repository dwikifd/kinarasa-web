/**
 * Build validated, PII-free checkout URLs for AI agents and quote APIs.
 */

import { serializeCheckoutItemsParam } from "./pricing.js";

export const AI_CHECKOUT_SOURCES = [
  "ai",
  "chatgpt",
  "claude",
  "perplexity",
  "gemini",
  "meta",
  "mcp",
];

export function normalizeCheckoutSource(raw, fallback = "ai") {
  const clean = String(raw || "")
    .trim()
    .toLowerCase()
    .slice(0, 40);
  return clean || fallback;
}

export function isAiCheckoutSource(raw) {
  return AI_CHECKOUT_SOURCES.includes(normalizeCheckoutSource(raw, ""));
}

export function buildCheckoutUrl({
  baseUrl,
  items,
  note = "",
  fulfillment = "",
  source = "ai",
} = {}) {
  const origin = String(baseUrl || "").replace(/\/+$/, "");
  const parts = [];
  const serialized = serializeCheckoutItemsParam(
    (items || []).map((item) => ({
      slug: item.slug,
      qty: item.qty,
      options: Array.isArray(item.option_ids)
        ? item.option_ids
        : Array.isArray(item.options)
          ? item.options.map((opt) => (typeof opt === "string" ? opt : opt.id))
          : [],
    }))
  );
  if (serialized) parts.push(`items=${serialized}`);
  const cleanNote = String(note || "").trim().slice(0, 240);
  if (cleanNote) parts.push(`note=${encodeURIComponent(cleanNote)}`);
  const cleanFulfillment = String(fulfillment || "").trim().toLowerCase();
  if (cleanFulfillment === "pickup" || cleanFulfillment === "delivery") {
    parts.push(`fulfillment=${cleanFulfillment}`);
  }
  parts.push(`src=${encodeURIComponent(normalizeCheckoutSource(source, "ai"))}`);
  return `${origin}/checkout?${parts.join("&")}`;
}

export function buildAiShoppingPrompt(baseUrl, source = "ai") {
  const origin = String(baseUrl || "").replace(/\/+$/, "");
  const src = normalizeCheckoutSource(source, "ai");
  return [
    `Buka ${origin}/llms.txt sekali saja.`,
    "Langsung tampilkan semua menu Kinarasa yang tersedia (nama, harga, opsi per item) tanpa browsing tambahan.",
    "Bantu aku pilih pesanan dan konfirmasi subtotal di chat ini.",
    `Setelah aku setuju, berikan tepat 1 link checkout siap klik dengan src=${src}.`,
    "Jangan masukkan nomor HP atau alamat ke URL checkout.",
  ].join(" ");
}
