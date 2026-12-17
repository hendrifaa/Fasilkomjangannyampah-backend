# Pembagian Tugas Backend — "Tinggalkan yang Baik"

Dokumen kerja untuk dua anggota tim backend. Repo: `https://github.com/hendrifaa/Fasilkomjangannyampah-backend`.
Semua isi di sini mengikuti kode yang benar-benar ada di repo dan `BACKEND_FACTS.md`. Kalau ragu, buka file sumbernya.

**Prinsip pembagian:**

- Backend di proyek ini = Supabase (Postgres + Auth + RPC), dipanggil dari browser memakai anon key.
- Tidak ada server Express buatan sendiri. `express` hanya ada di `dependencies` package.json sebagai sisa template.
- Kode aplikasi tidak diubah oleh dokumen ini. Ini hanya pembagian tugas dan bahan latihan.

---

## Tabel utama

| Member | Main Responsibility | Specific Tasks | Relevant Files | What They Must Understand |
|---|---|---|---|---|
| **Anggota Backend 1** | Database, Supabase, autentikasi, keamanan | Menjaga skema 11 tabel dan relasinya; trigger `handle_new_user` dan `set_updated_at`; seed konten; RLS, grant tabel, grant kolom, grant function; konfigurasi client dan env; `AuthProvider`/`useAuth`; form auth dan panel profil; kontrak tipe | `supabase/migrations/20261217090000_create_supabase_roles.sql`; `20261217090100_initial_schema.sql`; `20261217090200_seed_game_content.sql`; `20261217090500_rls_and_grants.sql`; `src/backend/client.ts`; `src/backend/auth.tsx`; `src/components/account/AuthForm.tsx`; `src/components/account/ProfilePanel.tsx`; `src/backend/types.ts`; `.env` / `.env.example` | DDL dan constraint; PK/FK/cascade; trigger SECURITY DEFINER dan `search_path`; arti RLS per operasi; beda grant tabel dan grant kolom; alur `auth.users` → `profiles`; beda anon key dan service-role key; sesi Supabase di browser |
| **Anggota Backend 2** | Logika permainan, penyimpanan jawaban, penilaian, integrasi | Menulis 12 fungsi RPC; state machine `gameSync`; pemetaan bab ke pertanyaan; pengiriman jawaban; penyelesaian sesi dan achievement; riwayat, leaderboard, statistik, analitik admin; menyambung 6 titik di `App.tsx`; 5 panel UI akun | `supabase/migrations/20261217090300_game_session_rpcs.sql`; `20261217090400_query_rpcs.sql`; `src/backend/gameSync.ts`; `sessions.ts`; `answers.ts`; `results.ts`; `scoring.ts`; `history.ts`; `leaderboard.ts`; `stats.ts`; `achievements.ts`; `analytics.ts`; `src/App.tsx` (baris 988, 1043, 1049, 1117, 1420, 1424); `src/components/account/HistoryPanel.tsx`; `LeaderboardPanel.tsx`; `PublicProfilePanel.tsx`; `AchievementsPanel.tsx`; `AdminPanel.tsx` | plpgsql dan transaksi; `select ... for update`; unique violation; idempotensi; rumus skor dan sumber angkanya; kontrak RPC di `types.ts`; state machine dan retry queue; simpanan tamu di localStorage; window function leaderboard; privasi di dalam RPC; titik integrasi React |

---

## Anggota Backend 1

### (a) Tanggung jawab

Anggota 1 memegang lapisan paling bawah: bentuk database, siapa boleh membaca apa, dan bagaimana user masuk. Semua tabel, relasi, trigger, seed konten, RLS, dan grant ada di tangannya, plus modul auth di frontend.

### (b) Yang harus dipahami

