# Kinarasa — AI-Agent-Friendly Online Shop PoC

PoC toko online UMKM **Kinarasa (Cwie Mie & Kopi)** yang dirancang agar bisa dibaca dengan akurat oleh AI agent (ChatGPT, Claude, Gemini) hanya lewat satu link, ramah bagi pembeli manusia dengan tampilan **soft pastel**, mencatat pesanan langsung ke **Google Sheets**, dan menyelesaikan konfirmasi pembayaran manual lewat **WhatsApp (`wa.me`)**.

## Alur Utama (End-to-End)

1. **Belanja lewat ChatGPT / AI Agent:**
   - Pembeli memilih **Pesan via AI** lalu membuka aplikasi pilihannya atau menyalin prompt. AI membaca `/llms.txt` sekali untuk menampilkan menu yang tersedia, harga, pilihan per item, dan biaya tambahan.
   - AI mengonfirmasi pesanan dan perkiraan subtotal dari data yang sama. Gunakan `POST /api/quote` atau MCP `quote_cart` hanya jika pembeli mengizinkan permintaan tambahan.
   - Setelah pembeli setuju, AI memberikan satu link checkout dengan `src` sesuai prompt. Sertakan `note` hanya jika ada catatan untuk dapur. Nomor HP dan alamat diisi di halaman checkout.
   - Contoh pesanan pickup dari ChatGPT (Rp61.000 pada menu contoh)
     `/checkout?items=cwie-mie-bakso:1:pedas-sedang+kuah-pisah,cwie-mie-jamur:1:pedas-sedang+kuah-pisah,americano:1:iced+reguler+no-sugar&fulfillment=pickup&src=chatgpt`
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
- `/` — Halaman katalog soft pastel SSR (dengan aksi **Pesan via AI**: pilih ChatGPT, Gemini, Muse, Claude, atau Perplexity, lalu buka aplikasinya atau salin prompt). `HEAD /` = 200. `Accept: text/markdown` atau `text/plain` mengembalikan panduan `/llms.txt`.
- `/checkout` — Halaman checkout & konfirmasi QRIS + WA (`fulfillment=pickup|delivery`, banner jika `src` dari asisten AI)
- `/sandbox-orders` — Simulasi lokal tab `Orders` Google Sheets (aktif otomatis jika `SHEETS_WEBHOOK_URL` belum diisi)
- `/llms.txt` / `/llms-full.txt` — Panduan & katalog live ramah AI agent
- `/menu.json` / `/api/menu?available=1` — JSON menu terstruktur
- `POST /api/quote` — Validasi keranjang + `checkout_url` tanpa membuat pesanan
- `GET /api/orders/:code` — Status pesanan tanpa nomor HP/alamat
- `/mcp` — Remote MCP Streamable HTTP (`initialize`, `tools/list`, `tools/call`)
- `/openapi.json` — Spesifikasi OpenAPI 3.1
- `/robots.txt` / `/sitemap.xml` / `/.well-known/agent-card.json` — Discovery untuk crawler & AI fetcher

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
- **Remote MCP Server / Multi-Seller:** endpoint `/mcp` sudah aktif untuk 1 toko (`get_menu`, `quote_cart`, `build_checkout_link`, `create_order`, `get_order_status`). `src/config/store.js` (`store_id`) dan `src/adapters/storage.js` tetap terpisah dari UI agar siap multi-UMKM.
