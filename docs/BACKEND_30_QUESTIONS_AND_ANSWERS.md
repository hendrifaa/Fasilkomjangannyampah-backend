# 30 Tanya-Jawab Backend - "Tinggalkan yang Baik"

Materi latihan menjawab pertanyaan dosen. Semua fakta di sini sudah dicek ke fact sheet
terverifikasi dan ke kode di repo. Jawaban ditulis untuk diucapkan, bukan esai.

Struktur: A. Konsep Dasar Backend (5) - B. Supabase dan Database (5) -
C. Autentikasi dan Keamanan (5) - D. Sesi Permainan dan Penilaian (5) -
E. Riwayat dan Leaderboard (5) - F. Tantangan Teknis dan Implementasi (5).

---

## A. Konsep Dasar Backend

**A1. Apa beda frontend dan backend?**

**A.** Frontend itu bagian yang dilihat pemain: React, Vite, TypeScript, dan Three.js untuk
dunia 3D, semuanya jalan di browser. Backend itu bagian yang menyimpan data dan aturan:
di proyek ini backend-nya Supabase, yaitu Postgres, Auth, dan fungsi RPC. Frontend tidak
punya server sendiri; ia memanggil Supabase langsung memakai anon key.
Rujukan: package.json; src/backend/client.ts

**A2. Kenapa pilih Supabase daripada bikin server database sendiri?**

**A.** Supabase sudah menyediakan Postgres, autentikasi, dan row level security sekaligus,
jadi kami tidak perlu menulis server Node/Express sendiri. Frontend bisa langsung memanggil
database lewat supabase-js dengan anon key, dan aturan keamanan dipasang di database.
Express memang ada di dependencies, tetapi tidak dipakai saat runtime; tidak ada folder
server atau api.
Rujukan: package.json; src/backend/client.ts; supabase/migrations/

**A3. Apa itu RPC dan kenapa memakai RPC?**

**A.** RPC adalah fungsi di database yang dipanggil dari aplikasi seperti endpoint API,
lewat `supabase.rpc('nama_fungsi', {...})`. Kami memakai RPC supaya logika penting seperti
hitung skor, simpan jawaban, dan selesaikan sesi berjalan di server, bukan di browser.
Semua RPC ditulis SECURITY DEFINER dengan search_path yang dikunci.
Rujukan: 20261217090300_game_session_rpcs.sql; 20261217090400_query_rpcs.sql

**A4. Bagaimana frontend menerima data dari Supabase?**

**A.** Lewat library supabase-js yang dibuat sekali di client.ts. Untuk baca tabel dipakai
`.from('nama_tabel').select(...)`, untuk logika dipakai `.rpc('nama_rpc', {...})`, dan
hasilnya berupa JSON yang langsung dipakai komponen React. Contohnya `listMySessions()`
membaca game_sessions, dan `getLeaderboard()` memanggil rpc get_leaderboard.
Rujukan: src/backend/client.ts, history.ts, leaderboard.ts

**A5. Apa itu anon key dan kenapa aman dipakai di browser?**

**A.** Anon key adalah kunci publik bawaan Supabase untuk mengakses API dari browser; ia
memang tidak rahasia dan tidak memberi hak admin. Yang membatasi apa yang boleh dilakukan
kunci itu adalah RLS, GRANT, dan fungsi yang diekspos. Service-role key yang punya hak
penuh tidak pernah dipakai di frontend.
Rujukan: src/backend/client.ts; 20261217090500_rls_and_grants.sql

---

## B. Supabase dan Database

**B1. Apa fungsi foreign key?**

**A.** Foreign key memastikan kolom menunjuk ke baris yang benar-benar ada di tabel lain,
misalnya user_answers.session_id harus ada di game_sessions. Kalau baris induk dihapus,
aturan cascade atau set null menentukan nasib baris anak. Ini mencegah data yatim dan
menjaga relasi antar tabel tetap konsisten.
Rujukan: 20261217090100_initial_schema.sql

**B2. Ada berapa tabel dan untuk apa saja?**

**A.** Ada 11 tabel: profiles, game_sessions, chapters, questions, answer_options,
user_answers, game_results, user_surveys, user_reflections, achievements, dan
user_achievements. Kira-kira tiga kelompok: konten permainan (chapters, questions,
answer_options, achievements), jejak bermain (game_sessions, user_answers, game_results),
dan data pemain (profiles, user_surveys, user_reflections, user_achievements).
Rujukan: 20261217090100_initial_schema.sql