1. **11 tabel dan 3 grupnya.** Identitas (`profiles`), konten (`chapters`, `questions`, `answer_options`, `achievements`), jejak permainan (`game_sessions`, `user_answers`, `game_results`, `user_surveys`, `user_reflections`, `user_achievements`).
2. **Constraint, bukan hanya kolom.** `profiles.username` punya CHECK regex `^[a-z0-9_]{3,20}$`; `display_name` 1–50; `role` hanya `user`/`admin`; `game_sessions.status` hanya tiga nilai; skor 0–100.
3. **Relasi dan cascade.** `profiles.id` → `auth.users(id)` on delete cascade; `user_answers.session_id` → `game_sessions` cascade; `game_results.session_id` unique; `user_achievements` unique per user + achievement.
4. **Trigger.** `profiles_set_updated_at` mengisi `updated_at`. `on_auth_user_created` memanggil `handle_new_user()` setelah insert di `auth.users`.
5. **SECURITY DEFINER.** Fungsi berjalan dengan hak pemilik, jadi `search_path` dikunci ke `public, pg_temp` dan aksesnya dibatasi.
6. **RLS per operasi.** SELECT, INSERT, UPDATE, DELETE punya policy sendiri. Contoh: `user_reflections` punya SELECT/INSERT/UPDATE milik sendiri, tetapi tidak ada policy DELETE.
7. **Grant kolom.** `revoke update on profiles from authenticated`, lalu `grant update (username, display_name, avatar_url, share_answers)`. Kolom `role` tidak ikut.
8. **Satu jalan menulis untuk data permainan.** Tidak ada policy INSERT/UPDATE/DELETE untuk `game_sessions`, `user_answers`, `game_results`; semuanya lewat RPC.
9. **Kunci Supabase.** `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` publik. Service-role key tidak boleh ada di `.env` frontend.
10. **Sesi auth di React.** `AuthProvider` memantau `getSession()` dan `onAuthStateChange`, lalu memanggil `bindAuth()` dari `gameSync`.

### (c) Bagian yang harus didemonstrasikan

- Urutan 6 migrasi dan alasannya (guard role dulu, skema, seed, RPC, query RPC, RLS/grant).
- Register akun baru, lalu tunjukkan baris `profiles` otomatis muncul (Dashboard → Table Editor).
- Login/logout dari `AuthForm` dan panel profil.
- Ubah display name atau `share_answers` dari `ProfilePanel`.
- Tunjukkan di SQL Editor bahwa `role` tidak termasuk kolom yang di-grant ke `authenticated`.
- Tunjukkan isi `.env` (hanya dua variabel Supabase) dan jelaskan `isBackendEnabled` di `client.ts`.

### (d) Kemungkinan pertanyaan dosen

| No | Pertanyaan | Inti jawaban |
|---|---|---|
| 1 | Kenapa memilih Supabase, bukan backend sendiri? | Proyek butuh database, auth, dan aturan akses sekaligus. Supabase menyediakan Postgres + Auth + RLS, jadi tidak perlu menulis server sendiri. |
| 2 | Apa itu RLS? | Row Level Security: aturan per baris yang menentukan baris mana yang boleh dibaca atau ditulis oleh query client. |
| 3 | Kalau user mengubah `role` jadi admin dari browser? | Ditolak, karena grant update di `profiles` hanya untuk empat kolom dan `role` tidak termasuk. RLS juga hanya mengizinkan baris sendiri. |
| 4 | Service-role key disimpan di mana? | Tidak di frontend. Hanya di sisi server/dashboard Supabase. `.env` aplikasi cuma berisi URL dan anon key. |
| 5 | Kenapa `handle_new_user` SECURITY DEFINER? | Karena dipanggil dari konteks insert ke `auth.users`, dan perlu izin menulis ke `profiles`. `search_path` dikunci supaya aman. |
| 6 | Bagaimana kalau username bentrok saat daftar? | Fungsi menambahkan suffix acak, maksimal lima percobaan, lalu ada fallback defensif. |
| 7 | Apa saja yang boleh dibaca tanpa login? | `profiles`, `chapters`, `questions`, `answer_options`, `achievements`. Data sesi dan jawaban tetap dibatasi. |
| 8 | Kenapa `game_results` bisa dibaca semua user login? | Untuk profil publik dan leaderboard. Isinya skor, bukan email. Identitas login tetap di `auth.users`. |
| 9 | Apa bedanya anon dan authenticated? | `anon` = belum login, `authenticated` = sudah login. Policy menentukan hak masing-masing. |
| 10 | Apa yang terjadi kalau RLS lupa diaktifkan? | Tabel bisa terbuka sesuai grant. Karena itu migrasi terakhir mengaktifkan RLS di 11 tabel dan menulis policy-nya. |
| 11 | Kenapa `user_reflections` tidak punya policy DELETE? | Memang dirancang begitu: user boleh membaca, menambah, dan mengubah refleksinya, tetapi tidak menghapus. |
| 12 | Bagaimana user baru mendapat `profiles`? | Trigger `on_auth_user_created` → `handle_new_user()` → insert ke `profiles`. Bukan dibuat manual oleh frontend. |

