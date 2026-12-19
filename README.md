# Kinarasa — AI-Agent-Friendly Online Shop PoC

PoC toko online UMKM **Kinarasa (Cwie Mie & Kopi)** yang dirancang agar bisa dibaca dengan akurat oleh AI agent (ChatGPT, Claude, Gemini) hanya lewat satu link, ramah bagi pembeli manusia dengan tampilan **soft pastel**, mencatat pesanan langsung ke **Google Sheets**, dan menyelesaikan konfirmasi pembayaran manual lewat **WhatsApp (`wa.me`)**.

## Alur Utama (End-to-End)

1. **Belanja lewat ChatGPT / AI Agent:**
   - Pembeli menempel link `https://kinarasa.antechan.tech` ke ChatGPT.
   - Halaman utama (`/`) di-render penuh dari server (**SSR HTML + `JSON-LD` `schema.org/Menu`**), didukung **`/llms.txt`** dan **`/menu.json`**, sehingga AI langsung membaca hanya menu **`available: true`**, opsi gratis/berbayar, harga, dan jam buka (`10:00–21:00 WIB`).
   - AI menghasilkan link checkout siap klik:
     `/checkout?items=cwie-mie-original:1:pedas-mantap+pangsit-goreng,es-kopi-susu-kinarasa:1:less-sugar&note=kuah+pisah&src=ai`
2. **Validasi Anti-Halusinasi & Sesi WhatsApp:**
   - Saat pembeli klik link tersebut (atau checkout dari katalog web langsung), server memvalidasi ulang setiap item, stok tersedia, dan total harga Rupiah.
   - Pembeli mengisi **Nama + Nomor HP/WA** (sebagai pembeda sesi), pilih **Pickup / Delivery** (*ongkir konfirmasi WA*), dan metode bayar manual (**QRIS Statis / Transfer Bank**).
3. **Dashboard Penjual di Google Sheets + Konfirmasi WA:**
   - `POST /api/orders` menyimpan baris baru ke tab **`Orders`** Google Sheets lengkap dengan `Kode Order` (`KNR-YYMMDD-XXXX`), nomor WA pembeli, tombol 1-klik `Chat WA`, dan dropdown status (`Menunggu bayar` → `Dibayar` → `Diproses` → `Selesai`).
   - Pembeli melihat QRIS statis / rekening transfer dan langsung membuka `wa.me` dengan ringkasan pesanan + kode order terisi otomatis.

## Menjalankan Lokal (Zero Dependencies)

Butuh Node.js >= 20:

```bash
npm run dev
```

Buka `http://127.0.0.1:8788`:
- `/` — Halaman katalog soft pastel SSR (dengan tombol **Coba Pesan via ChatGPT**)
- `/checkout` — Halaman checkout & konfirmasi QRIS + WA
- `/sandbox-orders` — Simulasi lokal tab `Orders` Google Sheets (aktif otomatis jika `SHEETS_WEBHOOK_URL` belum diisi)
- `/llms.txt` — Panduan & katalog live ramah AI agent
- `/menu.json` / `/api/menu?available=1` — JSON menu terstruktur
- `/openapi.json` — Spesifikasi OpenAPI 3.1 (siap untuk Custom GPT Actions / Fase 2 MCP)
- `/robots.txt` — Mengizinkan crawler AI (`ChatGPT-User`, `OAI-SearchBot`, `ClaudeBot`, `PerplexityBot`)

Jalankan automated test:

```bash
npm test
```

## Menghubungkan ke Google Sheets Asli (5 Menit)

Ikuti panduan lengkap di [`google-sheets/SETUP.md`](./google-sheets/SETUP.md) menggunakan skrip siap salin [`google-sheets/Code.gs`](./google-sheets/Code.gs).

## Deploy ke Cloudflare Pages (`kinarasa.antechan.tech`)

1. Buka Cloudflare Dashboard → **Workers & Pages → Create → Pages → Connect to Git** → pilih `dwikifd/kinarasa-web`.
2. Pengaturan build:
   - Production branch: `main`
   - Build command: *(kosongkan)*
   - Build output directory: `public` *(Cloudflare otomatis membundel `functions/[[path]].js`)*
3. Tambahkan **Environment variables** di **Settings → Environment variables**:
   - `SHEETS_WEBHOOK_URL` — Web App URL dari Google Apps Script
   - `SHEETS_SECRET` — sama dengan `API_SECRET` di Script Properties
   - `SELLER_WA` — nomor WhatsApp Kinarasa (format `628xxxxxxxxxx`)
   - `QRIS_IMAGE_URL` — path/URL gambar QRIS statis asli (contoh: `/assets/qris-kinarasa.jpg`)
   - `BANK_NAME`, `BANK_ACCOUNT_NUMBER`, `BANK_ACCOUNT_HOLDER` — rekening transfer Kinarasa
4. Hubungkan Custom Domain **`kinarasa.antechan.tech`** di tab Custom Domains.
5. **Penting untuk ChatGPT:** Pastikan **Cloudflare Bot Fight Mode / Managed Challenge** tidak memblokir `ChatGPT-User` / `OAI-SearchBot` pada subdomain `kinarasa.antechan.tech`.

## Kesiapan Fase 2 (Sudah Disiapkan Tanpa Over-Engineering)

- **QRIS Dinamis Otomatis:** `src/adapters/payment.js` + kolom `payment_method`, `payment_status`, `payment_ref` di Google Sheets siap menerima integrasi payment gateway & webhook.
- **Otentikasi Reverse-OTP WhatsApp:** `src/adapters/session.js` + kolom `wa_verified` siap disisipkan challenge code WA Cloud API.
- **Remote MCP Server / Multi-Seller:** `src/config/store.js` (`store_id`) dan `src/adapters/storage.js` terpisah dari UI sehingga mudah dibungkus menjadi 1 MCP Server multi-UMKM.
