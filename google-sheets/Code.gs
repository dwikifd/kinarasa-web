/**
 * Kinarasa Google Sheets Web App (Apps Script)
 * ------------------------------------------------------------------
 * 1. Jalankan fungsi `setupKinarasaSheet()` SEKALI dari editor Apps Script
 *    untuk membuat tab `Menu` (dengan checkbox stok) & tab `Orders` (dengan dropdown status + warna).
 * 2. (Disarankan) Set Script Property `API_SECRET` agar endpoint aman.
 * 3. Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Salin Web App URL ke env var Cloudflare Pages: `SHEETS_WEBHOOK_URL`
 *    (dan `SHEETS_SECRET` sesuai `API_SECRET`).
 */

var MENU_SHEET_NAME = "Menu";
var ORDERS_SHEET_NAME = "Orders";

var MENU_HEADERS = [
  "slug",
  "name",
  "category",
  "price",
  "available",
  "badge",
  "description",
  "option_groups_json",
  "image_url",
  "sort_order"
];

var ORDERS_HEADERS = [
  "order_code",
  "created_at",
  "status",
  "customer_name",
  "customer_wa",
  "wa_reply_link",
  "fulfillment",
  "address",
  "items_summary",
  "note",
  "subtotal",
  "payment_method",
  "payment_status",
  "payment_ref",
  "wa_verified",
  "source"
];

var ORDER_STATUSES = [
  "Menunggu bayar",
  "Dibayar",
  "Diproses",
  "Selesai",
  "Dibatalkan"
];

function getConfiguredSecret_() {
  return PropertiesService.getScriptProperties().getProperty("API_SECRET") || "";
}

function isAuthorized_(providedSecret) {
  var expected = getConfiguredSecret_();
  if (!expected) return true;
  return String(providedSecret || "") === expected;
}

function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function lookupOrder_(orderCode) {
  var code = String(orderCode || "").trim();
  if (!code) {
    return jsonResponse_({ ok: false, error: "order_code wajib diisi." });
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(ORDERS_SHEET_NAME);
  if (!sheet) {
    return jsonResponse_({ ok: false, error: "Tab Orders belum dibuat." });
  }

  var values = sheet.getDataRange().getValues();
  if (values.length < 2) {
    return jsonResponse_({ ok: false, error: "Order tidak ditemukan." });
  }

  var headers = values[0].map(function (h) {
    return String(h || "").trim();
  });

  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      if (headers[c]) obj[headers[c]] = row[c];
    }
    if (String(obj.order_code || "").trim() === code) {
      return jsonResponse_({
        ok: true,
        order: {
          order_code: String(obj.order_code || ""),
          created_at: String(obj.created_at || ""),
          status: String(obj.status || "Menunggu bayar"),
          fulfillment: String(obj.fulfillment || ""),
          fulfillment_label: String(obj.fulfillment || ""),
          items_summary: String(obj.items_summary || ""),
          note: String(obj.note || ""),
          subtotal: Number(obj.subtotal || 0),
          payment_method: String(obj.payment_method || "manual_qris"),
          payment_status: String(obj.payment_status || "unpaid"),
          source: String(obj.source || "web")
        }
      });
    }
  }

  return jsonResponse_({ ok: false, error: "Order tidak ditemukan." });
}

/**
 * GET ?action=menu&secret=...
 * Mengembalikan seluruh baris menu dari tab `Menu` dalam format JSON.
 */
function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    if (!isAuthorized_(params.secret)) {
      return jsonResponse_({ ok: false, error: "Unauthorized" });
    }

    var action = params.action || "menu";
    if (action === "ping") {
      return jsonResponse_({ ok: true, service: "kinarasa-sheets" });
    }

    if (action === "order") {
      return lookupOrder_(params.code || params.order_code || "");
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(MENU_SHEET_NAME);
    if (!sheet) {
      return jsonResponse_({ ok: false, error: "Tab Menu belum dibuat. Jalankan setupKinarasaSheet()." });
    }

    var values = sheet.getDataRange().getValues();
    if (values.length < 2) {
      return jsonResponse_({ ok: true, items: [] });
    }

    var headers = values[0].map(function (h) {
      return String(h || "").trim();
    });

    var items = [];
    for (var i = 1; i < values.length; i++) {
      var row = values[i];
      var obj = {};
      for (var c = 0; c < headers.length; c++) {
        if (headers[c]) {
          obj[headers[c]] = row[c];
        }
      }
      if (String(obj.slug || "").trim()) {
        items.push(obj);
      }
    }

    return jsonResponse_({ ok: true, items: items });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  }
}

