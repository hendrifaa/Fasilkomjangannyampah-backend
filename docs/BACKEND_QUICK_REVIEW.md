# Lembar Hafalan Cepat - Backend "Tinggalkan yang Baik"

Maksimal dua halaman. Baca sekali lagi 5 menit sebelum presentasi.

## Ringkasan teknologi

React 19 + Vite + TypeScript + Three.js di browser, Supabase (Postgres, Auth, RPC) sebagai
backend, dipanggil langsung lewat `@supabase/supabase-js` dengan anon key. Tidak ada server
Node/Express sendiri (Express ada di dependencies tetapi tidak dipakai). Supabase project:
`gllriyhxgmqshhasnotl` (Singapore).

## Untuk apa backend-nya (3 poin)

1. **Menyimpan jejak permainan**: sesi, jawaban tiap pilihan, hasil akhir, dan pencapaian.
2. **Menghitung dan memvalidasi skor di server**, bukan di browser, supaya tidak bisa diakali.
3. **Mengatur akses per pengguna**: login, privasi riwayat dan jawaban, leaderboard, statistik,
   dan analitik admin.

## 11 tabel

| Tabel | Fungsi (1 baris) |
|---|---|
| `profiles` | Profil pemain: username, display name, avatar, role, share_answers |
| `game_sessions` | Satu sesi bermain: status, waktu, skor, grade, spot selesai |
| `chapters` | Daftar bab cerita beserta urutannya |
| `questions` | Pertanyaan pilihan pada tiap bab |
| `answer_options` | Opsi A/B/C: kualitas, delta skor, penalti kebersihan |
| `user_answers` | Jawaban pemain per sesi: opsi dipilih dan skor yang diberikan |
| `game_results` | Hasil akhir sesi: skor total, responsibility, cleanliness, grade |
| `user_surveys` | Survey sebelum dan sesudah bermain |
| `user_reflections` | Refleksi pemain, bisa ditandai publik |
| `achievements` | Daftar pencapaian yang tersedia |
| `user_achievements` | Pencapaian yang sudah didapat pemain |

## RPC utama

**9 RPC publik** (bisa dipanggil anon dan authenticated):

| RPC | Fungsi (1 baris) |
|---|---|
| `start_game_session` | Abandon sesi lama, buat sesi baru, simpan survey awal |
| `submit_answer` | Simpan jawaban; delta skor diambil dari answer_options |
| `abandon_game_session` | Tandai sesi berhenti |
| `complete_game_session` | Validasi stats, hitung skor, simpan hasil (idempoten) |
| `get_leaderboard` | Peringkat per user: all / week / day |
| `get_player_stats` | Statistik pemain + perbandingan survey (khusus pemilik) |
| `get_public_session_answers` | Jawaban sesi; pemilik semua, orang lain hanya yang di-share |
| `get_public_reflections` | Refleksi; pemilik semua, orang lain hanya yang publik |
| `get_admin_analytics` | Ringkasan admin; menolak non-admin |

**2 RPC internal** (hanya service_role):

| RPC | Fungsi (1 baris) |
|---|---|
| `calculate_final_scores` | Hitung responsibility, cleanliness, total, grade dari stats tervalidasi |
| `award_achievements` | Tentukan dan beri pencapaian setelah sesi selesai |

Helper: `is_admin()` mengembalikan true kalau `profiles.role = 'admin'` untuk user yang login.

## Alur permainan 10 langkah

1. Buka aplikasi; AuthProvider memulihkan sesi login dari Supabase Auth.
2. Tamu bisa main, atau pengguna daftar / login (trigger membuat profil).
3. Mulai game: `start_game_session`, sesi in_progress lama jadi abandoned.
4. Dunia 3D dimainkan di klien (Three.js), server tidak menunggu tiap frame.
5. Pilih dialog: `submit_answer` menyimpan opsi dan skor ke user_answers.
6. Aksi dunia dihitung: sampah, wipe, tidy, return, spot.
7. Game selesai: `complete_game_session` mengirim 6 angka statistik dunia.
8. Server memvalidasi stats, menghitung skor, menulis game_results, memberi pencapaian.
9. Layar hasil tampil; survey akhir dan refleksi disimpan kalau diisi.
10. Riwayat, peringkat, statistik, dan admin membaca data yang tersimpan.

## Tanggung jawab Anggota Backend 1 vs 2

**Anggota Backend 1 - Database dan keamanan:**
- Skema 11 tabel, relasi foreign key, index, dan trigger.
- RLS, policy, GRANT/REVOKE (termasuk kolom profiles yang tidak boleh diubah).
- Autentikasi Supabase dan alur profil pengguna.

**Anggota Backend 2 - Logika dan query:**
- RPC sesi dan penilaian: start, submit, abandon, complete, rumus skor.
- RPC query: leaderboard, statistik, privasi jawaban/refleksi, analitik admin.
- Integrasi frontend di `src/backend/*` dan pengujian end-to-end.

## 10 istilah teknis

| Istilah | Arti sederhana |
|---|---|
| RLS | Aturan baris mana yang boleh dibaca/ditulis tiap pengguna |
| RPC | Fungsi database yang dipanggil aplikasi seperti endpoint API |
| SECURITY DEFINER | Fungsi berjalan dengan hak pemiliknya, bukan hak pemanggil |
| Foreign key | Kolom yang wajib menunjuk baris valid di tabel lain |
| Anon key | Kunci publik browser; tidak rahasia, dibatasi RLS |
| JWT / sesi | Token bukti sudah login yang ikut di setiap request |
| Idempoten | Dipanggil berkali-kali, hasilnya tetap satu |
| Migration | File SQL perubahan skema yang dijalankan berurutan |
| GRANT / REVOKE | Izin tabel, kolom, atau fungsi untuk role database |
| Trigger | Fungsi yang otomatis jalan saat ada INSERT/UPDATE |

## 10 pertanyaan yang wajib bisa dijawab

1. **Backend kalian apa?** Supabase (Postgres + Auth + RPC), tanpa server sendiri.
2. **Ada berapa tabel?** 11.
3. **Berapa RPC publik?** 9 RPC fitur, plus helper `is_admin` (jadi 10 fungsi yang bisa dipanggil klien) dan 2 internal.
4. **Siapa yang menghitung skor?** Server, di calculate_final_scores.
5. **Bisa tidak klien mengubah skor?** Tidak; game_sessions dan game_results read-only.
6. **Apakah anon key rahasia?** Tidak; RLS yang membatasi apa yang boleh diakses.
7. **Apa yang melindungi data antar pemain?** RLS per baris plus GRANT kolom.
8. **Kalau internet putus?** Game lanjut; jawaban masuk retryQueue lalu dikirim ulang.
9. **Bagaimana tie skor di leaderboard?** Waktu capai skor lebih dulu, lalu username.
10. **Apa keterbatasan utama?** action_points/completed_spots dari klien; belum ada reset
    password, rate limiting, realtime; deployment publik masih build lama.

## Angka penting

| Angka | Arti |
|---|---|
| 11 | Jumlah tabel |
| 9 | RPC publik (plus 2 internal) |
| 388 | Maksimal action points |
| 26 | Sampah (total_trash) |
| 6 | Spot (total_spots) |
| S=90, A=80, B=65, C=50 | Ambang grade berdasarkan responsibility |