### (e) Jangan sampai salah bicara

- **Jangan bilang Express dipakai.** Express ada di `dependencies`, tetapi tidak dipakai saat runtime.
- **Jangan bilang client bisa mengubah `role`.** Justru sebaliknya: kolom itu sengaja dicabut izinnya.
- **Jangan bilang service-role key ada di `.env` frontend.** Yang ada hanya URL dan anon key.
- **Jangan bilang `profiles` dibuat manual oleh browser.** Dibuat trigger di database.
- **Jangan bilang password disimpan di `profiles`.** Password dikelola Supabase Auth di `auth.users`.
- **Jangan bilang RLS itu enkripsi.** RLS adalah aturan akses baris, bukan penyandian data.
- **Jangan mengklaim avatar upload ada.** Kolom `avatar_url` ada, tetapi UI upload belum dibuat.
- **Jangan mengklaim reset password ada.** `auth.tsx` tidak memanggil `resetPasswordForEmail`.
- **Jangan bilang aturan username hanya ada di form.** Validasi final ada di `auth.tsx` (`^[a-z0-9_]{3,20}$`) dan CHECK database; `AuthForm.tsx` sendiri masih mengizinkan huruf besar dan titik, jadi input yang lolos form belum tentu lolos pendaftaran.

---

## Anggota Backend 2

### (a) Tanggung jawab

Anggota 2 memegang logika setelah user masuk: membuat sesi, menyimpan jawaban, menghitung skor di server, menyelesaikan sesi, menampilkan riwayat, leaderboard, statistik, achievement, dan analitik admin, lalu menyambungkannya ke `App.tsx` dan panel UI.

### (b) Yang harus dipahami

1. **12 fungsi RPC.** 6 di `20261217090300_game_session_rpcs.sql` (`calculate_final_scores`, `award_achievements`, `start_game_session`, `submit_answer`, `abandon_game_session`, `complete_game_session`) dan 6 di `20261217090400_query_rpcs.sql` (`is_admin`, `get_leaderboard`, `get_player_stats`, `get_public_session_answers`, `get_public_reflections`, `get_admin_analytics`).
2. **Kontrak RPC.** Nama parameter dan bentuk hasil harus sama dengan `src/backend/types.ts`.
3. **Transaksi dan penguncian.** `submit_answer` dan `complete_game_session` memakai `select ... for update` pada baris sesi.
4. **Kepemilikan sesi.** Setiap RPC mengecek `user_id = auth.uid()`; selain itu `session_not_found`.
5. **Status sesi.** `in_progress` → `completed` atau `abandoned`; sesi abandoned tidak bisa diselesaikan.
6. **Idempotensi.** `complete_game_session` yang dipanggil ulang mengembalikan hasil tersimpan, tidak menghitung ulang, tetapi tetap mengecek achievement.
7. **Sumber angka.** `score_awarded` diisi dari `answer_options.score_delta`; penalty dari `answer_options.cleanliness_penalty`. Client tidak mengirim delta.
8. **Rumus skor.** Responsibility, cleanliness, total = rata-rata, grade dari responsibility.
9. **Validasi stats.** Enam key wajib, harus number, bilangan bulat, dan dalam rentang; selain itu `invalid_stats`.
10. **State machine `gameSync`.** Status: `disabled`, `signed_out`, `starting`, `in_session`, `completing`, `completed`, `error`, `guest`; ada buffer jawaban dan `retryQueue`.
11. **Tamu.** Game tanpa login tidak masuk database; hasil ditahan di localStorage `tyb_pending_save_v1`, lalu dikirim setelah login.
12. **Titik sambung.** `App.tsx` baris 988 (`onGameFinished`), 1043 (`onGameStart`), 1049 (`onReturnToTitle`), 1117 (`onChoiceSelected`), 1420 (`onSurveyChanged`), 1424 (`onReflectionsChanged`).

