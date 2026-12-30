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
  `data referensi awal` (95 baris estimasi jual cepat
  pihak ketiga, status Resmi, storage 128GB ke atas, diambil 30 Desember 2026).
  File CSV sumber tidak diubah oleh aplikasi.
- Inventory tersimpan di localStorage browser dengan kunci `ipi-inventory-v1`.
  Supplier memakai kunci `ipi-suppliers-v1`, riwayat transaksi tercatat memakai
  `ipi-transactions-v1`. Semua mulai kosong, tanpa data contoh. Data inventory
  lama tanpa `supplierId` dinormalisasi aman saat dibaca.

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
5. Stok lokal: tambah, edit, tandai terjual dengan harga jual, dan hapus unit
   dengan konfirmasi dua langkah. Unit dapat terhubung ke supplier opsional
   dan daftar stok dapat difilter berdasarkan supplier.
6. Supplier lokal: tambah, edit, dan hapus supplier dengan nama unik, kota,
   catatan kualitas, dan catatan tempo pembayaran. Kontak, rekening, dan IMEI
   lengkap tidak diminta. Menghapus supplier melepaskan hubungan unitnya.
7. Riwayat transaksi lokal: pembelian dicatat saat unit ditambah atau diimpor,
   penjualan dicatat saat unit terjual. Transaksi data lama diturunkan hanya
   bila tanggal dan nominalnya ada, lalu dilabeli sebagai turunan catatan lama.
8. Impor CSV inventory dengan template unduhan, pratinjau, validasi baris,
   deteksi kode duplikat, dan tombol simpan eksplisit. Baris invalid tidak ikut
   disimpan. Supplier baru dari CSV dibuat hanya setelah pengguna menyimpan.
9. Ekspor CSV inventory saat ini sebagai file unduhan nyata, termasuk nama
   supplier dan data penjualan.
10. Analytics terpisah di `src/lib/analytics.ts`. Logika supplier, transaksi,
    dan CSV murni berada di `src/lib/foundation.ts`. Unit test mencakup
    profit, ROI, break-even, harga ambil maksimum, status penawaran, ringkasan
    inventory, supplier, migrasi unit lama, transaksi turunan, parser CSV,
    validasi impor, dan ekspor CSV.

## Batas MVP ini, belum jadi

- Belum ada autentikasi, workspace, atau SaaS multi-user.
- Belum ada PostgreSQL dan Prisma yang berjalan. Itu rencana production,
  bukan yang dipakai slice ini.
- Stok, supplier, dan transaksi hanya hidup di satu browser. Ganti perangkat
  atau hapus data browser berarti catatan hilang.
- Belum ada riwayat harga multi-sumber. Riwayat transaksi lokal bukan ledger
  akuntansi server dan belum punya audit perubahan antarperangkat.
- Belum ada AI assistant. Angka dihitung analytics engine, dan slice ini
  memang belum punya lapisan penjelasan AI.
- Jangkar harga hanya satu sumber (pihak ketiga) dan kondisinya tidak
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
