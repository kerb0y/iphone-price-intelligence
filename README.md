# Harga Ambil, iPhone Price Intelligence (slice MVP lokal)

Alat kerja pedagang iPhone Indonesia: referensi estimasi jual cepat, batas harga
ambil deterministik, hitung profit per unit, dan catatan stok.

## Stack yang dipilih

- Next.js dan TypeScript, monolit modular. Satu aplikasi untuk tampilan dan
  logika, batas modul jelas di `src/lib` (analytics) dan `src/data` (seed).
- PostgreSQL direncanakan untuk production, dengan Prisma sebagai layer data.
  Slice lokal pertama ini sengaja belum memakai database server supaya bisa
  langsung diuji tanpa biaya dan tanpa login.
- Seed referensi: `src/data/seed.json`, dibuat dari
  `../data/syihab-store-resmi-2026-12-30.csv` (95 baris estimasi jual cepat
  Syihab Store, status Resmi, storage 128GB ke atas, diambil 30 Desember 2026).
  File CSV sumber tidak diubah oleh aplikasi.
- Inventory tersimpan di localStorage browser dengan kunci `ipi-inventory-v1`.
  Mulai kosong, tanpa data contoh.

Dependency hanya next, react, react-dom, typescript, dan types. Tidak ada
library UI, tidak ada CSS framework.

## Cara jalan lokal

```bash
cd ~/workspace/projects/iphone-price-intelligence/app
npm install
npm test
npm run dev
```

Buka http://localhost:3000 di browser. Untuk build production lokal:

```bash
npm run build
npm run start
```

## Yang sudah jalan di slice ini

1. Ringkasan: jumlah referensi seed, modal tertahan, profit terealisasi, stok
   tersedia, stok paling lama mengendap.
2. Referensi harga: cari model, filter storage, urut harga, dari 95 baris seed,
   lengkap dengan sumber, tanggal ambil, dan label kondisi tidak dispesifikasikan.
3. Batas harga ambil: pilih model dan storage, isi penawaran, biaya langsung,
   target profit, cadangan risiko. Hasilnya batas aman, selisih terhadap
   penawaran, status layak, negosiasi, atau terlalu mahal, plus rincian asumsi.
   Hitungan deterministik, bukan AI dan bukan harga pasar pasti.
4. Hitung profit: profit kotor, profit bersih, ROI, harga break-even.
5. Stok lokal: tambah unit, tandai terjual dengan harga jual, hapus dengan
   konfirmasi dua langkah, tersimpan di localStorage, keadaan kosong jelas.
6. Analytics terpisah di `src/lib/analytics.ts` dengan unit test di
   `tests/analytics.test.mjs` untuk profit, ROI, break-even, harga ambil
   maksimum, status penawaran, dan ringkasan inventory.

## Batas MVP ini, belum jadi

- Belum ada autentikasi, workspace, atau SaaS multi-user.
- Belum ada PostgreSQL dan Prisma yang berjalan. Itu rencana production,
  bukan yang dipakai slice ini.
- Stok hanya hidup di satu browser. Ganti perangkat atau hapus data browser
  berarti catatan hilang.
- Belum ada impor CSV, supplier, transaksi terpisah, atau riwayat harga.
- Belum ada AI assistant. Angka dihitung analytics engine, dan slice ini
  memang belum punya lapisan penjelasan AI.
- Jangkar harga hanya satu sumber (Syihab Store) dan kondisinya tidak
  dispesifikasikan. Belum layak disebut harga pasar.

## Langkah production berikutnya

1. Skema Prisma untuk workspace, user, inventory unit, transaksi, supplier,
   dan price reference, dengan isolasi workspace_id di setiap query.
2. Autentikasi dan peran pemilik serta staf.
3. Migrasi stok localStorage ke database lewat impor CSV berpratinjau.
4. Referensi harga multi-sumber dengan status verifikasi dan riwayat, supaya
   estimasi bisa menampilkan rentang dan tingkat keyakinan.
5. Tes isolasi workspace, audit aksesibilitas ponsel, backup dan uji
   pemulihan, lalu deploy dan verifikasi versi live dari akun pengguna.