**B3. Apa itu trigger handle_new_user?**

**A.** Trigger itu jalan otomatis setiap ada user baru di auth.users, lalu membuat baris di
profiles. Username diambil dari metadata atau bagian depan email, dibersihkan agar cocok
dengan aturan `^[a-z0-9_]{3,20}$`, dipotong 20 karakter, dan diberi akhiran acak kalau
bentrok. Jadi pemain tidak perlu mengisi profil dulu untuk bisa main.
Rujukan: handle_new_user() di initial_schema.sql

**B4. Kenapa ada index, dan contohnya?**

**A.** Index mempercepat pencarian yang sering dipakai, misalnya daftar sesi milik satu user
atau skor tertinggi. Di game_sessions ada index (user_id, started_at desc) dan partial index
untuk status in_progress; di game_results ada index (user_id, created_at desc) dan index
total_score desc. Tanpa index, leaderboard dan riwayat makin lambat saat data bertambah.
Rujukan: initial_schema.sql

**B5. Apa itu migration dan kenapa ada 6 file?**

**A.** Migration adalah file SQL perubahan skema yang dijalankan berurutan, jadi database di
komputer mana pun bisa dibangun ulang dengan urutan yang sama. Enam file kami berurutan:
role, skema awal, seed konten, RPC sesi, RPC query, lalu RLS dan GRANT. Urutannya penting
karena GRANT dan policy membutuhkan tabel serta fungsi yang sudah ada.
Rujukan: supabase/migrations/ (20261217090000 sampai 20261217090500)

---

## C. Autentikasi dan Keamanan

**C1. Apa beda autentikasi dan otorisasi?**

**A.** Autentikasi menjawab "siapa kamu": proses daftar, login, dan sesi yang disimpan
Supabase Auth. Otorisasi menjawab "kamu boleh apa": aturan RLS, GRANT kolom, dan pengecekan
role admin. Keduanya dipisah: login berhasil belum berarti boleh membaca semua data.
Rujukan: src/backend/auth.tsx; 20261217090500_rls_and_grants.sql; is_admin()

**C2. Kenapa RLS penting?**

**A.** Karena anon key ada di browser dan bisa disalahgunakan, RLS adalah lapisan terakhir
yang menentukan baris mana boleh dibaca atau ditulis per pengguna. Semua 11 tabel
mengaktifkan RLS, jadi walaupun kode frontend diakali, database tetap menolak. Contoh:
game_results bisa dibaca semua user login, tetapi game_sessions hanya milik sendiri.
Rujukan: 20261217090500_rls_and_grants.sql

**C3. Bagaimana melindungi data pribadi satu pengguna dari pengguna lain?**

**A.** Lewat RLS per baris: game_sessions hanya bisa dibaca pemiliknya, user_answers hanya
kalau sesinya milik sendiri, dan survey atau refleksi hanya pemiliknya. profiles boleh
dibaca publik, tetapi hanya berisi username, display_name, avatar, dan role; email tidak
disimpan di sana. Leaderboard pun hanya mengembalikan username dan display_name, bukan
email.
Rujukan: rls_and_grants.sql; get_leaderboard()

**C4. Bagaimana mencegah pemain memanipulasi skor?**

**A.** Klien tidak pernah mengirim nilai delta pilihan: submit_answer mengambil score_awarded
dan cleanliness_penalty dari tabel answer_options, dan calculate_final_scores menjumlahkan
ulang dari user_answers. Statistik dunia divalidasi ketat: harus 6 key angka bulat dalam
rentang action_points 0..388, sampah 0..26, wipe 0..3, tidy 0..8, return 0..4, spot 0..6,
selain itu ditolak dengan invalid_stats. game_sessions dan game_results tidak punya policy
update/insert untuk klien dan hanya di-grant select, jadi satu-satunya jalan menulis adalah
RPC SECURITY DEFINER. Jujurnya, action_points dan completed_spots masih dikirim klien dan
hanya divalidasi rentang, jadi server belum bisa membuktikan pemain benar-benar
mengerjakan semuanya.
Rujukan: submit_answer(), calculate_final_scores(), rls_and_grants.sql