/**
 * POST { action: "create_order", secret: "...", order: { ... } }
 * Menambahkan 1 baris pesanan baru ke tab `Orders` secara aman dengan LockService.
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (!isAuthorized_(body.secret)) {
      return jsonResponse_({ ok: false, error: "Unauthorized" });
    }

    var order = body.order || {};
    if (!order.order_code || !order.customer_name || !order.customer_wa) {
      return jsonResponse_({ ok: false, error: "Data order tidak lengkap." });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(ORDERS_SHEET_NAME);
    if (!sheet) {
      setupKinarasaSheet();
      sheet = ss.getSheetByName(ORDERS_SHEET_NAME);
    }

    var nextRow = sheet.getLastRow() + 1;
    var waFormula =
      '=HYPERLINK("https://wa.me/"&E' +
      nextRow +
      '&"?text=Halo%20"&ENCODEURL(D' +
      nextRow +
      ')&"%2C%20konfirmasi%20pesanan%20Kinarasa%20"&A' +
      nextRow +
      ',"Chat WA")';

    var rowValues = [
      String(order.order_code),
      String(order.created_at || ""),
      String(order.status || "Menunggu bayar"),
      String(order.customer_name),
      "'" + String(order.customer_wa).replace(/\D/g, ""),
      waFormula,
      String(order.fulfillment_label || order.fulfillment || "Pickup"),
      String(order.address || ""),
      String(order.items_summary || ""),
      String(order.note || ""),
      Number(order.subtotal || 0),
      String(order.payment_method || "manual_qris"),
      String(order.payment_status || "unpaid"),
      String(order.payment_ref || ""),
      order.wa_verified ? "yes" : "no",
      String(order.source || "web")
    ];

    sheet.getRange(nextRow, 1, 1, rowValues.length).setValues([rowValues]);
    sheet.getRange(nextRow, 11).setNumberFormat('"Rp "#,##0');

    return jsonResponse_({ ok: true, row: nextRow, order_code: order.order_code });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/**
 * Jalankan fungsi ini SEKALI untuk membuat & memformat tab `Menu` dan `Orders`
 * lengkap dengan sample menu Kinarasa, checkbox stok, dropdown status, dan warna status.
 */
function setupKinarasaSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Setup Tab Menu
  var menuSheet = ss.getSheetByName(MENU_SHEET_NAME);
  if (!menuSheet) {
    menuSheet = ss.insertSheet(MENU_SHEET_NAME);
  }
  if (menuSheet.getLastRow() === 0) {
    menuSheet.getRange(1, 1, 1, MENU_HEADERS.length).setValues([MENU_HEADERS]);
    var sampleRows = getInitialMenuRows_();
    menuSheet.getRange(2, 1, sampleRows.length, MENU_HEADERS.length).setValues(sampleRows);
  }
  menuSheet.setFrozenRows(1);
  menuSheet
    .getRange(1, 1, 1, MENU_HEADERS.length)
    .setBackground("#F4DFD0")
    .setFontWeight("bold")
    .setFontColor("#2D231E");
  menuSheet.getRange(2, 4, Math.max(menuSheet.getLastRow() - 1, 1), 1).setNumberFormat('"Rp "#,##0');
  menuSheet.getRange(2, 5, Math.max(menuSheet.getLastRow() - 1, 20), 1).insertCheckboxes();
  menuSheet.setColumnWidth(1, 180);
  menuSheet.setColumnWidth(2, 220);
  menuSheet.setColumnWidth(3, 120);
  menuSheet.setColumnWidth(4, 100);
  menuSheet.setColumnWidth(5, 85);
  menuSheet.setColumnWidth(7, 320);

  // 2. Setup Tab Orders
  var ordersSheet = ss.getSheetByName(ORDERS_SHEET_NAME);
  if (!ordersSheet) {
    ordersSheet = ss.insertSheet(ORDERS_SHEET_NAME);
  }
  if (ordersSheet.getLastRow() === 0) {
    ordersSheet.getRange(1, 1, 1, ORDERS_HEADERS.length).setValues([ORDERS_HEADERS]);
  }
  ordersSheet.setFrozenRows(1);
  ordersSheet
    .getRange(1, 1, 1, ORDERS_HEADERS.length)
    .setBackground("#DCE9DE")
    .setFontWeight("bold")
    .setFontColor("#243B2B");

  // Dropdown validation for status column (C2:C1000)
  var statusRange = ordersSheet.getRange("C2:C1000");
  var statusRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(ORDER_STATUSES, true)
    .setAllowInvalid(false)
    .build();
  statusRange.setDataValidation(statusRule);

  // Conditional formatting colors so seller can scan orders quickly on mobile
  var rules = [
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo("Menunggu bayar")
      .setBackground("#FCE8D5")
      .setFontColor("#8A451C")
      .setRanges([statusRange])
      .build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo("Dibayar")
      .setBackground("#D9EFE0")
      .setFontColor("#1F5A34")
      .setRanges([statusRange])
      .build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo("Diproses")
      .setBackground("#DDEBF7")
      .setFontColor("#1E4B7A")
      .setRanges([statusRange])
      .build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo("Selesai")
      .setBackground("#EBE8E4")
      .setFontColor("#5B534D")
      .setRanges([statusRange])
      .build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo("Dibatalkan")
      .setBackground("#FADBD8")
      .setFontColor("#8B2626")
      .setRanges([statusRange])
      .build()
  ];
  ordersSheet.setConditionalFormatRules(rules);

  ordersSheet.setColumnWidth(1, 150);
  ordersSheet.setColumnWidth(2, 150);
  ordersSheet.setColumnWidth(3, 145);
  ordersSheet.setColumnWidth(4, 140);
  ordersSheet.setColumnWidth(5, 135);
  ordersSheet.setColumnWidth(6, 95);
  ordersSheet.setColumnWidth(7, 170);
  ordersSheet.setColumnWidth(8, 220);
  ordersSheet.setColumnWidth(9, 340);
  ordersSheet.setColumnWidth(10, 180);
  ordersSheet.setColumnWidth(11, 115);
}