### (c) Bagian yang harus didemonstrasikan

- Mulai game → tunjukkan baris baru di `game_sessions`; mulai lagi → sesi lama jadi `abandoned`.
- Pilih satu opsi → tunjukkan baris `user_answers` dan `score_awarded` yang diisi server.
- Selesaikan game → tunjukkan `game_results` dan achievement yang muncul.
- Tunjukkan papan peringkat `all` / `week` / `day` di UI.
- Tunjukkan tab Riwayat dan detail sesi.
- Login sebagai admin → tab Admin muncul dan analitik terbaca.
- Tunjukkan bahwa jawaban pemain lain hanya terlihat kalau `share_answers` aktif (profil publik).

### (d) Kemungkinan pertanyaan dosen

| No | Pertanyaan | Inti jawaban |
|---|---|---|
| 1 | Kenapa memakai RPC, bukan insert langsung dari client? | Supaya aturan penulisan (skor, status sesi, kepemilikan) ada di satu tempat. Client memang tidak punya policy insert/update untuk tabel permainan. |
| 2 | Kalau tombol mulai diklik dua kali? | `start_game_session` meng-abandon sesi lama dulu, lalu membuat sesi baru. Hasilnya tetap satu sesi aktif. |
| 3 | Bagaimana mencegah pertanyaan dijawab dua kali? | Unique `(session_id, question_id)`. Pelanggarannya dilempar `already_answered`, dan frontend menganggapnya sukses. |
| 4 | Bisa tidak menjawab sesi milik orang lain? | Tidak. Setelah `for update`, `user_id` dibandingkan dengan `auth.uid()`; kalau beda, `session_not_found`. |
| 5 | Dari mana delta pilihan diambil? | Dari `answer_options.score_delta` saat `submit_answer`, disimpan sebagai `score_awarded`. Perhitungan akhir membaca dari database. |
| 6 | Kenapa total skor rata-rata dua skor? | Itu komposit buatan backend: `round((responsibility + cleanliness) / 2)`. Grade tetap ditentukan dari responsibility. |
| 7 | Kalau `complete_game_session` dipanggil dua kali? | Idempoten: hasil tersimpan dikembalikan dan tidak ditimpa, dan achievement tetap dicek. |
| 8 | Kenapa stats masih dikirim dari client? | Beberapa angka hanya diketahui simulasi dunia 3D. Server memvalidasi tipe dan rentang. Ini keterbatasan yang kami akui. |
| 9 | Bagaimana tie-break leaderboard? | Skor terbaik menurun, lalu `achieved_at` paling awal, lalu username. |
| 10 | Apa isi `survey_comparison` dan siapa yang boleh lihat? | Rata-rata pre/post dan delta. Hanya pemilik data (`p_user_id = auth.uid()`); selain itu null. |
| 11 | Bagaimana analitik admin diamankan? | `get_admin_analytics` memanggil `is_admin()`, yang mengecek `profiles.role` untuk `auth.uid()`. Bukan admin → `not_admin`. |
| 12 | Apa yang terjadi kalau pemain keluar di tengah game? | `onReturnToTitle` memanggil `abandon_game_session`, jadi sesi ditandai `abandoned`. |

### (e) Jangan sampai salah bicara

- **Jangan bilang skor dihitung di browser.** `scoring.ts` hanya preview tampilan; yang resmi adalah `calculate_final_scores` di database.
- **Jangan bilang client mengirim delta pilihan.** Yang dikirim ke `submit_answer` hanya id sesi, id pertanyaan, dan label opsi; untuk completion hanya enam angka stats.
- **Jangan bilang grade dihitung dari total score.** Di backend, `final_grade` diambil dari responsibility.
- **Jangan bilang `complete_game_session` menimpa hasil setelah selesai.** Setelah completed, hasil lama dikembalikan.
- **Jangan bilang leaderboard memakai skor terakhir.** Yang dipakai skor terbaik per user.
- **Jangan bilang hasil survey bisa dilihat siapa saja.** Hanya pemilik data.
- **Jangan mengklaim fitur yang belum ada:** reset password, realtime/websocket, rate limiting, moderasi konten, atau captcha.
- **Jangan bilang game tamu tersimpan ke database.** Hasilnya ditahan dulu di localStorage sampai user login.

