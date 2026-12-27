/**
 * Storage adapter isolating data persistence from UI, API, and future MCP tools.
 *
 * - Production PoC: connects to Google Sheets via Google Apps Script Web App
 *   (SHEETS_WEBHOOK_URL + SHEETS_SECRET) with 30-second menu cache.
 * - Sandbox / local dev (no SHEETS_WEBHOOK_URL): uses SAMPLE_MENU and an
 *   in-memory/optional-callback order store so the full E2E flow works immediately.
 * - Phase 2 upgrade path: swap in D1/Postgres/Firestore adapter with the exact same interface.
 */

import { SAMPLE_MENU } from "../data/sample-menu.js";
import { normalizeMenuList } from "../core/menu.js";

const MENU_CACHE_TTL_MS = 30_000;
const menuCache = new Map();
const memorySandboxOrders = [];

export function clearMenuCache() {
  menuCache.clear();
}

export function createStorageAdapter(storeConfig, hooks = {}) {
  const webhookUrl = storeConfig.integrations.sheets_webhook_url;
  const secret = storeConfig.integrations.sheets_secret;
  const mode = webhookUrl ? "google_sheets" : "sandbox";

  async function getMenu({ bypassCache = false } = {}) {
    const cacheKey = `${storeConfig.store_id}:${mode}:${webhookUrl}`;
    const cached = menuCache.get(cacheKey);
    if (!bypassCache && cached && Date.now() - cached.fetchedAt < MENU_CACHE_TTL_MS) {
      return cached.result;
    }

    if (mode === "google_sheets") {
      try {
        const url = new URL(webhookUrl);
        url.searchParams.set("action", "menu");
        if (secret) url.searchParams.set("secret", secret);

        const response = await fetch(url.toString(), {
          method: "GET",
          headers: { Accept: "application/json" },
        });
        if (!response.ok) {
          throw new Error(`Sheets HTTP ${response.status}`);
        }
        const payload = await response.json();
        const normalized = normalizeMenuList(payload.items || payload.menu || []);
        if (normalized.length > 0) {
          const result = {
            source: "google_sheets",
            fetched_at: new Date().toISOString(),
            items: normalized,
          };
          menuCache.set(cacheKey, { fetchedAt: Date.now(), result });
          return result;
        }
      } catch (err) {
        // Fail open to sample menu if Sheets temporarily unreachable, flagging fallback source.
        return {
          source: "sample_fallback",
          warning: `Gagal membaca Google Sheets (${err.message}); menggunakan menu cadangan sementara.`,
          fetched_at: new Date().toISOString(),
          items: normalizeMenuList(SAMPLE_MENU),
        };
      }
    }

    const result = {
      source: "sandbox",
      fetched_at: new Date().toISOString(),
      items: normalizeMenuList(SAMPLE_MENU),
    };
    menuCache.set(cacheKey, { fetchedAt: Date.now(), result });
    return result;
  }

  async function createOrder(order) {
    if (mode === "google_sheets") {
      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_order",
          secret,
          order,
        }),
      });

      if (!response.ok) {
        throw new Error(`Gagal menyimpan ke Google Sheets (HTTP ${response.status}).`);
      }

      const payload = await response.json().catch(() => ({ ok: true }));
      if (payload && payload.ok === false) {
        throw new Error(payload.error || "Google Sheets menolak pesanan.");
      }

      return {
        persisted_to: "google_sheets",
        row: payload?.row || null,
      };
    }

    // Sandbox persistence (uses optional Node local file hook if provided, else memory).
    if (typeof hooks.saveSandboxOrder === "function") {
      await hooks.saveSandboxOrder(order);
    } else {
      memorySandboxOrders.unshift(order);
      if (memorySandboxOrders.length > 100) memorySandboxOrders.pop();
    }

    return {
      persisted_to: "sandbox",
      row: null,
    };
  }

  async function getOrder(orderCode) {
    const code = String(orderCode || "").trim();
    if (!code) return null;

    if (mode === "google_sheets") {
      try {
        const url = new URL(webhookUrl);
        url.searchParams.set("action", "order");
        url.searchParams.set("code", code);
        if (secret) url.searchParams.set("secret", secret);
        const response = await fetch(url.toString(), {
          method: "GET",
          headers: { Accept: "application/json" },
        });
        if (!response.ok) return null;
        const payload = await response.json();
        if (!payload || payload.ok === false || !payload.order) return null;
        return payload.order;
      } catch {
        return null;
      }
    }

    const orders = await listSandboxOrders();
    return orders.find((order) => order.order_code === code) || null;
  }

  async function listSandboxOrders() {
    if (typeof hooks.loadSandboxOrders === "function") {
      return hooks.loadSandboxOrders();
    }
    return [...memorySandboxOrders];
  }

  async function updateSandboxOrderStatus(orderCode, status) {
    if (typeof hooks.updateSandboxOrderStatus === "function") {
      return hooks.updateSandboxOrderStatus(orderCode, status);
    }
    const target = memorySandboxOrders.find((o) => o.order_code === orderCode);
    if (!target) return null;
    target.status = status;
    if (status === "Dibayar" || status === "Diproses" || status === "Selesai") {
      target.payment_status = "paid";
    }
    return target;
  }

  return {
    mode,
    getMenu,
    createOrder,
    getOrder,
    listSandboxOrders,
    updateSandboxOrderStatus,
  };
}
