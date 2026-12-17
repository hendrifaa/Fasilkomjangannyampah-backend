# Panduan Demo Backend - "Tinggalkan yang Baik"

Panduan praktis untuk menunjukkan backend Supabase di depan dosen, langkah demi langkah.
Ditulis untuk pemula: semua perintah bisa diketik apa adanya.

---

## PERINGATAN PENTING - demo dari lokal, bukan dari situs publik

Situs publik **jangansampah.web.id masih menyajikan build lama** yang belum memuat
Supabase. Kalau dosen membuka alamat itu, tidak akan ada login, riwayat, atau leaderboard.
Demo backend **harus dijalankan dari folder proyek di komputer** dengan langkah berikut:

1. Buka terminal di folder proyek frontend yang sudah terintegrasi dengan backend ini
   (lihat README repo backend, bagian "Cara memakai repo ini").
2. Jalankan `bun install` (sekali saja, atau setelah dependencies berubah).
3. Pastikan file `.env` berisi dua baris ini (nilainya dari Supabase Dashboard,
   Project Settings, API):
   ```
   VITE_SUPABASE_URL=https://gllriyhxgmqshhasnotl.supabase.co
   VITE_SUPABASE_ANON_KEY=<anon key project ini>
   ```
4. Jalankan `bun run dev`.
5. Buka `http://localhost:3000` di browser.

Kalau `.env` kosong atau masih berisi placeholder, aplikasi tetap jalan tetapi backend
nonaktif (tombol akun tidak muncul dan hasil tidak tersimpan). Restart `bun run dev`
setelah mengubah `.env`.

---

## Persiapan 5 menit sebelum presentasi

- Siapkan satu akun uji yang sudah terdaftar (atau siap mendaftar saat demo).
- Buka Supabase Dashboard project `gllriyhxgmqshhasnotl` di tab browser lain,
  masuk ke **SQL Editor** dan tempel query dari bagian "Query SQL bukti" di bawah.
- Siapkan akun admin kalau ingin menunjukkan tab Admin:
  email `humairohendrifa@gmail.com` (username `hendrifaa`, role admin).
- Pastikan internet stabil karena semua data demo ada di Supabase cloud.

---

## Urutan demo 9 langkah

Setiap langkah ditulis dengan: (a) apa yang diklik, (b) apa yang seharusnya muncul,
(c) proses backend yang terjadi, (d) tabel database yang terlibat.

### Langkah 1 - Buka aplikasi

- **(a) Klik:** buka browser ke `http://localhost:3000`.
- **(b) Muncul:** layar judul game. Kalau `.env` benar, tombol akun tersedia di UI;
  kalau tidak, tombol akun tidak muncul sama sekali.
- **(c) Backend:** `AuthProvider` di `src/backend/auth.tsx` memanggil Supabase Auth untuk
  memulihkan sesi login yang tersimpan (persistSession). GameSync mulai dengan status
  `signed_out` (atau `disabled` kalau env kosong).
- **(d) Tabel:** `auth.users` (sesi), `profiles` (profil user yang login).

### Langkah 2 - Register atau login

- **(a) Klik:** buka panel akun, pilih tab **Daftar** (isi email, password, username,
  display name) atau tab **Masuk** (email dan password).
- **(b) Muncul:** setelah daftar, akun langsung aktif (autoconfirm email sedang ON untuk
  mode uji) dan pemain masuk. Kalau belum masuk otomatis, login dengan akun yang sama.
  Profil dengan username dan display name tampil di tab **Profil**.
- **(c) Backend:** `signUp` memanggil `supabase.auth.signUp`, lalu trigger
  `handle_new_user` membuat baris profil. `signIn` memanggil `signInWithPassword`.
  `bindAuth` memberi tahu gameSync bahwa ada user.
- **(d) Tabel:** `auth.users`, `profiles`.

### Langkah 3 - Mulai game

- **(a) Klik:** tombol mulai permainan. Kalau muncul pertanyaan survey awal, pilih satu
  jawaban.
- **(b) Muncul:** prolog cerita dan chapter pertama. Tidak ada pesan error.
- **(c) Backend:** frontend memanggil RPC `start_game_session(p_pre_survey)`. Fungsi ini
  menandai sesi in_progress lama sebagai `abandoned`, membuat sesi baru, dan menyimpan
  survey pre kalau diisi.
- **(d) Tabel:** `game_sessions`, `user_surveys`.

### Langkah 4 - Jawab beberapa skenario

- **(a) Klik:** di dialog cerita, pilih opsi A, B, atau C pada q_ch1, q_ch2, q_ch3.
- **(b) Muncul:** cerita lanjut sesuai pilihan. Tidak ada error di layar.
- **(c) Backend:** `gameSync.onChoiceSelected` memanggil RPC
  `submit_answer(session_id, question_id, option_label)`. Server mengambil delta skor dan
  penalti dari `answer_options`, menyimpan ke `user_answers`, dan menolak duplikat
  (`already_answered`, yang di frontend dianggap sukses).