---

## Keseimbangan beban

### Penjelasan jujur

Pembagian ini tidak simetris, dan itu wajar karena bentuk pekerjaannya beda.

- **Anggota 1 memegang bagian yang dalam.** Kalau dihitung intinya, ada 3 migrasi besar (skema, seed, RLS/grant) ditambah auth. File daftarnya juga menyertakan migrasi guard role, jadi totalnya 4 file migrasi, sekitar 574 baris SQL. Auth juga bukan pekerjaan tipis: `auth.tsx` 319 baris dan `types.ts` 417 baris.
- **Anggota 2 memegang bagian yang lebar.** Dua migrasi RPC berisi 12 fungsi, sekitar 782 baris SQL, ditambah 10 modul TypeScript backend (sekitar 1.025 baris), 6 titik sambung di `App.tsx`, dan 5 panel UI. Kalau dihitung inti alurnya, ada 7 modul yang paling sering dibahas (gameSync, sessions, answers, results, scoring, history, leaderboard); tiga sisanya (stats, achievements, analytics) adalah jalur query yang lebih pendek.

Artinya: Anggota 1 harus siap dijelaskan konsepnya (kenapa RLS, kenapa grant kolom, kenapa trigger), sedangkan Anggota 2 harus siap dijelaskan alurnya (dari klik mulai sampai hasil tersimpan). Keduanya sama-sama harus bisa menunjukkan kode.

### Tabel perkiraan bobot

| Ukuran | Anggota Backend 1 | Anggota Backend 2 |
|---|---|---|
| File migrasi SQL | 4 file (roles, schema, seed, RLS/grant) | 2 file (session RPC, query RPC) |
| Baris SQL | ±574 baris | ±782 baris |
| Fungsi RPC yang ditulis | 0 (hanya trigger `handle_new_user` dan `set_updated_at`) | 12 fungsi: 10 publik (termasuk `is_admin`) + 2 internal |
| Modul TypeScript backend | 3 file: `client.ts`, `auth.tsx`, `types.ts` (±768 baris) | 10 file (±1.025 baris) |
| Panel UI | 2: `AuthForm`, `ProfilePanel` | 5: History, Leaderboard, PublicProfile, Achievements, Admin |
| Titik sambung `App.tsx` | Tidak ada | 6 titik (988, 1043, 1049, 1117, 1420, 1424) |
| Bentuk pekerjaan | Dalam: konsep akses dan identitas | Lebar: alur permainan dan integrasi |
| Risiko utama | Salah menjelaskan RLS/grant, atau mengklaim fitur keamanan yang belum ada | Salah menjelaskan sumber skor, atau lupa satu titik sambung |

Catatan: `AccountOverlay.tsx` adalah rumah bersama kedua panel. File itu tidak dimiliki salah satu anggota saja; yang membahas tab Admin harus menyebut baris 146–151, yang membahas profil/riwayat/peringkat menyebut isi tabnya.

### Saran penyeimbangan

1. **Anggota 1 juga menjelaskan profil publik dan grant kolom.** Dua topik ini sebenarnya bagian keamanan, jadi cocok dengan fokusnya, dan membuat bagiannya tidak hanya "login".
2. **Anggota 2 juga menjelaskan achievement dan analitik admin.** Keduanya sudah ada di file-nya, tetapi mudah terlewat karena waktunya habis di alur utama.
3. **Pertukaran kecil saat tanya jawab:** Anggota 1 menyiapkan jawaban satu pertanyaan tentang skor, Anggota 2 menyiapkan satu pertanyaan tentang RLS. Tujuannya supaya tidak ada area yang benar-benar kosong kalau salah satu ditanya hal di luar bagiannya.
4. **Pembagian pertanyaan:** Anggota 1 menjawab soal identitas, akses, dan kunci; Anggota 2 menjawab soal alur, penyimpanan, dan skor. Kalau pertanyaannya campuran, yang lebih dekat menjawab dulu, yang lain melengkapi.

---

## Pembagian waktu presentasi

Total 8 menit + 2 menit tanya jawab.

