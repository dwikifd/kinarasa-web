/**
 * Authoritative order pricing, option validation (anti-hallucination),
 * and compact checkout URL parsing/serialization for AI agents & storefront cart.
 *
 * Compact query syntax:
 *   items=<slug>:<qty>:<opt1>+<opt2>,<slug2>:<qty>
 * Example:
 *   items=cwie-mie-original:1:pedas-mantap+pangsit-goreng,es-kopi-susu-kinarasa:2:large+less-sugar
 */

export function parseCheckoutItemsParam(rawParam) {
  if (!rawParam || typeof rawParam !== "string") return [];
  const entries = rawParam
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  const parsed = [];
  for (const entry of entries) {
    const [rawSlug = "", rawQty = "1", ...restOpts] = entry.split(":");
    const slug = rawSlug.trim().toLowerCase();
    if (!slug) continue;

    const qtyNum = Number.parseInt(rawQty.trim(), 10);
    const qty = Number.isFinite(qtyNum) ? Math.min(50, Math.max(1, qtyNum)) : 1;

    const rawOptString = restOpts.join(":");
    // Note: URLSearchParams decodes "+" in query strings into a space " ",
    // so we accept "+", space, ";", or "|" as option separators.
    const options = rawOptString
      .split(/[+\s;|]+/)
      .map((opt) => opt.trim().toLowerCase())
      .filter(Boolean);

    parsed.push({ slug, qty, options });
  }
  return parsed;
}

export function serializeCheckoutItemsParam(items) {
  if (!Array.isArray(items) || items.length === 0) return "";
  return items
    .map((item) => {
      const slug = String(item.slug || "").trim().toLowerCase();
      const qty = Math.min(50, Math.max(1, Number.parseInt(item.qty, 10) || 1));
      const opts = Array.isArray(item.options)
        ? item.options.map((o) => String(o).trim().toLowerCase()).filter(Boolean)
        : [];
      return opts.length > 0 ? `${slug}:${qty}:${opts.join("+")}` : `${slug}:${qty}`;
    })
    .filter(Boolean)
    .join(",");
}

/**
 * Validates requested items against the live menu, resolves option labels & deltas,
 * applies required defaults when omitted, rejects sold-out/unknown items with clear warnings,
 * and computes authoritative Rupiah totals.
 */
export function quoteOrder(requestedItems, liveMenu) {
  const menuBySlug = new Map(liveMenu.map((item) => [item.slug, item]));
  const validatedItems = [];
  const warnings = [];
  const errors = [];

  if (!Array.isArray(requestedItems) || requestedItems.length === 0) {
    return {
      ok: false,
      items: [],
      subtotal: 0,
      total_qty: 0,
      warnings,
      errors: ["Belum ada item yang dipilih."],
    };
  }

  for (const req of requestedItems) {
    const slug = String(req?.slug || "").trim().toLowerCase();
    const menuItem = menuBySlug.get(slug);

    if (!menuItem) {
      warnings.push(`Menu "${slug || "?"}" tidak ditemukan di katalog Kinarasa dan dilewati.`);
      continue;
    }

    if (!menuItem.available) {
      warnings.push(`"${menuItem.name}" sedang habis (sold out) hari ini dan tidak dimasukkan ke pesanan.`);
      continue;
    }

    const qtyRaw = Number.parseInt(req.qty, 10);
    const qty = Number.isFinite(qtyRaw) ? Math.min(50, Math.max(1, qtyRaw)) : 1;

    const requestedOptIds = Array.isArray(req.options)
      ? req.options.map((o) => String(o).trim().toLowerCase()).filter(Boolean)
      : [];

    // Build lookup of choiceId -> { group, choice }
    const choiceMap = new Map();
    for (const group of menuItem.option_groups || []) {
      for (const choice of group.choices || []) {
        choiceMap.set(choice.id, { group, choice });
      }
    }

    const singleSelections = new Map();
    const multiSelections = new Map();

    for (const optId of requestedOptIds) {
      const hit = choiceMap.get(optId);
      if (!hit) {
        warnings.push(`Opsi "${optId}" pada "${menuItem.name}" tidak dikenal dan dilewati.`);
        continue;
      }
      if (hit.group.type === "single") {
        singleSelections.set(hit.group.id, hit.choice);
      } else {
        multiSelections.set(hit.choice.id, { groupId: hit.group.id, choice: hit.choice });
      }
    }

    // Apply defaults for required single-choice groups if omitted (helpful for concise AI checkout links).
    for (const group of menuItem.option_groups || []) {
      if (group.type === "single" && group.required && !singleSelections.has(group.id)) {
        const defaultChoice =
          group.choices.find((c) => c.id === group.default) || group.choices[0];
        if (defaultChoice) {
          singleSelections.set(group.id, defaultChoice);
        }
      }
    }

    const resolvedOptions = [];
    for (const group of menuItem.option_groups || []) {
      if (group.type === "single") {
        const picked = singleSelections.get(group.id);
        if (picked) {
          resolvedOptions.push({
            group_id: group.id,
            group_name: group.name,
            id: picked.id,
            label: picked.label,
            price_delta: picked.price_delta,
          });
        }
      } else {
        for (const choice of group.choices) {
          if (multiSelections.has(choice.id)) {
            resolvedOptions.push({
              group_id: group.id,
              group_name: group.name,
              id: choice.id,
              label: choice.label,
              price_delta: choice.price_delta,
            });
          }
        }
      }
    }

    const optionsUnitTotal = resolvedOptions.reduce((sum, opt) => sum + opt.price_delta, 0);
    const unitPrice = menuItem.price + optionsUnitTotal;
    const lineTotal = unitPrice * qty;

    validatedItems.push({
      slug: menuItem.slug,
      name: menuItem.name,
      category: menuItem.category,
      qty,
      base_price: menuItem.price,
      options: resolvedOptions,
      option_ids: resolvedOptions.map((o) => o.id),
      unit_price: unitPrice,
      line_total: lineTotal,
    });
  }

  const subtotal = validatedItems.reduce((sum, line) => sum + line.line_total, 0);
  const totalQty = validatedItems.reduce((sum, line) => sum + line.qty, 0);

  if (validatedItems.length === 0) {
    errors.push("Tidak ada item tersedia yang valid untuk dipesan.");
  }

  return {
    ok: validatedItems.length > 0,
    items: validatedItems,
    subtotal,
    total_qty: totalQty,
    warnings,
    errors,
  };
}

export function formatOrderItemsSummary(items) {
  return items
    .map((item) => {
      const optText =
        item.options && item.options.length > 0
          ? ` (${item.options
              .map((o) => (o.price_delta > 0 ? `+${o.label}` : o.label))
              .join(", ")})`
          : "";
      return `${item.qty}x ${item.name}${optText}`;
    })
    .join("; ");
}
