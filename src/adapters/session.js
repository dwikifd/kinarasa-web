/**
 * Customer session adapter.
 *
 * Phase 1 (PoC): direct name + Indonesian WhatsApp phone provided at checkout
 * (`wa_verified: false`), used to distinguish customer sessions in seller's Google Sheet.
 *
 * Phase 2 hook: insert Reverse-OTP WhatsApp verification (`createChallenge` + webhook verify)
 * so verified buyers get `wa_verified: true` and reusable multi-seller profiles.
 */

import { normalizeIndonesianPhone } from "../core/whatsapp.js";

export function resolveCustomerSession(input = {}) {
  const name = String(input.customer_name || input.name || "").trim();
  if (name.length < 2 || name.length > 80) {
    return {
      ok: false,
      error: "Masukkan nama pembeli (minimal 2 karakter).",
    };
  }

  const phoneResult = normalizeIndonesianPhone(input.customer_wa || input.phone || "");
  if (!phoneResult.ok) {
    return {
      ok: false,
      error: phoneResult.error,
    };
  }

  return {
    ok: true,
    session: {
      customer_name: name,
      customer_wa: phoneResult.normalized,
      wa_verified: false,
      auth_mode: "direct_checkout",
    },
  };
}