**C5. Kenapa role admin tidak bisa diubah dari client?**

**A.** Karena update pada profiles dicabut untuk role authenticated, lalu hanya kolom
username, display_name, avatar_url, dan share_answers yang di-grant. Kolom role tidak ada
dalam daftar itu, jadi pemain tidak bisa mempromosikan dirinya sendiri lewat API. Promosi
admin dilakukan manual lewat SQL di dashboard.
Rujukan: rls_and_grants.sql (grant kolom profiles); AccountOverlay.tsx

---

## D. Sesi Permainan dan Penilaian

**D1. Bagaimana sesi permainan dimulai dan dicatat?**

**A.** Saat game dimulai, frontend memanggil RPC start_game_session dengan survey awal
opsional. Fungsi itu menandai semua sesi in_progress lama milik user menjadi abandoned,
lalu membuat baris baru di game_sessions dengan status in_progress, dan menyimpan survey
pre kalau valid. Session id dikembalikan sebagai JSON dan dipakai sampai game selesai.
Rujukan: start_game_session()

**D2. Bagaimana rumus skornya?**

**A.** Responsibility = clamp 0..100 dari 30 + (action_points/388)*40 + jumlah score_awarded
pilihan. Cleanliness = clamp 0..100 dari 30 + sampah/26*32 + wipe/3*7 + tidy/8*8 +
return/4*8 + spot/6*15 - jumlah cleanliness_penalty. Total score = rata-rata responsibility
dan cleanliness dibulatkan. Delta pilihan dan penalti dibaca dari database, bukan dari
klien.
Rujukan: calculate_final_scores()

**D3. Bagaimana grade ditentukan?**

**A.** Grade final dihitung dari responsibility score, bukan total: 90 ke atas S, 80 ke atas
A, 65 ke atas B, 50 ke atas C, sisanya D. Jadi pemain bisa punya kebersihan tinggi tetapi
grade rendah kalau tanggung jawabnya rendah.
Rujukan: calculate_final_scores(); kolom final_grade

**D4. Apa yang terjadi kalau pemain menutup game sebelum selesai?**

**A.** Tidak ada hasil yang disimpan; sesi tetap in_progress di database dan jawaban yang
sudah dikirim tetap ada di user_answers. Saat pemain mulai game baru, start_game_session
otomatis menandai sesi lama itu abandoned, dan sesi berhenti juga tercatat di statistik.
Untuk pemain tamu yang belum login, menutup game berarti progres hilang, karena localStorage
hanya menyimpan hasil yang sudah selesai menunggu login.
Rujukan: start_game_session(), abandon_game_session(), src/backend/gameSync.ts

**D5. Kenapa complete_game_session harus idempoten?**

**A.** Karena koneksi bisa putus setelah server menyimpan hasil tetapi sebelum jawaban
sampai ke browser, jadi frontend mungkin mengirim ulang. Kalau sesi sudah completed, fungsi
mengembalikan hasil yang tersimpan tanpa menghitung ulang atau membuat baris kedua;
game_results juga UNIQUE per session_id. Jadi dua kali panggil tetap satu hasil dengan skor
sama.
Rujukan: complete_game_session(); UNIQUE(session_id) di game_results

---

## E. Riwayat dan Leaderboard

**E1. Bagaimana leaderboard tahu siapa skor tertinggi?**

**A.** get_leaderboard hanya mengambil sesi yang sudah completed, lalu mencari skor terbaik
per user dengan max(total_score). Baris terbaik tiap user dipilih distinct on (user_id),
lalu diberi peringkat row_number berdasarkan best_score menurun. Hasilnya rank, username,
display_name, skor, grade, jumlah game selesai, dan waktu skor itu dicapai.
Rujukan: get_leaderboard()

**E2. Bagaimana kalau dua pemain skornya sama?**

**A.** Ada tie-breaker: skor sama diurutkan achieved_at lebih dulu, lalu username alfabetis.
Karena memakai row_number, keduanya tetap mendapat nomor berbeda, bukan peringkat seri;
pemain yang mencapai skor lebih awal tampil di atas.
Rujukan: row_number() over (order by best_score desc, achieved_at asc, username asc)

**E3. Apa beda leaderboard all, week, day?**