function getInitialMenuRows_() {
  var cwieOpts = JSON.stringify([
    {
      id: "pedas",
      name: "Level Pedas",
      type: "single",
      required: true,
      default: "pedas-sedang",
      choices: [
        { id: "tidak-pedas", label: "Tidak Pedas", price_delta: 0 },
        { id: "pedas-sedang", label: "Pedas Sedang", price_delta: 0 },
        { id: "pedas-mantap", label: "Pedas Mantap", price_delta: 0 },
        { id: "extra-pedas", label: "Extra Pedas (Chili Oil)", price_delta: 2000 }
      ]
    },
    {
      id: "kuah",
      name: "Penyajian Kuah",
      type: "single",
      required: true,
      default: "kuah-pisah",
      choices: [
        { id: "kuah-pisah", label: "Kuah Pisah", price_delta: 0 },
        { id: "kuah-campur", label: "Kuah Campur", price_delta: 0 }
      ]
    },
    {
      id: "topping",
      name: "Ekstra Topping",
      type: "multi",
      required: false,
      choices: [
        { id: "pangsit-goreng", label: "Pangsit Goreng (2 pcs)", price_delta: 4000 },
        { id: "bakso-sapi", label: "Bakso Sapi (2 pcs)", price_delta: 5000 },
        { id: "ayam-ekstra", label: "Ayam Cincang Ekstra", price_delta: 6000 },
        { id: "telur-rebus", label: "Telur Rebus", price_delta: 4000 }
      ]
    }
  ]);

  var kopiIcedOpts = JSON.stringify([
    {
      id: "ukuran",
      name: "Ukuran",
      type: "single",
      required: true,
      default: "reguler",
      choices: [
        { id: "reguler", label: "Reguler (12oz)", price_delta: 0 },
        { id: "large", label: "Large (16oz)", price_delta: 4000 }
      ]
    },
    {
      id: "gula",
      name: "Level Gula",
      type: "single",
      required: true,
      default: "normal-sugar",
      choices: [
        { id: "normal-sugar", label: "Normal Sugar", price_delta: 0 },
        { id: "less-sugar", label: "Less Sugar", price_delta: 0 },
        { id: "no-sugar", label: "No Sugar", price_delta: 0 }
      ]
    },
    {
      id: "es",
      name: "Level Es",
      type: "single",
      required: true,
      default: "normal-ice",
      choices: [
        { id: "normal-ice", label: "Normal Ice", price_delta: 0 },
        { id: "less-ice", label: "Less Ice", price_delta: 0 }
      ]
    },
    {
      id: "addon-kopi",
      name: "Add-on Kopi",
      type: "multi",
      required: false,
      choices: [
        { id: "oat-milk", label: "Ganti Oat Milk", price_delta: 6000 },
        { id: "extra-shot", label: "Extra Espresso Shot", price_delta: 5000 }
      ]
    }
  ]);

  var kopiTempOpts = JSON.stringify([
    {
      id: "suhu",
      name: "Suhu",
      type: "single",
      required: true,
      default: "iced",
      choices: [
        { id: "iced", label: "Iced (Dingin)", price_delta: 0 },
        { id: "hot", label: "Hot (Panas)", price_delta: 0 }
      ]
    },
    {
      id: "ukuran",
      name: "Ukuran",
      type: "single",
      required: true,
      default: "reguler",
      choices: [
        { id: "reguler", label: "Reguler (12oz)", price_delta: 0 },
        { id: "large", label: "Large (16oz)", price_delta: 4000 }
      ]
    },
    {
      id: "gula",
      name: "Level Gula",
      type: "single",
      required: true,
      default: "normal-sugar",
      choices: [
        { id: "normal-sugar", label: "Normal Sugar", price_delta: 0 },
        { id: "less-sugar", label: "Less Sugar", price_delta: 0 },
        { id: "no-sugar", label: "No Sugar", price_delta: 0 }
      ]
    },
    {
      id: "addon-kopi",
      name: "Add-on Kopi",
      type: "multi",
      required: false,
      choices: [
        { id: "oat-milk", label: "Ganti Oat Milk", price_delta: 6000 },
        { id: "extra-shot", label: "Extra Espresso Shot", price_delta: 5000 }
      ]
    }
  ]);

  var sausOpts = JSON.stringify([
    {
      id: "saus",
      name: "Pilihan Saus",
      type: "single",
      required: true,
      default: "sambal-manis",
      choices: [
        { id: "sambal-manis", label: "Sambal Manis", price_delta: 0 },
        { id: "chili-oil", label: "Chili Oil Kinarasa", price_delta: 2000 }
      ]
    }
  ]);

  var paketOpts = JSON.stringify([
    JSON.parse(cwieOpts)[0],
    JSON.parse(cwieOpts)[1],
    JSON.parse(kopiIcedOpts)[1],
    JSON.parse(kopiIcedOpts)[2]
  ]);

  return [
    ["cwie-mie-original", "Cwie Mie Original", "Cwie Mie", 18000, true, "Best Seller", "Mie tipis kenyal dengan taburan ayam cincang gurih, selada segar, acar timun, pangsit rebus, dan kuah kaldu hangat.", cwieOpts, "/assets/cwie-mie.jpg", 1],
    ["cwie-mie-bakso", "Cwie Mie Bakso Komplit", "Cwie Mie", 24000, true, "Favorit", "Porsi komplit cwie mie original dilengkapi 3 bakso sapi kenyal, pangsit goreng renyah, dan kuah kaldu gurih.", cwieOpts, "/assets/cwie-mie.jpg", 2],
    ["cwie-mie-jamur", "Cwie Mie Ayam Jamur", "Cwie Mie", 22000, true, "", "Cwie mie hangat dengan topping tumisan ayam jamur manis-gurih rumahan yang lembut dan wangi.", cwieOpts, "/assets/cwie-mie.jpg", 3],
    ["cwie-mie-yamin", "Cwie Mie Yamin Manis", "Cwie Mie", 20000, true, "", "Racikan mie yamin kecap manis gurih dengan taburan ayam cincang, bawang goreng, dan kuah kaldu terpisah.", cwieOpts, "/assets/cwie-mie.jpg", 4],
    ["cwie-mie-keju-pedas", "Cwie Mie Chili Oil Keju", "Cwie Mie", 26000, false, "Seasonal", "Cwie mie pedas chili oil dengan saus keju creamy (stok harian terbatas).", cwieOpts, "/assets/cwie-mie.jpg", 5],
    ["es-kopi-susu-kinarasa", "Es Kopi Susu Kinarasa", "Kopi", 18000, true, "Best Seller", "Espresso house blend, susu segar creamy, dan gula aren organik lembut — manis seimbang buat teman makan mie.", kopiIcedOpts, "/assets/kopi-susu.jpg", 6],
    ["americano", "Americano", "Kopi", 15000, true, "", "Double shot espresso arabica blend dengan karakter clean, nutty, dan aftertaste cokelat ringan.", kopiTempOpts, "/assets/kopi-susu.jpg", 7],
    ["caffe-latte", "Caffe Latte", "Kopi", 20000, true, "", "Espresso halus berpadu susu segar silky tanpa sirup tambahan, nikmat diminum panas maupun dingin.", kopiTempOpts, "/assets/kopi-susu.jpg", 8],
    ["pandan-cream-latte", "Pandan Cream Latte", "Kopi", 22000, true, "Signature", "Kopi susu wangi pandan alami dengan lapisan cream lembut yang ringan dan harum.", kopiIcedOpts, "/assets/kopi-susu.jpg", 9],
    ["matcha-latte", "Matcha Latte (Non-Kopi)", "Kopi", 22000, true, "", "Uji matcha lembut dengan susu creamy untuk pilihan non-kopi yang menenangkan.", kopiTempOpts, "/assets/kopi-susu.jpg", 10],
    ["pangsit-goreng-porsi", "Pangsit Goreng Isi Ayam (5 pcs)", "Pendamping", 14000, true, "", "Kulit pangsit renyah berisi ayam berbumbu dengan cocolan sambal manis atau chili oil.", sausOpts, "/assets/cwie-mie.jpg", 11],
    ["paket-mie-kopi", "Paket Hemat Cwie Mie + Kopi Susu", "Paket Hemat", 33000, true, "Hemat Rp 3rb", "1 porsi Cwie Mie Original + 1 cup Es Kopi Susu Kinarasa (Reguler). Pilihan paling pas untuk makan siang.", paketOpts, "/assets/cwie-mie.jpg", 12]
  ];
}
