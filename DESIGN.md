# DESIGN.md

Reading this as: alat kerja harian pedagang iPhone Indonesia, bahasa visual buku kas etalase, dial ENERGY 2 / RHYTHM 2 / MOTION 1.

## Identitas

- Kertas hangat `#f5efe3` sebagai latar, tinta hijau sangat tua `#1d2a22` untuk teks, hijau etalase `#175c3a` sebagai warna utama, kuning kunyit `#c47b12` hanya untuk penanda keputusan dan stok lama, merah bata `#a83226` hanya untuk status terlalu mahal dan hapus.
- Judul memakai Georgia, serif nota toko yang terasa dicetak, bukan font startup generik. Isi memakai font sistem agar cepat dan terbaca di ponsel murah. Angka uang memakai tabular numbers supaya kolom rupiah sejajar seperti buku kas.
- Garis pemisah tipis dan bidang datar, radius kecil 8 sampai 12px, tanpa gradasi, tanpa kaca buram, tanpa bayangan melayang. Kesan yang dicari adalah catatan toko yang rapi, bukan dashboard SaaS template.
- Istilah memakai bahasa pedagang: harga ambil, harga lepas, modal tertahan, stok mengendap, dana cair. Bukan bahasa pemasaran.

## Komposisi

- Mobile-first. Satu kolom, navigasi tab lengket di atas yang bisa digeser menyamping, target sentuh minimal 44px, tidak ada gulir horizontal.
- Layar pertama menjawab tiga hal: modal tertahan berapa, stok tersedia berapa, unit mana yang paling lama mengendap.
- Referensi harga berbentuk daftar baris seperti daftar harga tempel di etalase, bukan grid kartu seragam.
- Hasil hitungan selalu menampilkan rumus dan asumsi di bawah angka, supaya pedagang bisa memeriksa, bukan percaya buta.

## Aturan kejujuran

- Angka seed selalu dilabeli estimasi jual cepat Syihab Store, status Resmi, kondisi tidak dispesifikasikan, lengkap dengan tanggal ambil.
- Tidak ada statistik pengguna, testimoni, atau klaim akurasi.
- Keadaan kosong ditampilkan apa adanya. Stok mulai kosong, bukan diisi data contoh.
- Setiap kontrol berfungsi. Tidak ada tombol pajangan.
