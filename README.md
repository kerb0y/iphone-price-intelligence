# Harga Ambil, iPhone Price Intelligence (slice MVP lokal)

Alat kerja pedagang iPhone Indonesia: referensi estimasi jual cepat, audit
jangkar, batas harga ambil deterministik, hitung profit per unit, catatan stok,
prioritas stok lama, dan metrik supplier lokal.

## Stack yang dipilih

- Next.js dan TypeScript, monolit modular. Satu aplikasi untuk tampilan dan
  logika, batas modul jelas di `src/lib` (analytics, foundation, intelligence)
  dan `src/data` (seed).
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
    dan CSV murni berada di `src/lib/foundation.ts`. Intelligence deterministik
    murni berada di `src/lib/intelligence.ts`.
11. Audit 95 jangkar dengan dua aturan sempit: storage lebih besar tidak boleh
    sama atau lebih rendah dari storage tepat di bawahnya dalam model yang
    sama, dan varian Pro tidak boleh lebih rendah dari reguler pada generasi
    serta storage yang sama. Snapshot saat ini menghasilkan 4 temuan perlu cek,
    termasuk iPhone 16 512GB yang sama dengan 256GB pada Rp13.500.000 dan
    iPhone 13 Pro 128GB Rp7.000.000 yang berada di bawah iPhone 13 128GB
    Rp7.300.000. Data seed tidak diubah atau dihapus.
12. Baca satu model: selisih antar-storage dalam rupiah dan persen, posisi
    terhadap generasi sebelum dan sesudah serta varian terdekat pada storage
    sama bila tetangga itu ada, dan label keyakinan rendah karena baru satu
    snapshot estimasi jual cepat dengan kondisi tidak dispesifikasikan.
13. Analyzer memberi peringatan bila kombinasi terpilih terlibat temuan audit
    dan menampilkan rentang keputusan dari asumsi pengguna: batas aman penuh,
    target tetap bila cadangan risiko dilepas, dan titik impas terhadap jangkar
    setelah biaya langsung. Rentang ini bukan rentang harga pasar.
14. Stok lama untuk unit tersedia: bucket di bawah 14 hari, 14 sampai 29 hari,
    30 sampai 59 hari, dan 60 hari ke atas, lengkap dengan jumlah unit dan
    modal tertahan per bucket. Prioritas lepas diurutkan dari umur lalu modal,
    membandingkan target dengan jangkar model dan storage sama, lalu memberi
    saran tahan harga, cek ulang target, atau pertimbangkan turunkan target
    beserta alasan angka. Harga tidak diubah otomatis.
15. Supplier intelligence dasar dari unit lokal yang terhubung: unit dibeli,
    unit terjual, profit terealisasi, rata-rata hari sampai terjual dari tanggal
    valid, dan modal stok tersedia. Supplier tanpa unit terkait tidak diberi
    metrik atau skor kualitas buatan.
16. Unit test mencakup profit, ROI, break-even, harga ambil maksimum, status
    penawaran, ringkasan inventory, supplier, migrasi unit lama, transaksi
    turunan, parser CSV, validasi impor, ekspor CSV, audit anomali, selisih
    storage, posisi harga, rentang keputusan, tingkat umur stok, prioritas
    stok lama, dan agregasi supplier.

## Batas MVP ini, belum jadi

- Belum ada autentikasi, workspace, atau SaaS multi-user.
- Belum ada PostgreSQL dan Prisma yang berjalan. Itu rencana production,
  bukan yang dipakai slice ini.
- Stok, supplier, dan transaksi hanya hidup di satu browser. Ganti perangkat
  atau hapus data browser berarti catatan hilang.
- Belum ada riwayat harga multi-sumber atau tren waktu. Audit dan posisi harga
  hanya membaca satu snapshot. Riwayat transaksi lokal bukan ledger
  akuntansi server dan belum punya audit perubahan antarperangkat.
- Belum ada AI assistant. Angka dihitung analytics engine, dan slice ini
  memang belum punya lapisan penjelasan AI.
- Jangkar harga hanya satu sumber (pihak ketiga) dan kondisinya tidak
  dispesifikasikan. Belum layak disebut harga pasar. Empat temuan audit adalah
  penanda perlu cek, bukan bukti pasti bahwa angka sumber salah.

## Langkah production berikutnya

1. Skema Prisma untuk workspace, user, inventory unit, transaksi, supplier,
   dan price reference, dengan isolasi workspace_id di setiap query.
2. Autentikasi dan peran pemilik serta staf.
3. Migrasi stok localStorage ke database lewat impor CSV berpratinjau.
4. Referensi harga multi-sumber dengan status verifikasi dan riwayat, supaya
   estimasi bisa menampilkan rentang dan tingkat keyakinan.
5. Tes isolasi workspace, audit aksesibilitas ponsel, backup dan uji
   pemulihan, lalu deploy dan verifikasi versi live dari akun pengguna.