| Waktu | Pembicara | Bagian |
|---|---|---|
| 0:00–0:25 | Anggota 1 | Pembukaan dan pembagian tugas |
| 0:25–1:00 | Anggota 1 | Teknologi, catatan Express tidak dipakai |
| 1:00–1:30 | Anggota 1 | Kenapa Supabase |
| 1:30–2:15 | Anggota 1 | 11 tabel dalam 3 grup |
| 2:15–2:50 | Anggota 1 | Register → `auth.users` → trigger → `profiles` |
| 2:50–3:20 | Anggota 1 | Autentikasi di `auth.tsx` |
| 3:20–3:55 | Anggota 1 | Keamanan: RLS, grant kolom, SECURITY DEFINER, kunci |
| 3:55–4:00 | Anggota 1 | Transisi ke Anggota 2 |
| 4:00–4:20 | Anggota 2 | Jalur `supabase-js` → RPC, tanpa Express |
| 4:20–5:00 | Anggota 2 | Mulai game: `start_game_session` |
| 5:00–5:35 | Anggota 2 | Jawaban: `submit_answer` |
| 5:35–6:20 | Anggota 2 | Rumus penilaian |
| 6:20–6:50 | Anggota 2 | Selesai: `complete_game_session` dan achievement |
| 6:50–7:15 | Anggota 2 | Riwayat, profil publik, leaderboard |
| 7:15–7:40 | Anggota 2 | Statistik, survey, admin |
| 7:40–8:00 | Berdua | Penutup bersama |
| 8:00–10:00 | Berdua | Tanya jawab |

Kalau waktu mepet, potong "Kenapa Supabase" dan "Statistik pemain". Jangan potong keamanan, rumus skor, dan idempotensi.

---

## Rencana latihan

### Putaran 1 — Hafal alur (sekitar 30 menit)

Tujuan: tahu urutan, bukan hafal kata per kata.

1. Masing-masing membaca bagiannya dengan suara keras sambil jalan, 5 menit per orang.
2. Tanpa slide dan tanpa teks, ulangi hanya poin kuncinya.
3. Cek: apakah lima hal ini sudah muncul? (a) nama file, (b) nama fungsi, (c) satu contoh data, (d) satu batasan yang diakui, (e) transisi ke pembicara berikutnya.

### Putaran 2 — Dengan slide dan demo lokal (sekitar 45 menit)

Tujuan: terbiasa menunjuk layar, bukan menatap naskah.

1. Siapkan demo: `bun install`, `bun run dev` → http://localhost:3000, dengan `.env` berisi URL dan anon key.
2. Latih alur demo: register/login → mulai game → satu pilihan → selesai → lihat hasil → leaderboard → admin (kalau akun admin tersedia).
3. Salin pertanyaan dari tabel (d) ke potongan kertas. Bergantian bertanya: masing-masing 5 pertanyaan acak.
4. Aturan: jawaban maksimal 30 detik. Kalau lebih, potong dan ulangi.

### Putaran 3 — Simulasi penuh (sekitar 30 menit)

Tujuan: mengukur waktu dan daya tahan.

1. Jalankan penuh 8 menit tanpa berhenti, lalu 2 menit tanya jawab dengan teman sebagai penguji.
2. Rekam (video atau voice note). Setelah selesai, dengarkan ulang dan catat:
   - bagian yang melewati batas waktu,
   - istilah yang disebut tanpa penjelasan,
   - kebiasaan pengisi ("eee", "gitu", "kan"),
   - pertanyaan yang dijawab ragu.
3. Evaluasi: beri tanda pada naskah, bukan pada ingatan. Ulangi hanya bagian yang bermasalah satu kali lagi.

### Checklist sebelum besok

- [ ] `.env` berisi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`, bukan placeholder.
- [ ] Aplikasi jalan di `localhost:3000` dan panel akun bisa dibuka.
- [ ] Akun uji untuk pemain dan akun admin tersedia.
- [ ] Supabase Dashboard sudah dibuka di tab lain untuk Table Editor / SQL Editor.
- [ ] Naskah dicetak atau dibuka di perangkat kedua supaya tidak menutupi slide.
- [ ] Setiap orang bisa menjawab minimal satu pertanyaan di area pasangannya.
- [ ] Tidak ada klaim fitur yang belum ada (reset password, realtime, upload avatar, rate limiting).
