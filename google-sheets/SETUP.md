# Setup Google Sheets Kinarasa (5 Menit)

Dashboard penjual Kinarasa berjalan penuh di Google Sheets — tanpa perlu bikin admin panel web atau setup GCP Service Account.

## Langkah 1 — Buat Google Sheet Baru
1. Buka [sheets.new](https://sheets.new) dan beri nama file: **`Kinarasa — Menu & Orders`**.
2. Klik menu **Extensions → Apps Script**.
3. Hapus isi default `Code.gs`, lalu **salin seluruh isi file [`google-sheets/Code.gs`](./Code.gs)** dan simpan (`Ctrl+S` / `Cmd+S`).

## Langkah 2 — Inisialisasi Tab `Menu` & `Orders` Otomatis
1. Di toolbar atas editor Apps Script, pilih fungsi **`setupKinarasaSheet`** lalu klik **Run**.
2. Izinkan akses spreadsheet saat popup Google muncul (*Review permissions → Advanced → Go to project → Allow*).
3. Kembali ke Google Sheets — dua tab sudah siap otomatis:
   - **`Menu`**: berisi sample menu Cwie Mie & Kopi dengan **checkbox kolom `available`** (tinggal centang/hapus centang di HP untuk update stok harian!).
   - **`Orders`**: siap menampung order baru lengkap dengan **dropdown status** (`Menunggu bayar`, `Dibayar`, `Diproses`, `Selesai`, `Dibatalkan`), **pewarnaan otomatis**, dan link 1-klik **`Chat WA`** ke nomor pembeli.

## Langkah 3 — Pasang Secret & Deploy Web App
1. Di Apps Script, klik ikon roda gigi **Project Settings → Script Properties → Add script property**:
   - Property: `API_SECRET`
   - Value: isi password acak (mis. `knr-secret-2026-xyz`)
2. Klik tombol biru **Deploy → New deployment**:
   - Select type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
3. Klik **Deploy**, lalu salin **Web app URL** (`https://script.google.com/macros/s/.../exec`).

## Langkah 4 — Hubungkan ke Cloudflare Pages (`kinarasa.antechan.tech`)
Masuk ke Cloudflare Dashboard → project Pages **`kinarasa-web`** → **Settings → Environment variables**, lalu isi:

| Variable | Contoh Nilai |
| :--- | :--- |
| `SHEETS_WEBHOOK_URL` | `https://script.google.com/macros/s/.../exec` |
| `SHEETS_SECRET` | `knr-secret-2026-xyz` *(sama dengan `API_SECRET`)* |
| `SELLER_WA` | `6281234567890` *(nomor WA Kinarasa tanpa `+`)* |
| `BANK_NAME` | `BCA` |
| `BANK_ACCOUNT_NUMBER` | `1234567890` |
| `BANK_ACCOUNT_HOLDER` | `Nama Pemilik Kinarasa` |
| `QRIS_IMAGE_URL` | `/assets/qris-kinarasa.jpg` *(setelah upload gambar QRIS asli ke `public/assets/`)* |

Redeploy sekali → selesai! Setiap perubahan harga/checkbox stok di tab **`Menu`** akan otomatis terbaca oleh web & ChatGPT (maksimal jeda cache 30 detik), dan setiap pesanan pembeli langsung muncul sebagai baris baru di tab **`Orders`**.

Jika kamu memperbarui `Code.gs` setelah deploy pertama (misalnya agar `GET /api/orders/:code` bisa membaca status pesanan), buat **New deployment** lagi atau kelola deployment yang ada, lalu pastikan `SHEETS_WEBHOOK_URL` tetap mengarah ke Web App terbaru.