- **(d) Tabel:** `game_sessions`, `questions`, `answer_options`, `user_answers`.

### Langkah 5 - Selesaikan game

- **(a) Klik:** mainkan sampai ending, lalu lanjut di layar akhir. Kalau diminta survey
  akhir atau refleksi, isi secukupnya.
- **(b) Muncul:** layar hasil dengan skor total, responsibility, cleanliness, grade, dan
  daftar pencapaian yang didapat.
- **(c) Backend:** saat fase `ended`, `complete_game_session(session_id, p_stats)` dipanggil
  sekali (dijaga `completionSentRef`). Server memvalidasi 6 angka statistik, memanggil
  `calculate_final_scores`, menyimpan hasil, dan `award_achievements` memberi pencapaian.
  Kalau terpanggil dua kali, hasil yang sama dikembalikan (idempoten).
- **(d) Tabel:** `game_sessions`, `user_answers`, `game_results`, `user_achievements`,
  `achievements`, `user_surveys`, `user_reflections`.

### Langkah 6 - Lihat hasil tersimpan

- **(a) Klik:** buka panel akun, tab **Riwayat**, lalu pilih sesi yang baru dimainkan.
- **(b) Muncul:** detail sesi: skor, grade, jawaban per pertanyaan, survey, dan refleksi.
- **(c) Backend:** `listMySessions` dan `getSessionDetail` membaca tabel langsung;
  detail jawaban memakai RPC `get_public_session_answers` (versi pemilik melihat semua).
- **(d) Tabel:** `game_sessions`, `game_results`, `user_answers`, `user_surveys`,
  `user_reflections`.

### Langkah 7 - Lihat riwayat

- **(a) Klik:** tetap di tab **Riwayat**, perhatikan daftar semua sesi (status Selesai,
  Berjalan, atau Berhenti).
- **(b) Muncul:** daftar sesi milik akun itu saja, urut dari yang terbaru, dengan skor dan
  grade untuk yang selesai.
- **(c) Backend:** query SELECT ke `game_sessions` difilter RLS
  (`user_id = auth.uid()`), jadi akun lain tidak terlihat.
- **(d) Tabel:** `game_sessions`, `game_results`.

### Langkah 8 - Lihat leaderboard

- **(a) Klik:** tab **Peringkat**, lalu coba tombol periode **Sepanjang Waktu**,
  **Minggu Ini**, dan **Hari Ini**.
- **(b) Muncul:** daftar peringkat dengan username, skor terbaik, grade, dan jumlah game
  selesai. Akun demo harus muncul setelah ada satu sesi completed.
- **(c) Backend:** `getLeaderboard(period)` memanggil RPC `get_leaderboard`, yang mengambil
  skor terbaik per user dari sesi completed lalu memberi rank dengan row_number
  (tie-breaker: waktu capai skor, lalu username).
- **(d) Tabel:** `game_sessions`, `profiles` (lewat fungsi).

### Langkah 9 - Tunjukkan record di Supabase

- **(a) Klik:** Supabase Dashboard project `gllriyhxgmqshhasnotl`, buka **SQL Editor**,
  tempel query dari bagian berikut, lalu Run.
- **(b) Muncul:** baris-baris nyata yang cocok dengan yang tadi terlihat di aplikasi:
  5 sesi terakhir, jawaban sesi terakhir, hasil game, pencapaian, dan leaderboard.
- **(c) Backend:** tidak ada - ini membaca database langsung. SQL Editor berjalan sebagai
  pemilik database sehingga melihat semua baris; aturan RLS hanya berlaku untuk akses API
  dari aplikasi.
- **(d) Tabel:** `game_sessions`, `user_answers`, `answer_options`, `questions`,
  `game_results`, `user_achievements`, `achievements`.

---

## Query SQL bukti (siap tempel di Supabase SQL Editor)

Semua query read-only (hanya SELECT) dan mengikuti skema nyata 11 tabel.

```sql
-- 1. Lima sesi terakhir
select id, user_id, status, started_at, completed_at,
       total_score, final_grade, completed_spots
from game_sessions
order by started_at desc
limit 5;

-- 2. Isi user_answers dari sesi terakhir
select ua.answer_order, ua.question_id, q.prompt,
       ua.selected_option, ao.label, ao.text,
       ua.score_awarded, ao.cleanliness_penalty, ua.answered_at
from user_answers ua
join answer_options ao on ao.id = ua.selected_option
join questions q on q.id = ua.question_id
where ua.session_id = (
  select id from game_sessions order by started_at desc limit 1
)
order by ua.answer_order;

-- 3. Hasil game
select session_id, user_id, total_score, responsibility_score,
       cleanliness_score, completed_spots, final_grade, created_at
from game_results
order by created_at desc
limit 5;

-- 4. Pencapaian pemain
select ua.user_id, a.id as achievement_id, a.name, ua.session_id, ua.earned_at
from user_achievements ua
join achievements a on a.id = ua.achievement_id
order by ua.earned_at desc
limit 20;

-- 5. Leaderboard versi server
select * from get_leaderboard('all');
```