**A.** all memakai semua sesi completed, week hanya 7 hari terakhir, day hanya 24 jam
terakhir, dihitung dari completed_at. Nilai period lain ditolak dengan error invalid_period.
Peringkat tetap dihitung ulang dari data periode itu.
Rujukan: get_leaderboard(); LeaderboardPanel.tsx

**E4. Bagaimana statistik pemain dihitung?**

**A.** get_player_stats menghitung dari game_sessions dan game_results: total game, selesai,
berhenti, berjalan, skor tertinggi, rata-rata, grade terbaik, responsibility dan cleanliness
terbaik, serta total spot. Perbandingan survey sebelum dan sesudah hanya dikirim kalau yang
meminta adalah pemilik data; kalau orang lain, hasilnya null.
Rujukan: get_player_stats()

**E5. Bagaimana privasi riwayat dan jawaban diatur?**

**A.** Riwayat pribadi hanya bisa dibaca pemiliknya karena RLS. Jawaban pemain lain hanya
bisa dilihat kalau sesinya completed dan pemilik menyalakan share_answers; refleksi hanya
kalau is_public true. Kalau syarat tidak terpenuhi, RPC mengembalikan daftar kosong, bukan
error.
Rujukan: get_public_session_answers(), get_public_reflections(), profiles.share_answers

---

## F. Tantangan Teknis dan Implementasi

**F1. Apa yang terjadi kalau koneksi internet putus?**

**A.** Permainan tetap jalan karena state game ada di klien (Three.js dan React), tidak
menunggu server tiap frame. Jawaban yang gagal terkirim masuk retryQueue di gameSync.ts lalu
dikirim ulang saat ada kesempatan berikutnya; hasil akhir yang gagal disimpan ditandai error
dan bisa dicoba lagi. Untuk tamu, hasil selesai disimpan dulu di localStorage dengan key
tyb_pending_save_v1 dan dikirim otomatis setelah login. Yang tidak bisa: menyimpan skor ke
server selama benar-benar offline.
Rujukan: src/backend/gameSync.ts

**F2. Apa keterbatasan backend kalian saat ini?**

**A.** Jujur, ada beberapa: belum ada reset password, belum ada upload avatar, tidak ada
realtime, tidak ada rate limiting atau captcha, moderasi konten belum ada, role admin masih
diubah manual lewat SQL, autoconfirm email masih ON untuk mode uji, dan belum ada tes
otomatis untuk komponen React. Deployment publik juga masih build lama, jadi demo backend
dijalankan lokal. Selain itu action_points dan completed_spots masih dipercaya dari klien
dengan validasi rentang saja.
Rujukan: BACKEND_FACTS bagian 9; src/backend/auth.tsx; gameSync.ts

**F3. Bagian tersulit saat implementasi?**

**A.** Menyusun RLS dan GRANT yang konsisten, karena kalau terlalu longgar data bocor dan
kalau terlalu ketat fitur sendiri ikut rusak. Selain itu idempotensi complete_game_session
dan validasi statistik perlu dipikirkan supaya pemain tidak bisa mengakali skor. Kami
mengujinya dengan skrip live e2e ke Supabase asli, ditambah tes SQL untuk RLS, scoring, dan
privacy.
Rujukan: supabase/tests/live_e2e.ts, test_rls.sql, test_scoring.sql, test_privacy.sql

**F4. Bagaimana cara kalian menguji backend?**

**A.** Ada tes end-to-end yang jalan ke Supabase asli dengan puluhan pemeriksaan, mencakup
login, sesi, duplikat jawaban, akses sesi orang lain, stats palsu, idempotensi, privasi,
leaderboard, dan admin. Ada juga tes SQL terpisah untuk RLS, scoring, dan privacy, plus
verifikasi manual lewat dashboard. Yang belum ada tes otomatisnya adalah komponen UI React.
Rujukan: supabase/tests/

**F5. Kalau dikembangkan lagi, apa prioritasnya?**

**A.** Prioritas yang paling jelas dari daftar keterbatasan: reset password, verifikasi email
yang benar-benar aktif, rate limiting, dan realtime. Setelah itu validasi sisi server untuk
action_points dan completed_spots, upload avatar, serta panel admin untuk mengatur role
tanpa SQL manual. Deployment publik juga perlu dibereskan karena situs masih build lama.
Rujukan: BACKEND_FACTS bagian 9 dan 10
