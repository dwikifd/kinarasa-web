/**
 * Menu normalization, availability helpers, currency formatting, and WIB open-hours check.
 */

export function formatRupiah(amount) {
  const num = Math.round(Number(amount) || 0);
  return "Rp " + num.toLocaleString("id-ID");
}

export function normalizeBoolean(val, defaultValue = true) {
  if (typeof val === "boolean") return val;
  if (typeof val === "number") return val !== 0;
  if (typeof val === "string") {
    const clean = val.trim().toLowerCase();
    if (["false", "0", "no", "tidak", "habis", "soldout", "sold out", "off"].includes(clean)) {
      return false;
    }
    if (["true", "1", "yes", "ya", "tersedia", "available", "on"].includes(clean)) {
      return true;
    }
  }
  return defaultValue;
}

export function normalizeMenuItem(raw, index = 0) {
  if (!raw || typeof raw !== "object") return null;
  const slug = String(raw.slug || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!slug) return null;

  let optionGroups = [];
  if (Array.isArray(raw.option_groups)) {
    optionGroups = raw.option_groups;
  } else if (typeof raw.option_groups_json === "string" && raw.option_groups_json.trim()) {
    try {
      const parsed = JSON.parse(raw.option_groups_json);
      if (Array.isArray(parsed)) optionGroups = parsed;
    } catch {
      optionGroups = [];
    }
  }

  const normalizedGroups = optionGroups
    .filter((g) => g && typeof g === "object" && Array.isArray(g.choices) && g.choices.length > 0)
    .map((g) => ({
      id: String(g.id || g.name || "opsi").trim().toLowerCase(),
      name: String(g.name || g.id || "Opsi").trim(),
      type: g.type === "multi" ? "multi" : "single",
      required: Boolean(g.required),
      default: g.default ? String(g.default).trim().toLowerCase() : undefined,
      choices: g.choices
        .filter((c) => c && typeof c === "object" && (c.id || c.label))
        .map((c) => ({
          id: String(c.id || c.label)
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9-]+/g, "-"),
          label: String(c.label || c.id).trim(),
          price_delta: Math.max(0, Math.round(Number(c.price_delta) || 0)),
        })),
    }));

  return {
    slug,
    name: String(raw.name || slug).trim(),
    category: String(raw.category || "Lainnya").trim(),
    price: Math.max(0, Math.round(Number(raw.price) || 0)),
    available: normalizeBoolean(raw.available, true),
    badge: raw.badge ? String(raw.badge).trim() : "",
    description: String(raw.description || "").trim(),
    image_url: raw.image_url ? String(raw.image_url).trim() : "/assets/cwie-mie.jpg",
    sort_order: Number.isFinite(Number(raw.sort_order)) ? Number(raw.sort_order) : index + 1,
    option_groups: normalizedGroups,
  };
}

export function normalizeMenuList(items) {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  const list = [];
  items.forEach((raw, idx) => {
    const item = normalizeMenuItem(raw, idx);
    if (item && !seen.has(item.slug)) {
      seen.add(item.slug);
      list.push(item);
    }
  });
  return list.sort((a, b) => a.sort_order - b.sort_order);
}

export function groupMenuByCategory(items) {
  const map = new Map();
  for (const item of items) {
    const cat = item.category || "Lainnya";
    if (!map.has(cat)) map.set(cat, []);
    map.get(cat).push(item);
  }
  return Array.from(map.entries()).map(([category, categoryItems]) => ({
    category,
    items: categoryItems,
  }));
}

/**
 * Computes current store open status in WIB (UTC+7 / Asia/Jakarta).
 */
export function getStoreOpenStatus(storeConfig, now = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: storeConfig.timezone || "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const hour = Number.parseInt(parts.find((p) => p.type === "hour")?.value || "12", 10);
  const minute = Number.parseInt(parts.find((p) => p.type === "minute")?.value || "0", 10);
  const currentMinutes = hour * 60 + minute;

  const openMinutes = storeConfig.hours.open_hour * 60;
  const closeMinutes = storeConfig.hours.close_hour * 60;
  const isOpen = currentMinutes >= openMinutes && currentMinutes < closeMinutes;

  return {
    is_open: isOpen,
    local_time_label: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")} ${storeConfig.timezone_label}`,
    hours_display: storeConfig.hours.display,
    status_text: isOpen
      ? `Buka sekarang · ${storeConfig.hours.display}`
      : `Sedang tutup · Buka ${storeConfig.hours.display} (bisa titip order)`,
  };
}
