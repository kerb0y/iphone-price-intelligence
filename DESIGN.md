# DESIGN.md

Reading this as: alat kerja harian pedagang iPhone Indonesia yang mengambil keputusan dari ponsel, bahasa visual nota dagang dan buku kas etalase, dial ENERGY 2 / RHYTHM 2 / MOTION 1.

Mode antislop: during, dipilih Ade pada 30 Desember 2026. Aturan diterapkan saat UI dibangun, lalu Delivery Gate ditulis di `ANTISLOP.md`.

## Keputusan dan alasannya

- Nota dagang menjadi motif utama karena pekerjaan pengguna adalah mencatat modal, harga ambil, harga lepas, dan stok yang belum bergerak. Garis ganda, garis putus-putus, nomor urut bagian, dan cap status meniru benda kerja itu tanpa ilustrasi tempelan.
- Angka rupiah adalah tokoh utama. Modal tertahan dan batas harga ambil tampil paling besar, memakai angka tabular, dan tidak bersaing dengan ikon atau dekorasi.
- Kertas `#f3ecdc`, tinta `#1c2a20`, hijau etalase `#14532d`, kuning kunyit `#9a6206`, dan merah bata `#9f2d20` membentuk palet toko fisik. Hijau dipakai untuk tindakan dan keputusan aman, kuning untuk stok lama dan wilayah negosiasi, merah hanya untuk terlalu mahal dan hapus.
- Judul memakai Georgia karena terasa seperti cap dan nota cetak. Isi memakai font sistem agar cepat dibuka dan tetap terbaca di ponsel kelas menengah. Label tidak memakai kapital berjarak lebar sebagai hiasan.
- Radius kecil 4 sampai 8px membedakan nota dan tombol dari kartu SaaS yang serba membulat. Bayangan keras hanya pada tombol utama dan cap hasil, sebagai tanda tinta yang ditekan, bukan efek melayang.
- Navigasi bawah di ponsel menaruh lima pekerjaan utama dalam jangkauan jempol. Di desktop navigasi berubah menjadi rel kiri, sedangkan isi memakai dua kolom asimetris pada ringkasan dan formulir, jadi desktop bukan versi ponsel yang diperlebar.
- Referensi harga berbentuk daftar tempel etalase. Model dan storage dibaca dulu, harga sejajar di kanan, sumber dan batas data tetap terlihat pada setiap kelompok hasil.
- Hasil hitungan berbentuk cap keputusan. Status, angka besar, selisih terhadap penawaran, rincian pengurangan, dan asumsi dibaca dalam satu urutan.
- Gerakan hanya umpan balik tekan dan fokus. Tidak ada animasi masuk berurutan karena pedagang membuka alat ini untuk memutuskan, bukan menonton presentasi.

## Hierarki keputusan

1. Ringkasan membuka dengan modal tertahan, lalu unit paling lama mengendap. Dua angka itu menentukan apakah uang perlu dibebaskan lebih dulu.
2. Batas harga ambil memberi satu angka maksimum dan status penawaran. Rincian di bawahnya menunjukkan dari mana angka itu datang.
3. Referensi harga dan hitung profit adalah alat pendukung. Keduanya tidak diberi bobot visual yang sama dengan keputusan ambil dan stok lama.
4. Stok lokal mencatat satu baris untuk satu unit fisik, dengan modal, target lepas, umur stok, dan tindakan terjual atau hapus.

## Aturan kejujuran

- Angka seed selalu dilabeli estimasi jual cepat pihak ketiga, status Resmi, kondisi tidak dispesifikasikan, lengkap dengan tanggal ambil.
- Tidak ada statistik pengguna, testimoni, logo, atau klaim akurasi.
- Keadaan kosong, memuat, dan galat menyebut penyebab serta tindakan berikutnya.
- Setiap kontrol berfungsi. Tidak ada tombol pajangan, badge AI, gradasi, kaca buram, atau ikon generik.
- Istilah memakai bahasa kerja pedagang: harga ambil, harga lepas, modal tertahan, stok mengendap, dan dana cair.


Pembaruan warna 30 Desember 2026: palet modern hijau zamrud, lime sebagai aksen keputusan, tinta hijau sangat gelap, dan permukaan putih kehijauan. Struktur buku kas dipertahankan agar identitasnya tidak berubah menjadi dashboard generik.