Catatan: kalau query 2 kosong, sesi terakhir mungkin belum punya jawaban (misalnya baru
dibuka). Ganti `limit 1` dengan id sesi yang tadi dimainkan, atau jalankan query 1 dulu
untuk melihat daftar sesi.

---

## Skenario "jawaban bagus" agar skor tinggi

Supaya hasil terlihat meyakinkan, mainkan dengan pola ini:

- Pilih opsi **A** di q_ch1, **A** di q_ch2, dan **A** di q_ch3
  (ketiganya opsi "best": +10, +10, +10, tanpa penalti kebersihan).
- Bereskan **6 spot**, **26 sampah**, **3 wipe**, **8 tidy**, dan **4 return**.

Kenapa skornya tinggi:

- Responsibility = 30 + (388/388)*40 + 30 = 100.
  Semua aksi selesai sehingga action_points mencapai batas maksimal 388, dan total delta
  pilihan +30.
- Cleanliness = 30 + 32 + 7 + 8 + 8 + 15 = 100.
  Rumusnya 26/26*32 + 3/3*7 + 8/8*8 + 4/4*8 + 6/6*15, tanpa penalti.
- Total score = (100 + 100) / 2 = 100, grade S, dan keempat pencapaian
  (`eco_hero`, `responsible_student`, `perfect_day`, `good_samaritan`) ikut didapat.

Kalau waktu terbatas, minimal selesaikan beberapa spot dan pilih A semua; jelaskan bahwa
angka bergerak naik mengikuti rumus di atas.

---

## Kalau ada yang gagal saat demo

| Masalah | Penyebab | Solusi |
|---|---|---|
| Tombol akun tidak muncul, tidak bisa login | `.env` kosong atau placeholder, jadi `isBackendEnabled` false | Isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`, lalu restart `bun run dev` |
| Sesi tidak tersimpan | Belum login (mode tamu) | Login dulu sebelum main; hasil tamu yang sudah selesai disimpan di localStorage `tyb_pending_save_v1` dan dikirim otomatis setelah login |
| Tab Admin tidak muncul | Role bukan admin, atau profil lama belum ter-refresh | Cek `profiles.role`; sign out lalu sign in lagi. Akun admin demo: `humairohendrifa@gmail.com` |
| Halaman putih | Server dev belum jalan atau salah port | Jalankan `bun run dev`, buka `http://localhost:3000` |
| Error CORS | Bukan masalah | Supabase memang dipanggil langsung dari browser; anon key publik. Jangan buang waktu mencari CORS |
| Leaderboard kosong | Belum ada sesi berstatus completed | Selesaikan satu game dulu, lalu refresh tab Peringkat |
| Peringkat saya tidak muncul | Sesi belum completed atau skor 0 | Cek query 1 di SQL Editor: status harus `completed` |
| Jawaban kedua di pertanyaan sama ditolak | Memang dibatasi satu jawaban per pertanyaan per sesi | Tidak perlu panik: aplikasi menganggap `already_answered` sebagai sukses |
| Query SQL kosong | Sesi terakhir belum punya jawaban | Pakai session id dari query 1 pada query 2 |

---

## Cara jujur kalau fitur belum ada

Ucapkan kalimat ini apa adanya, jangan mengarang:

- **Reset password:** "Fitur lupa password belum ada di aplikasi ini. Kalau lupa, akun
  perlu dibuat ulang. Ini sudah kami catat sebagai pengembangan berikutnya."
- **Upload avatar:** "Kolom avatar_url sudah ada di database, tetapi tampilan untuk upload
  avatar belum kami buat, jadi avatar masih kosong."
- **Deployment publik:** "Situs publik jangansampah.web.id masih build lama yang belum
  memuat Supabase, jadi demo backend kami jalankan dari lokal. Deployment terakhir
  terhalang karena project Vercel ada di akun anggota lain dengan plan Hobby, yang tidak
  mendukung kolaborasi."

---

## Estimasi durasi

- Persiapan (install, buka dashboard): 5 menit sebelum presentasi.
- Demo 9 langkah tanpa memainkan seluruh game: sekitar 4-6 menit.
- Dengan memainkan satu sesi penuh sampai ending: sekitar 8-12 menit.

Saran: mainkan cepat, fokus pada bukti yang muncul di aplikasi dan di SQL Editor.

---

## Checklist sebelum presentasi

- [ ] `.env` berisi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`
- [ ] `bun install` sudah selesai
- [ ] `bun run dev` jalan dan `http://localhost:3000` terbuka
- [ ] Akun uji sudah terdaftar dan bisa login
- [ ] Akun admin siap (opsional, untuk tab Admin)
- [ ] Supabase Dashboard project `gllriyhxgmqshhasnotl` terbuka di SQL Editor
- [ ] Kelima query di atas sudah dicoba sekali dan hasilnya muncul
- [ ] Internet stabil
- [ ] Satu sesi completed sudah ada supaya leaderboard tidak kosong
- [ ] Kedua anggota paham siapa menjawab bagian apa
