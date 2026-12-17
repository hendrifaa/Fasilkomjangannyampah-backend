# Naskah Presentasi Backend — "Tinggalkan yang Baik"

**Durasi inti:** 8 menit (2 pembicara, masing-masing 4 menit) + 2 menit tanya jawab.
**Sumber fakta:** kode di repo dan `BACKEND_FACTS.md`. Jangan menambah klaim di luar itu.

**Penanda di naskah:**

- `[JEDA]` = berhenti sebentar, tarik napas.
- `[TUNJUK SLIDE]` = pindah slide / tunjuk bagian layar.
- `[DEMO]` = bagian yang bisa diperagakan.
- **Kalau ditanya** = jawaban singkat yang sudah disiapkan.

**Catatan operator sebelum tampil:** demo backend dijalankan **lokal** (`bun install`, lalu `bun run dev` ke http://localhost:3000) dengan file `.env` berisi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`. Domain publik `jangansampah.web.id` masih menyajikan build lama yang belum memuat Supabase, jadi jangan berjanji demo dari domain itu. Untuk melihat isi database, buka Supabase Dashboard → Table Editor / SQL Editor.

---

## SPEAKER 1 — Database, Supabase, Autentikasi, Keamanan

### Pembukaan dan pembagian tugas (0:00–0:25)

> Selamat pagi/siang Pak/Bu. Kami dari kelompok Tinggalkan yang Baik. Game-nya 3D, tentang etika kampus, dan hari ini kami fokus ke bagian backend.
>
> Saya bagian database dan keamanan. Partner saya bagian alur permainan, penyimpanan jawaban, penilaian, dan integrasi ke tampilan.
>
> Jadi totalnya sekitar 8 menit: saya 4 menit pertama, partner saya 4 menit terakhir.

`[JEDA]`

### Teknologi yang dipakai (0:25–1:00)

`[TUNJUK SLIDE: daftar teknologi]`

> Frontend-nya React 19, Vite 8, TypeScript, Three.js untuk tampilan 3D-nya, Tailwind 4 untuk styling, dan Supabase untuk backend. Semuanya bisa dicek di `package.json`.
>
> Satu hal yang sering ditanya: di dependencies ada Express. Tapi Express itu **tidak dipakai**. Itu sisa template. Di repo ini tidak ada folder `server/` atau `api/`. Jadi kami tidak punya server Node sendiri.

**Kalau ditanya: "Berarti backend-nya di mana?"**
> Di Supabase. Isinya Postgres, Auth, dan fungsi RPC. Browser memanggilnya langsung memakai anon key.

### Kenapa Supabase, bukan bikin server sendiri (1:00–1:30)

> Proyek ini butuh tiga hal sekaligus: database relasional, login, dan aturan akses.
>
> Supabase sudah menyediakan ketiganya dalam satu layanan: Postgres, Auth, dan Row Level Security. Jadi kami tidak perlu menulis dan merawat server sendiri. Logika penilaian juga bisa kami taruh sebagai fungsi SQL di database, bukan di browser.
>
> Yang dipakai di browser cuma anon key. Aksesnya tetap dibatasi RLS.

**Kalau ditanya: "Kenapa tidak pakai Express saja?"**
> Bisa, tapi berarti kami harus menulis endpoint sendiri, mengelola token sendiri, dan mengatur izin sendiri. Dengan Supabase, Auth dan policy sudah disediakan, jadi kami fokus ke logika permainan.

### Struktur database: 11 tabel, 3 grup (1:30–2:15)

`[TUNJUK SLIDE: diagram 11 tabel]`

> Di database ada 11 tabel. Saya kelompokkan jadi tiga.
>
> **Grup pertama, identitas pemain:** `profiles`. Isinya username, display name, avatar, role, dan pilihan `share_answers`.
>
> **Grup kedua, konten permainan:** `chapters`, `questions`, `answer_options`, dan `achievements`. Ini konten statis yang di-seed.
>
> **Grup ketiga, jejak permainan:** `game_sessions`, `user_answers`, `game_results`, `user_surveys`, `user_reflections`, dan `user_achievements`.
>
> Satu tambah empat tambah enam: total 11. Semuanya didefinisikan di `supabase/migrations/20261217090100_initial_schema.sql`. Kontrak tipe-nya ada di `src/backend/types.ts`.

`[JEDA]`

### Alur data user: register sampai profiles (2:15–2:50)

> Waktu user daftar, email dan password dikelola Supabase di tabel `auth.users`. Itu tabel bawaan Auth, bukan tabel buatan kami.
>
> Setelah baris user dibuat, ada trigger `on_auth_user_created` yang memanggil fungsi `handle_new_user()`. Fungsi ini SECURITY DEFINER, jadi dia punya izin menulis ke `profiles`.
>
> Isi fungsinya: ambil username dari metadata pendaftaran atau dari bagian depan email, bersihkan ke pola `^[a-z0-9_]{3,20}$`, potong maksimal 20 karakter. Kalau username sudah dipakai, ditambah suffix acak, maksimal lima percobaan. Lalu dibuat satu baris di `profiles`.
>
> Jadi `profiles` itu dibuat otomatis oleh database, bukan oleh browser.

### Autentikasi (2:50–3:20)

> Untuk auth, kodenya di `src/backend/auth.tsx`. Ada `signUp`, `signIn`, `signOut`, `refreshProfile`, dan `updateProfile`.
>
> `signUp` memanggil `supabase.auth.signUp`, dan sebelumnya memvalidasi username 3–20 karakter, password minimal 6, dan display name maksimal 50.
>
> `signIn` memakai `signInWithPassword`. `signOut` memanggil `supabase.auth.signOut`.
>
> `updateProfile` menulis ke tabel `profiles` langsung, bukan lewat RPC. Tapi kolom yang boleh diubah dibatasi, dan itu masuk ke bagian berikutnya.

`[DEMO]` Login singkat, lalu buka Supabase Dashboard → Table Editor → `profiles`, tunjukkan baris profil yang dibuat otomatis.

`[JEDA]`

### Keamanan: RLS, grant kolom, SECURITY DEFINER, anon vs service-role (3:20–3:55)

`[TUNJUK SLIDE: tiga lapis keamanan]`

> Keamanannya ada tiga lapis.
>
> **Pertama, RLS.** Row Level Security aktif di 11 tabel, diatur di `20261217090500_rls_and_grants.sql`. Contohnya: `game_sessions` hanya bisa dibaca pemiliknya; `profiles` bisa dibaca publik; `game_results` bisa dibaca user yang sudah login.
>
> **Kedua, grant kolom.** Di tabel `profiles`, client hanya boleh update `username`, `display_name`, `avatar_url`, dan `share_answers`. Kolom `role` sengaja dicabut. Jadi user tidak bisa menjadikan dirinya admin dari browser.
>
> **Ketiga, SECURITY DEFINER.** RPC seperti `submit_answer` dan `complete_game_session` berjalan dengan hak pemilik fungsi, tapi di dalamnya tetap mengecek `auth.uid()`.
>
> Dan yang penting: anon key yang ada di browser itu bukan service-role key. Service-role key tidak pernah dipakai di frontend.

**Kalau ditanya: "Kalau anon key bocor?"**
> Anon key memang publik, dia ada di bundle browser. Yang melindungi data adalah RLS dan grant. Selama policy benar, anon key tidak membuka data orang lain.

**Kalau ditanya: "Bisa tidak user mengubah skor langsung?"**
> Tidak. Tidak ada policy insert, update, atau delete untuk `game_sessions`, `user_answers`, dan `game_results`. Satu-satunya jalan menulis adalah RPC SECURITY DEFINER.

### Penutup dan transisi (3:55–4:00)

> Oke, itu bagian saya. Sekarang partner saya jelaskan apa yang terjadi setelah pemain menekan tombol mulai.

---

## SPEAKER 2 — Alur Permainan, Penyimpanan Jawaban, Penilaian, Integrasi

### Sambutan dan cara frontend bicara ke backend (4:00–4:20)

> Terima kasih. Saya lanjut dari pertanyaan: frontend ini bicara ke backend-nya bagaimana?
>
> Kami pakai `supabase-js`. Contohnya di `src/backend/sessions.ts`, `startSession` memanggil `supabase.rpc('start_game_session', ...)`. Jadi jalurnya: React memanggil fungsi RPC di Postgres, lalu hasilnya balik ke React. Tidak ada Express yang kami tulis sendiri.
>
> Env yang dipakai cuma dua: `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`.

### Mulai game: `start_game_session` (4:20–5:00)

> Waktu pemain menekan mulai, `App.tsx` baris 1043 memanggil `gameSync.onGameStart(preSurvey)`. `gameSync` itu state machine singleton di `src/backend/gameSync.ts`. Dari situ dipanggil `start_game_session`.
>
> Fungsi SQL-nya ada di `20261217090300_game_session_rpcs.sql`. Yang penting: fungsi ini menandai **semua** sesi `in_progress` milik user itu jadi `abandoned` dulu, baru membuat sesi baru. Jadi tidak mungkin ada dua sesi aktif sekaligus.
>
> Kalau pre-survey-nya valid, jawabannya ikut disimpan ke `user_surveys` dengan phase `pre`.

`[DEMO]` Tekan mulai, lalu tunjukkan baris baru di `game_sessions` dengan status `in_progress`.

**Kalau ditanya: "Kalau user klik mulai dua kali?"**
> Panggilan kedua meng-abandon sesi pertama, lalu membuat sesi baru. Hasil akhirnya tetap satu sesi aktif.

### Jawaban: `submit_answer`, `q_ch1`/`q_ch2`/`q_ch3` (5:00–5:35)

> Setiap pilihan dialog, `App.tsx` baris 1117 memanggil `gameSync.onChoiceSelected(...)`. Pengirimannya ke `submit_answer` lewat `src/backend/answers.ts`.
>
> Chapter index 0, 1, 2 dipetakan ke `q_ch1`, `q_ch2`, `q_ch3` oleh `CHAPTER_QUESTION_IDS` di `types.ts`.
>
> Di database, `submit_answer` mengunci baris sesi dengan `for update`. Kalau sesi bukan milik pemanggil, ditolak dengan `session_not_found`. Kalau sesi sudah tidak aktif, ditolak dengan `session_not_active`. Lalu opsi dicari berdasarkan `question_id` dan label.
>
> Kalau pertanyaan itu sudah dijawab, unique constraint menolak, dan dilempar `already_answered`. Di frontend, error itu dianggap sukses, karena jawaban pertama memang sudah tersimpan.

**Kalau ditanya: "Delta skor dikirim dari browser?"**
> Tidak ke `submit_answer`. Yang dikirim hanya id sesi, id pertanyaan, dan label opsi. Delta diambil server dari `answer_options`.

### Penilaian: rumus responsibility dan cleanliness (5:35–6:20)

`[TUNJUK SLIDE: rumus]`

> Penilaian sepenuhnya di server, di fungsi `calculate_final_scores`.
>
> **Responsibility** = 30 + `min(1, action_points/388)` × 40 + total delta pilihan.
>
> **Cleanliness** = 30 + trash/26 × 32 + wipes/3 × 7 + tidies/8 × 8 + returns/4 × 8 + spots/6 × 15 − total penalty.
>
> Keduanya di-clamp 0 sampai 100. **Total score** = rata-rata keduanya, dibulatkan. **Grade** diambil dari responsibility: 90 ke atas S, 80 A, 65 B, 50 C, sisanya D.
>
> Yang penting: total delta pilihan dan penalty diambil dari database, dari `user_answers` join `answer_options`. Bukan dari browser. Browser hanya mengirim enam angka statistik dunia: `action_points`, `disposed_trash`, `completed_wipes`, `completed_tidies`, `completed_returns`, `completed_spots`.
>
> Enam angka itu pun divalidasi ketat: harus bilangan bulat dan dalam rentang, misalnya action points 0–388 dan trash 0–26. Kalau tidak, server melempar `invalid_stats`.

**Kalau ditanya: "Berarti skor masih bisa dimanipulasi lewat stats?"**
> Tidak sepenuhnya. Server memvalidasi tipe dan rentangnya. Tapi jujur, server belum bisa membuktikan pemain benar-benar menyelesaikan spot di dunia 3D. Itu keterbatasan yang kami akui.

### Selesai: `complete_game_session`, idempoten, `game_results`, achievement (6:20–6:50)

> Waktu cerita selesai, `App.tsx` baris 988 memanggil `onGameFinished(stats)`, dijaga `completionSentRef` supaya tidak terkirim dua kali. Lalu `complete_game_session` dipanggil.
>
> Di dalamnya: kalau sesi sudah `completed`, hasil yang tersimpan dikembalikan dan tidak ditimpa. Itu idempoten. Kalau belum, sesi di-update jadi completed, hasil disimpan ke `game_results`, lalu `award_achievements` dipanggil.
>
> Achievement-nya otomatis. Contoh: `eco_hero` kalau cleanliness 90 atau lebih, `responsible_student` kalau enam spot selesai dan responsibility 65 atau lebih.

`[DEMO]` Selesaikan game, lalu tunjukkan satu baris `game_results` dan achievement yang muncul di panel akun.

**Kalau ditanya: "Kalau jaringan putus lalu dikirim ulang?"**
> Aman. `complete_game_session` idempoten, jadi tidak ada baris hasil ganda, dan skornya tetap sama.

### Riwayat, profil publik, leaderboard (6:50–7:15)

> **Riwayat:** `src/backend/history.ts` membaca `game_sessions` milik sendiri, lalu `game_results`-nya.
>
> **Profil publik:** `getPublicProfile` membaca `profiles`. Jawaban orang lain hanya bisa dilihat kalau pemiliknya mengaktifkan `share_answers`. Itu opt-in, default-nya false.
>
> **Leaderboard:** `get_leaderboard` dengan period `all`, `week`, atau `day`. Yang diambil skor terbaik per user, lalu diurutkan skor tertinggi, lalu yang lebih dulu mencapai skor itu, lalu username. Jadi tie-break-nya jelas.

**Kalau ditanya: "Semua orang bisa lihat jawaban saya?"**
> Tidak. Kalau `share_answers` masih false, RPC mengembalikan hasil kosong untuk orang lain. Pemilik tetap bisa melihat punyanya sendiri.

### Statistik pemain, survey, admin (7:15–7:40)

> `get_player_stats` menghitung total game, completed, abandoned, skor tertinggi, rata-rata, dan `survey_comparison`.
>
> Tapi `survey_comparison` hanya diisi kalau yang minta adalah pemilik data. Kalau bukan, hasilnya null. Jadi perbandingan survey itu privat.
>
> Terakhir admin. `get_admin_analytics` mengecek `is_admin()` dulu. Kalau bukan admin, dilempar `not_admin`. Di UI, tab Admin hanya muncul kalau `profile.role === 'admin'`, di `AccountOverlay.tsx` baris 146–151.

**Kalau ditanya: "Siapa yang bisa jadi admin?"**
> Role admin dipromosikan manual lewat SQL di dashboard. Tidak ada halaman untuk mengubah role, dan client memang tidak punya izin ke kolom itu.

### Penutup bersama (7:40–8:00)

> Jadi kesimpulannya: semua penulisan data permainan lewat RPC, semua perhitungan skor ada di database, dan akses data dibatasi RLS.
>
> Kalau ada yang mau ditanyakan, kami berdua siap. Terima kasih.

---

## Pembagian waktu

| Waktu | Pembicara | Bagian | Target |
|---|---|---|---|
| 0:00–0:25 | Speaker 1 | Pembukaan + pembagian tugas | Perkenalan jelas, tidak bertele-tele |
| 0:25–1:00 | Speaker 1 | Teknologi + catatan Express | Sebut 6 teknologi, tegaskan Express tidak dipakai |
| 1:00–1:30 | Speaker 1 | Kenapa Supabase | Tiga kebutuhan: DB, auth, akses |
| 1:30–2:15 | Speaker 1 | 11 tabel, 3 grup | Sebut angka 1 + 4 + 6 |
| 2:15–2:50 | Speaker 1 | Register → `auth.users` → trigger → `profiles` | Sebut nama fungsi `handle_new_user` |
| 2:50–3:20 | Speaker 1 | Autentikasi di `auth.tsx` | Sebut 5 fungsi utama |
| 3:20–3:55 | Speaker 1 | Keamanan 3 lapis | RLS, grant kolom, SECURITY DEFINER |
| 3:55–4:00 | Speaker 1 | Transisi | Serahkan ke Speaker 2 |
| 4:00–4:20 | Speaker 2 | Sambutan + jalur `supabase-js` → RPC | Tegaskan tanpa Express |
| 4:20–5:00 | Speaker 2 | `start_game_session` | Sesi lama jadi abandoned |
| 5:00–5:35 | Speaker 2 | `submit_answer` | Tolak duplikat dan sesi orang lain |
| 5:35–6:20 | Speaker 2 | Rumus skor | Tegaskan delta dari database |
| 6:20–6:50 | Speaker 2 | `complete_game_session` | Idempoten + achievement |
| 6:50–7:15 | Speaker 2 | Riwayat, profil publik, leaderboard | Opt-in dan tie-break |
| 7:15–7:40 | Speaker 2 | Statistik, survey, admin | Survey pemilik saja |
| 7:40–8:00 | Berdua | Penutup | Kalimat penutup bersama |

**Cadangan:** kalau waktu mepet, potong bagian "Kenapa Supabase" dan "Statistik pemain" menjadi satu kalimat masing-masing. Yang tidak boleh dipotong: keamanan, rumus skor, dan idempotensi.

---

## Kalimat transisi yang bisa dipakai

- Dari pembukaan ke teknologi: *"Kami mulai dari apa yang dipakai di proyek ini."*
- Dari teknologi ke Supabase: *"Dari daftar itu, yang paling berperan di backend adalah Supabase."*
- Dari database ke alur user: *"Setelah tahu tabelnya, sekarang bagaimana user masuk ke situ."*
- Dari auth ke keamanan: *"Login saja tidak cukup, jadi ada tiga lapis pengamanan."*
- Transisi wajib Speaker 1 ke Speaker 2: *"Sekarang partner saya jelaskan apa yang terjadi setelah pemain menekan tombol mulai."*
- Di dalam bagian Speaker 2: *"Kalau menjawab sudah aman, pertanyaannya: skornya dari mana?"*
- Dari penilaian ke penyelesaian: *"Setelah skor dihitung, hasilnya disimpan sekali dan tidak bisa dobel."*
- Menutup: *"Intinya, database yang memutuskan, bukan browser. Kami berdua siap dijawab pertanyaannya."*
