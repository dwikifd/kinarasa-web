(function () {
  var CART_KEY = "kinarasa_cart_v1";
  var CUSTOMER_KEY = "kinarasa_customer_v1";

  function formatRupiah(amount) {
    var num = Math.round(Number(amount) || 0);
    return "Rp " + num.toLocaleString("id-ID");
  }

  function readJsonScript(id) {
    var el = document.getElementById(id);
    if (!el) return null;
    try {
      return JSON.parse(el.textContent || "null");
    } catch (_) {
      return null;
    }
  }

  function loadCart() {
    try {
      var raw = window.localStorage.getItem(CART_KEY);
      var parsed = JSON.parse(raw || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveCart(items) {
    try {
      window.localStorage.setItem(CART_KEY, JSON.stringify(items));
    } catch (_) {
      // Ignore storage quota / private mode failures.
    }
  }

  function loadCustomer() {
    try {
      var raw = window.localStorage.getItem(CUSTOMER_KEY);
      return JSON.parse(raw || "{}") || {};
    } catch (_) {
      return {};
    }
  }

  function saveCustomer(data) {
    try {
      window.localStorage.setItem(CUSTOMER_KEY, JSON.stringify(data));
    } catch (_) {
      // Ignore storage errors.
    }
  }

  function serializeItemsParam(cartItems) {
    return cartItems
      .map(function (item) {
        var opts = Array.isArray(item.option_ids)
          ? item.option_ids
          : Array.isArray(item.options)
          ? item.options.map(function (o) {
              return typeof o === "string" ? o : o.id;
            })
          : [];
        var cleanOpts = opts.filter(Boolean);
        return cleanOpts.length > 0
          ? item.slug + ":" + item.qty + ":" + cleanOpts.join("+")
          : item.slug + ":" + item.qty;
      })
      .join(",");
  }

  function copyText(text, onDone) {
    function fallbackCopy() {
      try {
        var area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.top = "0";
        area.style.left = "-9999px";
        document.body.appendChild(area);
        area.focus();
        area.select();
        var ok = document.execCommand("copy");
        document.body.removeChild(area);
        onDone(!!ok);
      } catch (_) {
        onDone(false);
      }
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        function () {
          onDone(true);
        },
        function () {
          fallbackCopy();
        }
      );
    } else {
      fallbackCopy();
    }
  }

  // =========================================================================
  // STOREFRONT PAGE (/)
  // =========================================================================
  var homeData = readJsonScript("kinarasa-bootstrap");
  if (homeData && Array.isArray(homeData.menu)) {
    initHome(homeData);
  }

  function initHome(data) {
    var menuBySlug = {};
    data.menu.forEach(function (item) {
      menuBySlug[item.slug] = item;
    });

    var cart = loadCart();
    var activeCategory = "Semua";

    var gridEl = document.getElementById("menu-grid");
    var onlyAvailToggle = document.getElementById("only-available-toggle");
    var categoryBtns = Array.prototype.slice.call(
      document.querySelectorAll("[data-category-filter]")
    );
    var cartBar = document.getElementById("cart-bar");
    var cartBarCount = document.getElementById("cart-bar-count");
    var cartBarTotal = document.getElementById("cart-bar-total");
    var cartCheckoutBtn = document.getElementById("cart-checkout-btn");
    var clearCartBtn = document.getElementById("clear-cart-btn");
    var headerCartCount = document.getElementById("header-cart-count");
    var headerCartLink = document.getElementById("header-cart-link");

    // Item Modal elements
    var itemModal = document.getElementById("item-modal");
    var closeItemModalBtn = document.getElementById("close-item-modal");
    var modalCat = document.getElementById("modal-item-cat");
    var modalTitle = document.getElementById("modal-item-title");
    var modalDesc = document.getElementById("modal-item-desc");
    var modalOptionsEl = document.getElementById("modal-options");
    var modalQtyMinus = document.getElementById("modal-qty-minus");
    var modalQtyPlus = document.getElementById("modal-qty-plus");
    var modalQtyValue = document.getElementById("modal-qty-value");
    var modalAddBtn = document.getElementById("modal-add-btn");

    // AI Modal elements
    var aiModal = document.getElementById("ai-modal");
    var openAiBtns = [
      document.getElementById("open-ai-modal"),
      document.getElementById("hero-ai-btn"),
    ].filter(Boolean);
    var closeAiBtn = document.getElementById("close-ai-modal");
    var copyPromptBtn = document.getElementById("copy-prompt-btn");
    var promptTextEl = document.getElementById("chatgpt-prompt-text");
    var copyPromptStatus = document.getElementById("copy-prompt-status");
    var aiQuickStatus = document.getElementById("ai-quick-status");
    var aiPicker = document.getElementById("ai-picker");
    var aiPickerOptions = aiPicker
      ? Array.prototype.slice.call(aiPicker.querySelectorAll("[data-ai-id]"))
      : [];
    var launchAiBtn = document.getElementById("launch-ai-btn");
    var simulateAiLink = document.getElementById("simulate-ai-link");
    var aiLaunchNote = document.getElementById("ai-launch-note");
    var selectedAi = {
      id: "chatgpt",
      label: "ChatGPT",
      href: launchAiBtn ? launchAiBtn.getAttribute("href") || "" : "",
      prompt: promptTextEl ? promptTextEl.textContent || "" : "",
      copyFirst: false,
    };

    var activeModalItem = null;
    var activeModalQty = 1;

    function applyMenuFilters() {
      if (!gridEl) return;
      var onlyAvailable = onlyAvailToggle ? onlyAvailToggle.checked : false;
      var cards = gridEl.querySelectorAll(".menu-card");
      cards.forEach(function (card) {
        var cat = card.getAttribute("data-category");
        var isAvail = card.getAttribute("data-available") === "true";
        var catMatch = activeCategory === "Semua" || cat === activeCategory;
        var availMatch = !onlyAvailable || isAvail;
        card.hidden = !(catMatch && availMatch);
      });
    }

    categoryBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        activeCategory = btn.getAttribute("data-category-filter") || "Semua";
        categoryBtns.forEach(function (other) {
          var isAct = other === btn;
          other.classList.toggle("is-active", isAct);
          other.setAttribute("aria-pressed", isAct ? "true" : "false");
        });
        applyMenuFilters();
      });
    });

    if (onlyAvailToggle) {
      onlyAvailToggle.addEventListener("change", applyMenuFilters);
    }
    applyMenuFilters();

    function syncCartUi() {
      var totalQty = 0;
      var subtotal = 0;
      cart.forEach(function (line) {
        totalQty += line.qty;
        subtotal += line.unit_price * line.qty;
      });

      if (headerCartCount) headerCartCount.textContent = String(totalQty);
      var checkoutHref =
        cart.length > 0
          ? "/checkout?items=" + encodeURIComponent(serializeItemsParam(cart)) + "&src=web"
          : "/checkout";
      if (headerCartLink) headerCartLink.href = checkoutHref;
      if (cartCheckoutBtn) cartCheckoutBtn.href = checkoutHref;

      if (cartBar) {
        cartBar.hidden = cart.length === 0;
      }
      if (cartBarCount) {
        cartBarCount.textContent = totalQty + " item dipilih";
      }
      if (cartBarTotal) {
        cartBarTotal.textContent = formatRupiah(subtotal);
      }
    }

    if (clearCartBtn) {
      clearCartBtn.addEventListener("click", function () {
        cart = [];
        saveCart(cart);
        syncCartUi();
      });
    }

    function computeModalSelection() {
      if (!activeModalItem || !modalOptionsEl) {
        return { optionIds: [], optionLabels: [], unitPrice: 0 };
      }
      var optionIds = [];
      var optionLabels = [];
      var deltaTotal = 0;

      var checkedInputs = modalOptionsEl.querySelectorAll("input:checked");
      checkedInputs.forEach(function (inp) {
        var id = inp.value;
        var label = inp.getAttribute("data-label") || id;
        var delta = Number(inp.getAttribute("data-delta") || 0);
        optionIds.push(id);
        optionLabels.push(delta > 0 ? "+" + label : label);
        deltaTotal += delta;
      });

      return {
        optionIds: optionIds,
        optionLabels: optionLabels,
        unitPrice: activeModalItem.price + deltaTotal,
      };
    }

    function updateModalButton() {
      if (!activeModalItem || !modalAddBtn) return;
      var sel = computeModalSelection();
      var total = sel.unitPrice * activeModalQty;
      modalAddBtn.textContent = "Tambah · " + formatRupiah(total);
      if (modalQtyValue) modalQtyValue.textContent = String(activeModalQty);
    }

    function openItemModal(slug) {
      var item = menuBySlug[slug];
      if (!item || !item.available || !itemModal) return;
      activeModalItem = item;
      activeModalQty = 1;

      if (modalCat) modalCat.textContent = item.category.toUpperCase();
      if (modalTitle) modalTitle.textContent = item.name;
      if (modalDesc) modalDesc.textContent = item.description;

      if (modalOptionsEl) {
        while (modalOptionsEl.firstChild) {
          modalOptionsEl.removeChild(modalOptionsEl.firstChild);
        }
        (item.option_groups || []).forEach(function (group) {
          var box = document.createElement("div");
          box.className = "opt-group";

          var head = document.createElement("div");
          head.className = "opt-group__head";
          var titleEl = document.createElement("strong");
          titleEl.textContent = group.name;
          var metaEl = document.createElement("span");
          metaEl.textContent =
            group.type === "multi"
              ? "Opsional · bisa pilih lebih dari satu"
              : group.required
              ? "Wajib pilih 1"
              : "Pilih 1";
          head.appendChild(titleEl);
          head.appendChild(metaEl);
          box.appendChild(head);

          var list = document.createElement("div");
          list.className = "opt-choices";

          (group.choices || []).forEach(function (choice, idx) {
            var label = document.createElement("label");
            label.className = "opt-choice";

            var left = document.createElement("span");
            left.className = "opt-choice__left";

            var input = document.createElement("input");
            input.type = group.type === "multi" ? "checkbox" : "radio";
            input.name = "opt-" + group.id;
            input.value = choice.id;
            input.setAttribute("data-label", choice.label);
            input.setAttribute("data-delta", String(choice.price_delta || 0));
            if (
              group.type === "single" &&
              (group.default ? choice.id === group.default : idx === 0 && group.required)
            ) {
              input.checked = true;
            }
            input.addEventListener("change", updateModalButton);

            var text = document.createElement("span");
            text.textContent = choice.label;
            left.appendChild(input);
            left.appendChild(text);

            var delta = document.createElement("span");
            delta.className = "opt-choice__delta";
            delta.textContent =
              choice.price_delta > 0 ? "+" + formatRupiah(choice.price_delta) : "Gratis";

            label.appendChild(left);
            label.appendChild(delta);
            list.appendChild(label);
          });

          box.appendChild(list);
          modalOptionsEl.appendChild(box);
        });
      }

      updateModalButton();
      itemModal.hidden = false;
    }

    function closeItemModal() {
      if (itemModal) itemModal.hidden = true;
      activeModalItem = null;
    }

    document.querySelectorAll("[data-open-item]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openItemModal(btn.getAttribute("data-open-item"));
      });
    });

    if (closeItemModalBtn) closeItemModalBtn.addEventListener("click", closeItemModal);
    if (itemModal) {
      itemModal.addEventListener("click", function (ev) {
        if (ev.target === itemModal) closeItemModal();
      });
    }

    if (modalQtyMinus) {
      modalQtyMinus.addEventListener("click", function () {
        activeModalQty = Math.max(1, activeModalQty - 1);
        updateModalButton();
      });
    }
    if (modalQtyPlus) {
      modalQtyPlus.addEventListener("click", function () {
        activeModalQty = Math.min(50, activeModalQty + 1);
        updateModalButton();
      });
    }
    if (modalAddBtn) {
      modalAddBtn.addEventListener("click", function () {
        if (!activeModalItem) return;
        var sel = computeModalSelection();
        var key = activeModalItem.slug + "::" + sel.optionIds.slice().sort().join("+");
        var existing = cart.find(function (line) {
          return line.key === key;
        });
        if (existing) {
          existing.qty = Math.min(50, existing.qty + activeModalQty);
        } else {
          cart.push({
            key: key,
            slug: activeModalItem.slug,
            name: activeModalItem.name,
            qty: activeModalQty,
            unit_price: sel.unitPrice,
            option_ids: sel.optionIds,
            option_labels: sel.optionLabels,
          });
        }
        saveCart(cart);
        syncCartUi();
        closeItemModal();
      });
    }

    // AI Modal
    function closeAiModal() {
      if (aiModal) aiModal.hidden = true;
    }

    function readPickerOption(btn) {
      return {
        id: btn.getAttribute("data-ai-id") || "chatgpt",
        label: btn.getAttribute("data-ai-label") || "ChatGPT",
        href: btn.getAttribute("data-ai-href") || "",
        prompt: btn.getAttribute("data-ai-prompt") || "",
        copyFirst: btn.getAttribute("data-ai-copy-first") === "true",
      };
    }

    function applySelectedAi(next) {
      selectedAi = next;
      if (promptTextEl) promptTextEl.textContent = next.prompt;
      if (launchAiBtn) {
        launchAiBtn.setAttribute("href", next.href);
        launchAiBtn.textContent = "Buka di " + next.label;
      }
      if (simulateAiLink) {
        var url = new URL(simulateAiLink.href);
        url.searchParams.set("src", next.id);
        simulateAiLink.href = url.href;
      }
      if (aiLaunchNote) {
        if (next.copyFirst) {
          aiLaunchNote.hidden = false;
          aiLaunchNote.textContent =
            "Prompt akan disalin otomatis. Di " + next.label + ", tinggal tempel lalu kirim.";
        } else {
          aiLaunchNote.hidden = true;
          aiLaunchNote.textContent = "";
        }
      }
      if (copyPromptStatus) {
        copyPromptStatus.innerHTML =
          'Prompt mengarah ke <a href="/llms.txt">/llms.txt</a> supaya AI langsung menampilkan menu tersedia. Katalog juga ada di <a href="/menu.json">/menu.json</a>.';
      }
    }

    function selectAiOption(btn) {
      aiPickerOptions.forEach(function (other) {
        var isAct = other === btn;
        other.classList.toggle("is-selected", isAct);
        other.setAttribute("aria-checked", isAct ? "true" : "false");
      });
      applySelectedAi(readPickerOption(btn));
    }

    openAiBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (aiModal) aiModal.hidden = false;
      });
    });
    if (closeAiBtn) closeAiBtn.addEventListener("click", closeAiModal);
    if (aiModal) {
      aiModal.addEventListener("click", function (ev) {
        if (ev.target === aiModal) closeAiModal();
      });
    }

    aiPickerOptions.forEach(function (btn) {
      btn.addEventListener("click", function () {
        selectAiOption(btn);
      });
    });

    if (launchAiBtn) {
      launchAiBtn.addEventListener("click", function () {
        if (!selectedAi.copyFirst) return;
        copyText(selectedAi.prompt || (promptTextEl ? promptTextEl.textContent || "" : ""), function (ok) {
          if (copyPromptStatus) {
            copyPromptStatus.textContent = ok
              ? "Prompt tersalin! Tempel di " + selectedAi.label + " lalu kirim."
              : "Salin manual teks prompt di atas, tempel di " + selectedAi.label + ", lalu kirim.";
          }
        });
      });
    }

    if (copyPromptBtn && promptTextEl) {
      copyPromptBtn.addEventListener("click", function () {
        copyText(promptTextEl.textContent || "", function (ok) {
          if (copyPromptStatus) {
            copyPromptStatus.textContent = ok
              ? "Prompt tersalin!"
              : "Salin manual teks prompt di atas lalu tempel di aplikasi AI.";
          }
          if (ok && copyPromptBtn) {
            copyPromptBtn.textContent = "Prompt tersalin!";
            window.setTimeout(function () {
              copyPromptBtn.textContent = "Salin Prompt";
            }, 1800);
          }
        });
      });
    }

    document.querySelectorAll("[data-ai-copy]").forEach(function (btn) {
      btn.addEventListener("click", function (ev) {
        var prompt = btn.getAttribute("data-ai-prompt") || "";
        var openUrl = btn.getAttribute("data-ai-open") || "";
        var isLink = btn.tagName === "A" && btn.getAttribute("href");
        copyText(prompt, function (ok) {
          if (aiQuickStatus) {
            var label = (btn.textContent || "AI").trim();
            aiQuickStatus.textContent = ok
              ? openUrl || isLink
                ? "Prompt tersalin. " + label + " sudah dibuka — tempel prompt lalu kirim."
                : "Prompt tersalin. Tempel di ChatGPT, Gemini, Muse, Claude, Perplexity, atau asisten lainnya."
              : "Salin manual prompt dari tombol Salin prompt, lalu tempel di asisten AI.";
          }
        });
        if (openUrl && !isLink) {
          ev.preventDefault();
          window.open(openUrl, "_blank", "noopener,noreferrer");
        }
      });
    });

    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") {
        closeItemModal();
        closeAiModal();
      }
    });

    syncCartUi();
  }

  // =========================================================================
  // CHECKOUT PAGE (/checkout)
  // =========================================================================
  var checkoutData = readJsonScript("kinarasa-checkout-bootstrap");
  if (checkoutData && Array.isArray(checkoutData.menu)) {
    initCheckout(checkoutData);
  }

  function initCheckout(data) {
    var menuBySlug = {};
    data.menu.forEach(function (item) {
      menuBySlug[item.slug] = item;
    });

    var summaryList = document.getElementById("checkout-summary-list");
    var subtotalEl = document.getElementById("checkout-subtotal");
    var deliveryNoteEl = document.getElementById("delivery-fee-note");
    var formEl = document.getElementById("checkout-form");
    var formErrorEl = document.getElementById("form-error");
    var submitBtn = document.getElementById("submit-order-btn");
    var activeView = document.getElementById("checkout-active-view");
    var confirmView = document.getElementById("order-confirmation-view");

    var nameInput = document.getElementById("customer-name");
    var waInput = document.getElementById("customer-wa");
    var addressField = document.getElementById("address-field");
    var addressInput = document.getElementById("customer-address");
    var noteInput = document.getElementById("order-note");

    // Hydrate remembered buyer contact info from localStorage
    var savedCustomer = loadCustomer();
    if (nameInput && !nameInput.value && savedCustomer.name) {
      nameInput.value = savedCustomer.name;
    }
    if (waInput && !waInput.value && savedCustomer.wa) {
      waInput.value = savedCustomer.wa;
    }

    // Build editable checkout items list (URL items take priority over local cart)
    var items = [];
    if (data.hasUrlItems) {
      items = (data.initialItems || []).map(function (it) {
        return {
          slug: it.slug,
          name: it.name,
          qty: it.qty,
          unit_price: it.unit_price,
          option_ids: it.option_ids || (it.options || []).map(function (o) { return o.id; }),
          options: it.options || [],
        };
      });
    } else {
      var localCart = loadCart();
      localCart.forEach(function (entry) {
        var menuItem = menuBySlug[entry.slug];
        if (!menuItem || !menuItem.available) return;
        var resolved = [];
        var deltaSum = 0;
        var requestedIds = entry.option_ids || [];
        (menuItem.option_groups || []).forEach(function (g) {
          (g.choices || []).forEach(function (c) {
            if (requestedIds.indexOf(c.id) !== -1) {
              resolved.push({ id: c.id, label: c.label, price_delta: c.price_delta || 0 });
              deltaSum += c.price_delta || 0;
            }
          });
        });
        items.push({
          slug: menuItem.slug,
          name: menuItem.name,
          qty: Math.max(1, Number(entry.qty) || 1),
          unit_price: menuItem.price + deltaSum,
          option_ids: resolved.map(function (r) { return r.id; }),
          options: resolved,
        });
      });
    }

    function renderSummary() {
      if (!summaryList || !subtotalEl) return;
      while (summaryList.firstChild) {
        summaryList.removeChild(summaryList.firstChild);
      }

      if (items.length === 0) {
        var emptyLi = document.createElement("li");
        emptyLi.className = "summary-empty";
        emptyLi.textContent =
          "Keranjang masih kosong. Klik '+ Tambah menu' untuk memilih Cwie Mie atau Kopi Kinarasa.";
        summaryList.appendChild(emptyLi);
        subtotalEl.textContent = formatRupiah(0);
        if (submitBtn) submitBtn.disabled = true;
        return;
      }

      if (submitBtn) submitBtn.disabled = false;
      var subtotal = 0;

      items.forEach(function (item, idx) {
        var lineTotal = item.unit_price * item.qty;
        subtotal += lineTotal;

        var li = document.createElement("li");
        li.className = "summary-item";

        var main = document.createElement("div");
        main.className = "summary-item__main";
        var title = document.createElement("strong");
        title.textContent = item.name;
        main.appendChild(title);

        if (item.options && item.options.length > 0) {
          var optsP = document.createElement("p");
          optsP.className = "summary-item__opts";
          optsP.textContent = item.options
            .map(function (o) {
              return o.price_delta > 0
                ? "+" + o.label + " (" + formatRupiah(o.price_delta) + ")"
                : o.label;
            })
            .join(" · ");
          main.appendChild(optsP);
        }

        var unit = document.createElement("span");
        unit.className = "summary-item__unit";
        unit.textContent = item.qty + " × " + formatRupiah(item.unit_price);
        main.appendChild(unit);

        var right = document.createElement("div");
        right.className = "summary-item__right";
        var priceEl = document.createElement("strong");
        priceEl.textContent = formatRupiah(lineTotal);
        right.appendChild(priceEl);

        var controls = document.createElement("div");
        controls.className = "summary-qty-btns";

        var minusBtn = document.createElement("button");
        minusBtn.type = "button";
        minusBtn.className = "mini-btn";
        minusBtn.textContent = "−";
        minusBtn.setAttribute("aria-label", "Kurangi " + item.name);
        minusBtn.addEventListener("click", function () {
          if (item.qty > 1) {
            item.qty -= 1;
          } else {
            items.splice(idx, 1);
          }
          renderSummary();
        });

        var plusBtn = document.createElement("button");
        plusBtn.type = "button";
        plusBtn.className = "mini-btn";
        plusBtn.textContent = "+";
        plusBtn.setAttribute("aria-label", "Tambah " + item.name);
        plusBtn.addEventListener("click", function () {
          item.qty = Math.min(50, item.qty + 1);
          renderSummary();
        });

        controls.appendChild(minusBtn);
        controls.appendChild(plusBtn);
        right.appendChild(controls);

        li.appendChild(main);
        li.appendChild(right);
        summaryList.appendChild(li);
      });

      subtotalEl.textContent = formatRupiah(subtotal);
    }

    function syncFulfillmentUi() {
      var selected = formEl
        ? formEl.querySelector('input[name="fulfillment"]:checked')
        : null;
      var isDelivery = selected && selected.value === "delivery";
      if (addressField) addressField.hidden = !isDelivery;
      if (deliveryNoteEl) deliveryNoteEl.hidden = !isDelivery;
    }

    if (formEl) {
      formEl.querySelectorAll('input[name="fulfillment"]').forEach(function (radio) {
        radio.addEventListener("change", syncFulfillmentUi);
      });
    }
    syncFulfillmentUi();
    renderSummary();

    function showFormError(msg) {
      if (!formErrorEl) return;
      formErrorEl.textContent = msg;
      formErrorEl.hidden = !msg;
    }

    function showConfirmation(result) {
      var order = result.order;
      var payment = result.payment;

      if (activeView) activeView.hidden = true;
      if (confirmView) confirmView.hidden = false;

      var codeEl = document.getElementById("confirm-order-code");
      var storageNoteEl = document.getElementById("confirm-storage-note");
      var payHeadEl = document.getElementById("confirm-payment-heading");
      var qrisWrap = document.getElementById("confirm-qris-wrap");
      var bankWrap = document.getElementById("confirm-bank-wrap");
      var stepsEl = document.getElementById("confirm-payment-steps");
      var waPreviewEl = document.getElementById("confirm-wa-preview");
      var waLinkEl = document.getElementById("confirm-wa-link");
      var copyCodeBtn = document.getElementById("copy-order-code-btn");
      var copyBankBtn = document.getElementById("copy-bank-btn");

      if (codeEl) codeEl.textContent = order.order_code;
      if (storageNoteEl) {
        storageNoteEl.textContent =
          result.persisted_to === "google_sheets"
            ? "Pesanan sudah tercatat otomatis ke Google Sheets Kinarasa dengan kode order:"
            : "Pesanan tercatat di Sandbox Dashboard (simulasi Google Sheets) dengan kode order:";
      }

      var isTransfer = order.payment_method === "manual_transfer";
      if (payHeadEl) {
        payHeadEl.textContent = isTransfer
          ? "Pembayaran via Transfer Bank"
          : "Pembayaran via QRIS Statis";
      }
      if (qrisWrap) qrisWrap.hidden = isTransfer;
      if (bankWrap) bankWrap.hidden = !isTransfer;

      if (stepsEl) {
        while (stepsEl.firstChild) stepsEl.removeChild(stepsEl.firstChild);
        (payment.instructions || []).forEach(function (step) {
          var li = document.createElement("li");
          li.textContent = step;
          stepsEl.appendChild(li);
        });
      }

      if (waPreviewEl) waPreviewEl.textContent = result.whatsapp_message_preview || "";
      if (waLinkEl) waLinkEl.href = payment.whatsapp_confirm_url || "#";

      if (copyCodeBtn) {
        copyCodeBtn.addEventListener("click", function () {
          copyText(order.order_code, function (ok) {
            copyCodeBtn.textContent = ok ? "Tersalin!" : order.order_code;
          });
        });
      }

      if (copyBankBtn && payment.bank_transfer) {
        copyBankBtn.addEventListener("click", function () {
          copyText(payment.bank_transfer.account_number, function (ok) {
            copyBankBtn.textContent = ok ? "No. Rekening Tersalin!" : "Salin Manual";
          });
        });
      }

      window.scrollTo({ top: 0, behavior: "smooth" });
    }

    var LAST_ORDER_KEY = "kinarasa_last_order_v1";

    function loadLastOrder() {
      try {
        var raw = window.sessionStorage.getItem(LAST_ORDER_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch (_) {
        return null;
      }
    }

    function saveLastOrder(payload) {
      try {
        if (payload) {
          window.sessionStorage.setItem(LAST_ORDER_KEY, JSON.stringify(payload));
        } else {
          window.sessionStorage.removeItem(LAST_ORDER_KEY);
        }
      } catch (_) {
        // Ignore storage errors.
      }
    }

    // If buyer returned from banking/WA app and browser reloaded bare /checkout with empty cart,
    // restore their active order confirmation receipt automatically.
    if (!data.hasUrlItems && items.length === 0) {
      var savedReceipt = loadLastOrder();
      if (savedReceipt && savedReceipt.order && savedReceipt.payment) {
        showConfirmation(savedReceipt);
      }
    } else if (items.length > 0) {
      saveLastOrder(null);
    }

    if (formEl) {
      formEl.addEventListener("submit", function (ev) {
        ev.preventDefault();
        showFormError("");

        if (items.length === 0) {
          showFormError("Belum ada item di keranjang.");
          return;
        }

        var customerName = nameInput ? nameInput.value.trim() : "";
        var customerWa = waInput ? waInput.value.trim() : "";
        var fulfillmentEl = formEl.querySelector('input[name="fulfillment"]:checked');
        var paymentEl = formEl.querySelector('input[name="payment_method"]:checked');
        var fulfillment = fulfillmentEl ? fulfillmentEl.value : "pickup";
        var paymentMethod = paymentEl ? paymentEl.value : "manual_qris";
        var address = addressInput ? addressInput.value.trim() : "";
        var note = noteInput ? noteInput.value.trim() : "";

        if (customerName.length < 2) {
          showFormError("Masukkan nama pembeli (minimal 2 karakter).");
          if (nameInput) nameInput.focus();
          return;
        }
        if (customerWa.replace(/\D/g, "").length < 10) {
          showFormError("Masukkan nomor WhatsApp yang valid (contoh: 081234567890).");
          if (waInput) waInput.focus();
          return;
        }
        if (fulfillment === "delivery" && address.length < 6) {
          showFormError("Masukkan alamat lengkap pengiriman untuk opsi Delivery.");
          if (addressInput) addressInput.focus();
          return;
        }

        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = "Mencatat pesanan…";
        }

        fetch("/api/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            customer_name: customerName,
            customer_wa: customerWa,
            fulfillment: fulfillment,
            address: address,
            payment_method: paymentMethod,
            note: note,
            source: data.source || "web",
            items: items.map(function (it) {
              return {
                slug: it.slug,
                qty: it.qty,
                options: it.option_ids || [],
              };
            }),
          }),
        })
          .then(function (res) {
            return res.text().then(function (rawText) {
              var parsed = null;
              try {
                parsed = rawText ? JSON.parse(rawText) : null;
              } catch (_) {
                parsed = null;
              }
              return { ok: res.ok, status: res.status, json: parsed };
            });
          })
          .then(function (res) {
            if (!res.ok || !res.json || !res.json.ok) {
              var msg =
                (res.json && res.json.error) ||
                "Gagal mencatat pesanan (HTTP " +
                  res.status +
                  "). Silakan coba lagi beberapa saat.";
              throw new Error(msg);
            }
            saveCustomer({ name: customerName, wa: customerWa });
            saveLastOrder(res.json);
            if (!data.hasUrlItems) {
              saveCart([]);
            }
            showConfirmation(res.json);
          })
          .catch(function (err) {
            showFormError(err.message || "Terjadi kesalahan jaringan. Coba lagi.");
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = "Catat Pesanan & Lanjut ke WhatsApp";
            }
          });
      });
    }
  }
})();
