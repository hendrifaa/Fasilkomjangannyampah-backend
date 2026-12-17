# Panduan Belajar Backend "Tinggalkan yang Baik"

Dokumen ini buat belajar backend dari nol, pakai project kita sendiri sebagai contoh.
Bahasa santai, kalimat pendek. Semua nama tabel, fungsi, dan file di sini diambil
langsung dari kode, bukan karangan.

Repo: `https://github.com/hendrifaa/Fasilkomjangannyampah-backend`
Backend: Supabase (Postgres + Auth + RPC), dipanggil dari browser.

---

## A. Apa itu backend?

**Apa artinya.**
Backend itu bagian aplikasi yang jalan di server, bukan di browser kamu. Frontend
(React) cuma yang kamu lihat dan klik. Backend yang menyimpan data, memeriksa siapa
boleh apa, dan menghitung hal-hal penting.

**Kenapa dipakai.**
Browser itu wilayah user. Apa pun yang jalan di browser bisa dibuka DevTools,
diubah, atau dipalsukan. Jadi keputusan yang menyangkut skor, data pemain lain, dan
izin akses harus diambil di tempat yang user tidak bisa ubah. Itu tugas backend.

**Bagaimana kita mengimplementasikannya.**
Di project ini tidak ada server Node/Express buatan sendiri. `express` memang ada di
`package.json`, tapi itu sisa template dan tidak dipakai saat runtime. "Backend" kita
adalah Supabase: Postgres untuk data, Supabase Auth untuk login, dan fungsi SQL (RPC)
untuk logika. Browser memanggilnya langsung lewat `@supabase/supabase-js` dengan
**anon key** yang memang publik.

**Contoh nyata dari kode.**
- `src/backend/client.ts` → `getSupabase()` membuat satu koneksi Supabase untuk seluruh aplikasi.
- `supabase/migrations/20261217090300_game_session_rpcs.sql` → `submit_answer`, `complete_game_session`: logika yang tidak boleh dijalankan di browser.

---

## B. Kenapa aplikasi kita butuh backend?

**Apa artinya.**
Butuh backend artinya ada hal-hal yang tidak boleh diselesaikan di browser saja.

**Kenapa dipakai.**
Ada tiga alasan konkret di game kita:

1. **Skor harus dihitung di server.** Kalau browser yang menghitung, pemain tinggal
   ubah angka di DevTools dan dapat grade S.
2. **Data harus tahan lama.** Riwayat, pencapaian, dan leaderboard harus tetap ada
   walau browser ditutup atau ganti perangkat.
3. **Data pemain lain harus dibatasi.** Jawaban orang lain hanya boleh dilihat kalau
   pemiliknya mengizinkan.

**Bagaimana kita mengimplementasikannya.**
Browser hanya mengirim fakta mentah (jawaban apa yang dipilih, statistik dunia), lalu
server yang menentukan akibatnya. Contoh paling jelas: saat menyimpan jawaban, server
mengambil `score_awarded` dari tabel `answer_options`, bukan dari angka yang dikirim
klien.

**Contoh nyata dari kode.**
```sql
-- supabase/migrations/20261217090300_game_session_rpcs.sql (submit_answer)
insert into public.user_answers
  (session_id, question_id, selected_option, score_awarded, answer_order)
values
  (p_session_id, p_question_id, v_option.id, v_option.score_delta, v_answer_order);
```
Perhatikan `v_option.score_delta`. Itu dibaca dari database. Klien tidak mengirim delta.

---

## C. Apa itu Supabase?

**Apa artinya.**
Supabase itu layanan yang sudah menyiapkan Postgres, sistem login (Auth), API otomatis
atas tabel (PostgREST), dan tempat menjalankan fungsi SQL (RPC). Jadi kita dapat
"backend siap pakai" tanpa harus menulis server sendiri.

**Kenapa dipakai.**
Karena kita tetap bisa menulis SQL asli dan melihat datanya, tapi tidak perlu
mengurus deployment server, koneksi database, atau hashing password. Cocok untuk
project mahasiswa: cepat, gratis, dan tetap transparan.

**Bagaimana kita mengimplementasikannya.**
- Project Supabase: ref `gllriyhxgmqshhasnotl`, region Singapore.
- URL dan key disimpan di `.env`: `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`.
- Keduanya publik. **Service-role key tidak pernah dipakai di frontend.**
- Kalau env kosong atau masih placeholder, `isBackendEnabled` bernilai `false` dan game tetap bisa dimainkan tanpa backend.

```ts
// src/backend/client.ts
export const isBackendEnabled: boolean =
  supabaseUrl.length > 0 &&
  supabaseAnonKey.length > 0 &&
  !supabaseUrl.includes('YOUR_PROJECT_REF') &&
  !supabaseAnonKey.includes('YOUR_SUPABASE_ANON_KEY') &&
  supabaseUrl.startsWith('http');
```

**Contoh nyata dari kode.**
`src/backend/client.ts` → `getSupabase()` (singleton), dipakai semua modul di `src/backend/*`.

---

## D. Apa itu database?

**Apa artinya.**
Database itu lemari arsip. Tabel = laci. Baris = satu map di dalam laci. Kolom = isi
seragam tiap map (nama, tanggal, skor, dan seterusnya).

**Kenapa dipakai.**
Supaya data rapi, tidak dobel, dan bisa dicari. Kalau semua disimpan di satu file JSON,
mudah bentrok dan susah mengambil "semua jawaban sesi X" atau "skor terbaik tiap user".

**Bagaimana kita mengimplementasikannya.**
Kita pakai Postgres di Supabase, dengan 11 tabel. Setiap baris punya **primary key**
(anggaplah NIK): kolom yang pasti unik. Dan banyak baris punya **foreign key** (anggaplah
nomor KK): kolom yang menunjuk ke baris di tabel lain.

Semua struktur dibuat lewat migrasi SQL di `supabase/migrations/`:

| Migrasi | Isi |
|---|---|
| `20261217090000_create_supabase_roles.sql` | guard role anon/authenticated/service_role |
| `20261217090100_initial_schema.sql` | 11 tabel + trigger |
| `20261217090200_seed_game_content.sql` | isi chapter, pertanyaan, opsi, achievement |
| `20261217090300_game_session_rpcs.sql` | skor + siklus sesi |
| `20261217090400_query_rpcs.sql` | leaderboard, statistik, data publik, admin |
| `20261217090500_rls_and_grants.sql` | RLS + hak akses |

**Contoh nyata dari kode.**
```sql
-- supabase/migrations/20261217090100_initial_schema.sql
create table public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'in_progress'
    check (status in ('in_progress', 'completed', 'abandoned')),
  ...
);
```

---

## E. Apa itu API?

**Apa artinya.**
API itu loket layanan. Kamu tidak masuk gudang sendiri. Kamu isi formulir, petugas
yang mengambil dan mengecek. API = pintu resmi antara aplikasi dan database.

**Kenapa dipakai.**
Supaya semua permintaan lewat satu pintu yang bisa diperiksa: siapa kamu, boleh atau
tidak, datanya valid atau tidak.

**Bagaimana kita mengimplementasikannya.**
Ada dua gaya pemanggilan:

- **Tabel langsung (PostgREST):** `supabase.from('profiles').select('*')`. Cocok untuk baca/tulis sederhana yang sudah dijaga RLS.
- **RPC (Remote Procedure Call):** `supabase.rpc('submit_answer', {...})`. Cocok untuk logika yang harus dihitung server. RPC kita adalah fungsi SQL.

Ada 12 fungsi SQL di backend:

| Fungsi | Jenis |
|---|---|
| `start_game_session` | RPC pemain |
| `submit_answer` | RPC pemain |
| `abandon_game_session` | RPC pemain |
| `complete_game_session` | RPC pemain |
| `get_leaderboard` | RPC pemain |
| `get_player_stats` | RPC pemain |
| `get_public_session_answers` | RPC pemain |
| `get_public_reflections` | RPC pemain |
| `get_admin_analytics` | RPC admin |
| `is_admin()` | helper, dipakai `get_admin_analytics` |
| `calculate_final_scores` | internal, hanya `service_role` |
| `award_achievements` | internal, hanya `service_role` |

**Contoh nyata dari kode.**
```ts
// src/backend/sessions.ts
const { data, error } = await supabase.rpc('start_game_session', {
  p_pre_survey: preSurvey ?? null,
});
```

---

## F. Apa yang terjadi saat pemain mulai bermain?

**Apa artinya.**
Urutan dari klik "main" sampai server punya catatan sesi baru.

**Kenapa dipakai.**
Supaya setiap permainan punya satu identitas sesi (`session_id`). Semua jawaban dan
hasil nanti menempel ke sesi itu.

**Bagaimana kita mengimplementasikannya.**
1. `src/App.tsx` (baris 1043, di `resetAndStartStory`) memanggil `gameSync.onGameStart(preSurvey)`.
2. `src/backend/gameSync.ts` mengosongkan buffer, lalu menjalankan `startSession(preSurvey)`.
3. `src/backend/sessions.ts` memanggil RPC `start_game_session`.
4. Di server: kalau `auth.uid()` kosong, lempar `not_authenticated`. Lalu semua sesi `in_progress` milik user ditandai `abandoned`. Setelah itu insert sesi baru. Kalau ada pre-survey valid, simpan ke `user_surveys`.

```sql
-- supabase/migrations/20261217090300_game_session_rpcs.sql
update public.game_sessions
   set status = 'abandoned'
 where user_id = v_user_id
   and status = 'in_progress';

insert into public.game_sessions (user_id)
values (v_user_id)
returning id into v_session_id;
```

Kalau pemain belum login, tidak ada sesi dibuat. `gameSync` hanya mencatat pilihan di
memori (dan nanti di `localStorage` setelah game selesai).

**Contoh nyata dari kode.**
Tabel yang berubah saat ini: `game_sessions` (update + insert) dan `user_surveys` (insert fase `pre`).

---

## G. Bagaimana jawaban disimpan?

**Apa artinya.**
Setiap kali pemain memilih opsi A/B/C, pilihan itu dikirim ke server dan dicatat.

**Kenapa dipakai.**
Karena skor nanti dihitung dari catatan ini. Server butuh bukti jawaban, bukan cuma angka akhir dari browser.

**Bagaimana kita mengimplementasikannya.**
1. `src/App.tsx` (baris 1117) `handleSelectDialogueChoice` → `gameSync.onChoiceSelected(chapterIndex, optionLabel, scoreDelta)`.
2. `gameSync` menaruh jawaban di buffer lalu memanggil `submitChoiceAnswer`.
3. `src/backend/answers.ts` memetakan `chapterIndex` ke `CHAPTER_QUESTION_IDS = ['q_ch1','q_ch2','q_ch3']`, lalu memanggil RPC `submit_answer`.
4. Di server, baris sesi dikunci (`select ... for update`), dicek pemiliknya dan statusnya, opsi dicari, `answer_order` dihitung, lalu insert ke `user_answers`.

Kenapa ada `for update`? Supaya dua jawaban yang dikirim hampir bersamaan tidak mendapat nomor urut yang sama.

Kenapa `score_awarded` diambil dari opsi? Supaya pemain tidak bisa mengirim delta palsu.

Kalau jawaban yang sama dikirim dua kali, constraint `UNIQUE (session_id, question_id)` menolak. Server melempar `already_answered`, dan `answers.ts` menganggapnya sukses karena jawaban pertama sudah tersimpan.

```ts
// src/backend/answers.ts
if ((error.message ?? '').includes('already_answered')) {
  return { error: null, alreadyAnswered: true };
}
```

**Contoh nyata dari kode.**
Tabel yang berubah: `user_answers` (insert). Kalau gagal, `gameSync` menaruhnya di `retryQueue` untuk dikirim ulang saat game selesai.

---

## H. Bagaimana sistem penilaian bekerja?

**Apa artinya.**
Skor akhir terdiri dari dua angka 0 sampai 100: `responsibility` (tanggung jawab) dan
`cleanliness` (kebersihan), lalu digabung jadi `total_score`.

**Kenapa dipakai.**
Dua angka ini menangkap dua hal berbeda: pilihan moral di dialog dan aksi bersih-bersih di dunia 3D.

**Bagaimana kita mengimplementasikannya.**
Saat fase game menjadi `ended`, `src/App.tsx` (baris 988, dijaga `completionSentRef`
supaya tidak dobel) memanggil `gameSync.onGameFinished(stats)`. Klien hanya mengirim
6 angka statistik dunia:

```ts
// src/backend/types.ts (CompletionStats)
action_points, disposed_trash, completed_wipes,
completed_tidies, completed_returns, completed_spots
```

Klien **tidak** mengirim delta pilihan. Server mengambilnya dari database:

```sql
-- calculate_final_scores
select coalesce(sum(a.score_awarded), 0) into v_choice_delta
  from public.user_answers a where a.session_id = p_session_id;

select coalesce(sum(o.cleanliness_penalty), 0) into v_penalty
  from public.user_answers a
  join public.answer_options o on o.id = a.selected_option
 where a.session_id = p_session_id;
```

Sebelum menghitung, `p_stats` divalidasi ketat: harus object, harus punya 6 key, semua number, bilangan bulat, dan dalam rentang (action_points 0..388, trash 0..26, wipes 0..3, tidies 0..8, returns 0..4, spots 0..6). Kalau tidak, server melempar `invalid_stats`.

`src/backend/scoring.ts` (`previewScores`, `clampScore`) adalah salinan rumus yang sama di sisi klien. Fungsinya **hanya untuk pratinjau** dan saat ini **belum dipakai komponen UI mana pun** (hanya diekspor lewat `src/backend/index.ts`). Jadi angka resmi selalu dari database.

> Catatan jujur: `previewScores` di `scoring.ts` menentukan grade dari `total`, sedangkan `calculate_final_scores` di database menentukan grade dari `responsibility`. Kalau nanti pratinjau itu dipakai, hasilnya bisa berbeda di kasus tepi. Yang resmi tetap dari server.

**Contoh nyata dari kode.**
Rumusnya ada di `calculate_final_scores` (lihat "Ringkasan Rumus Skor" di bawah).

---

## I. Bagaimana hasil akhir dibuat?

**Apa artinya.**
Saat permainan selesai, server menghitung hasil resmi, menyimpannya permanen, dan memberi pencapaian.

**Kenapa dipakai.**
Supaya hasil tidak bisa diubah pemain, tidak dobel, dan bisa dipakai leaderboard.

**Bagaimana kita mengimplementasikannya.**
`gameSync.onGameFinished` menjalankan `flushAnswers` (kirim jawaban yang masih tertunda), lalu `src/backend/results.ts` `completeSession` memanggil RPC `complete_game_session`. Di server:

1. Baris sesi dikunci. Kalau bukan milik pemanggil → `session_not_found`. Kalau `abandoned` → `session_not_active`.
2. `calculate_final_scores` dipanggil (sekaligus memvalidasi `p_stats`).
3. Kalau sesi sudah `completed`, hasil lama dikembalikan tanpa dihitung ulang (**idempoten**), dan pencapaian tetap dicek.
4. Kalau belum, `game_sessions` di-update (`status = 'completed'`, `completed_at`, semua skor) lalu satu baris `game_results` di-insert.
5. `award_achievements` mengecek 4 kriteria dan menyimpan yang baru.

```sql
-- inti complete_game_session
insert into public.game_results
  (session_id, user_id, total_score, responsibility_score,
   cleanliness_score, completed_spots, final_grade)
values
  (p_session_id, v_user_id, v_scores.total_score, v_scores.responsibility_score,
   v_scores.cleanliness_score, v_scores.completed_spots, v_scores.final_grade);
```

Idempoten artinya: panggil dua kali, hasilnya tetap satu baris. Itu mungkin karena `session_id` di `game_results` UNIQUE.

**Contoh nyata dari kode.**
Tabel yang berubah: `game_sessions` (update), `game_results` (insert), `user_achievements` (insert).

---

## J. Bagaimana riwayat permainan bekerja?

**Apa artinya.**
Daftar permainan yang pernah kamu mainkan, plus detail tiap sesi.

**Kenapa dipakai.**
Supaya pemain bisa melihat perkembangan dan membuka lagi jawaban serta refleksinya.

**Bagaimana kita mengimplementasikannya.**
Tidak ada API riwayat buatan sendiri. `src/backend/history.ts` membaca tabel langsung, dan RLS yang menyaring:

- `listMySessions()` → `select * from game_sessions order by started_at desc`, lalu ambil `game_results` yang `session_id`-nya ada di daftar itu. Karena policy `game_sessions_select_own`, hanya sesi milikmu yang kembali.
- `getSessionDetail(id)` → sesi, hasil, RPC `get_public_session_answers`, `user_surveys`, dan `user_reflections` untuk satu sesi.

```ts
// src/backend/history.ts
const { data: sessionRows, error: sessionError } = await supabase
  .from('game_sessions')
  .select('*')
  .order('started_at', { ascending: false });
```

**Contoh nyata dari kode.**
Tabel yang dibaca: `game_sessions`, `game_results`, `user_answers`, `user_surveys`, `user_reflections`. UI-nya `HistoryPanel.tsx`.

---

## K. Bagaimana leaderboard bekerja?

**Apa artinya.**
Papan peringkat: siapa skor terbaiknya paling tinggi, untuk periode tertentu.

**Kenapa dipakai.**
Supaya ada motivasi dan perbandingan yang adil, tanpa membocorkan email.

**Bagaimana kita mengimplementasikannya.**
`src/backend/leaderboard.ts` `getLeaderboard(period)` memanggil RPC `get_leaderboard`
dengan `p_period` = `all`, `week`, atau `day`. Selain itu server melempar `invalid_period`.

Di dalam server:
- Hanya sesi dengan `completed_at` tidak null.
- `week` = 7 hari terakhir, `day` = 24 jam terakhir.
- Skor **terbaik** per user (`max(total_score)`), lalu baris terbaiknya dipilih `distinct on (user_id)` urut waktu paling awal.
- Rank pakai `row_number() over (order by best_score desc, achieved_at asc, username asc)`.
- `completed_games` = jumlah sesi `completed` milik user itu.
- Nama diambil dari `profiles`. Email tidak ikut.

**Contoh nyata dari kode.**
Tabel yang dibaca: `game_results`, `game_sessions`, `profiles`. UI-nya `LeaderboardPanel.tsx`.

---

## L. Bagaimana data pemain dilindungi?

**Apa artinya.**
Ada tiga lapis: siapa kamu (autentikasi), apa yang boleh kamu lihat (RLS), dan apa yang boleh kamu ubah (grant kolom).

**Kenapa dipakai.**
Anon key itu publik. Jadi keamanan tidak boleh bergantung pada key yang disembunyikan. Keamanan harus ada di aturan database.

**Bagaimana kita mengimplementasikannya.**

1. **Autentikasi = pemeriksaan KTP.** Kamu login dengan email + password lewat `src/backend/auth.tsx` (`signIn`, `signUp`, `signOut`). Supabase Auth memeriksa dan memberi sesi (JWT). Di SQL, identitasmu tersedia sebagai `auth.uid()`. Tidak ada reset password di aplikasi ini.

2. **RLS (Row Level Security) = satpam yang menyaring per baris.** Setiap baris diperiksa, bukan hanya tabelnya. RLS aktif di 11 tabel. Contoh:
   ```sql
   -- supabase/migrations/20261217090500_rls_and_grants.sql
   create policy game_sessions_select_own
     on public.game_sessions for select
     to authenticated
     using (user_id = auth.uid());
   ```
   Artinya: kamu hanya menerima baris sesi milikmu. Data orang lain tidak "disembunyikan di UI", memang tidak dikirim database.

3. **Hak tulis dibatasi.** `game_sessions`, `user_answers`, dan `game_results` tidak punya policy INSERT/UPDATE/DELETE untuk client. Satu-satunya jalan menulis adalah RPC `SECURITY DEFINER` (`submit_answer`, `complete_game_session`). `SECURITY DEFINER` artinya fungsi berjalan dengan hak pemiliknya, jadi bisa menulis walau client tidak punya izin tulis langsung.

4. **Grant kolom.** Di `profiles`, client hanya boleh update `username`, `display_name`, `avatar_url`, `share_answers`. Kolom `role` tidak bisa diubah sendiri, jadi tidak bisa self-promote admin.

5. **Privasi data pemain.** `share_answers` (default false) harus dinyalakan pemilik agar jawabannya bisa dilihat orang lain. Refleksi hanya tampil publik kalau `is_public = true`. `survey_comparison` di `get_player_stats` hanya diberikan kalau pemanggil adalah pemilik data.

**Contoh nyata dari kode.**
`src/backend/auth.tsx` (`signIn`, `signUp`, `updateProfile`) dan `supabase/migrations/20261217090500_rls_and_grants.sql`.

---

# Alur Lengkap Aplikasi dari Awal sampai Akhir

Empat belas langkah, dari buka aplikasi sampai leaderboard. Tiap langkah: apa yang
terjadi, fungsi/RPC yang jalan, tabel yang berubah.

**1. Buka aplikasi**
- Apa yang terjadi: browser memuat React dari Vite. `src/main.tsx` membungkus `<App/>` dengan `<AuthProvider>`.
- Fungsi: `getSupabase()` di `client.ts`, lalu `supabase.auth.getSession()` di `auth.tsx`. Hasilnya diteruskan ke `bindAuth(user)`.
- Tabel berubah: tidak ada (session dibaca dari penyimpanan browser).

**2. Register atau login**
- Apa yang terjadi: form akun memanggil `signUp` atau `signIn`.
- Fungsi: `supabase.auth.signUp(...)` dengan metadata `username` dan `display_name`, atau `supabase.auth.signInWithPassword(...)`. Saat user baru dibuat, trigger `on_auth_user_created` menjalankan `handle_new_user()` yang membuat baris `profiles`.
- Tabel berubah: `auth.users` (insert), `profiles` (insert lewat trigger).

**3. Mulai game**
- Apa yang terjadi: pemain menekan mulai. `App.tsx` `resetAndStartStory` memanggil `gameSync.onGameStart(preSurvey)` (baris 1043).
- Fungsi: `gameSync.onGameStart` → `startSessionTask` → `startSession`.
- Tabel berubah: belum ada. Kalau belum login, tidak ada sesi sama sekali.

**4. Sesi dibuat**
- Apa yang terjadi: server membuat satu sesi baru dan menutup sesi lama yang masih terbuka.
- Fungsi/RPC: `start_game_session(p_pre_survey)`.
- Tabel berubah: `game_sessions` (sesi lama jadi `abandoned`, insert sesi baru), `user_surveys` (insert fase `pre` kalau ada jawaban survey).

**5. Skenario muncul**
- Apa yang terjadi: cerita 3D dan pilihan dialog tampil. Konten cerita ada di `src/game/storyData.ts`; salinannya di database ada di `chapters`, `questions`, `answer_options`.
- Fungsi: tidak ada RPC khusus. Kalau perlu, tabel konten dibaca langsung (konten publik).
- Tabel berubah: tidak ada (hanya baca).

**6. Pilih jawaban**
- Apa yang terjadi: pemain memilih opsi A/B/C di dialog. `App.tsx` `handleSelectDialogueChoice` memanggil `gameSync.onChoiceSelected(...)` (baris 1117).
- Fungsi: `gameSync.onChoiceSelected` → `submitLive` → `submitChoiceAnswer`.
- Tabel berubah: belum, sampai RPC di langkah 7 selesai.

**7. Jawaban disimpan**
- Apa yang terjadi: server mencatat pilihan beserta nilainya.
- Fungsi/RPC: `submit_answer(p_session_id, p_question_id, p_option_label)`. `score_awarded` diambil dari `answer_options.score_delta`, `answer_order` = nomor berikutnya. Jawaban dobel ditolak dengan `already_answered`.
- Tabel berubah: `user_answers` (insert).

**8. Skor diproses**
- Apa yang terjadi: game masuk fase `ended`. `App.tsx` (baris 988) memanggil `gameSync.onGameFinished(stats)` sekali saja (dijaga `completionSentRef`). `gameSync` mengirim jawaban yang tertunda (`flushAnswers`), lalu `completeSession`.
- Fungsi/RPC: `complete_game_session(sessionId, stats)` → di dalamnya `calculate_final_scores(p_session_id, p_stats)`.
- Tabel berubah: tidak ada (hanya baca `user_answers` + `answer_options` dan validasi `p_stats`).

**9. Selesai 3 bab**
- Apa yang terjadi: tiga keputusan (`q_ch1`, `q_ch2`, `q_ch3`) sudah tercatat, dan enam angka statistik dunia dikirim. Server menolak angka di luar rentang dengan `invalid_stats`.
- Fungsi: sama dengan langkah 8.
- Tabel berubah: tidak ada.

**10. Hasil akhir dihitung dan disimpan**
- Apa yang terjadi: skor resmi dihitung, sesi ditutup, hasil permanen dibuat, pencapaian diberikan.
- Fungsi/RPC: `complete_game_session` → update `game_sessions`, insert `game_results`, `award_achievements`.
- Tabel berubah: `game_sessions` (update status/skor), `game_results` (insert), `user_achievements` (insert).

**11. Lihat hasil**
- Apa yang terjadi: layar akhir menampilkan skor dan grade. Pemain mengisi post-survey dan refleksi.
- Fungsi: `onSurveyChanged('post', answer)` (baris 1420) → `saveSurvey` (upsert `user_surveys`), `onReflectionsChanged(...)` (baris 1424) → `saveReflections` (upsert `user_reflections`).
- Tabel berubah: `user_surveys` (upsert fase `post`), `user_reflections` (upsert).

**12. Riwayat**
- Apa yang terjadi: pemain membuka tab Riwayat. `HistoryPanel` memanggil `listMySessions()`, lalu detail lewat `getSessionDetail(id)`.
- Fungsi: `listMySessions`, `getSessionDetail`, RPC `get_public_session_answers`.
- Tabel dibaca: `game_sessions`, `game_results`, `user_answers`, `user_surveys`, `user_reflections`.

**13. Hasil pemain lain**
- Apa yang terjadi: pemain membuka profil publik orang lain. `PublicProfilePanel` memanggil `getPublicProfile`, `listPublicResults`, `getPublicAnswers`, `getPublicReflections`.
- Fungsi: tabel langsung untuk profil dan hasil, RPC `get_public_session_answers` dan `get_public_reflections`. Jawaban orang lain hanya muncul kalau sesinya `completed` dan pemiliknya menyalakan `share_answers`. Refleksi hanya yang `is_public = true`.
- Tabel dibaca: `profiles`, `game_results`, `user_answers`, `user_reflections`.

**14. Leaderboard**
- Apa yang terjadi: pemain membuka tab Peringkat dan memilih periode.
- Fungsi: `getLeaderboard(period)` → RPC `get_leaderboard(p_period)`.
- Tabel dibaca: `game_results`, `game_sessions`, `profiles`.

**Catatan tamu:** kalau pemain belum login, tidak ada yang ditulis ke database. Hasil disimpan di `localStorage` dengan key `tyb_pending_save_v1` (status `guest`). Setelah login, `flushPendingGuestSave()` mengirim ulang jawaban, menyelesaikan sesi, lalu menghapus simpanan itu.

---

# Diagram Alur

## (a) Frontend → Supabase → Database

```mermaid
flowchart TD
  FE["Frontend React + Vite"] --> SB["Supabase JS client (client.ts)"]
  SB --> AUTH["Supabase Auth (email + password)"]
  SB --> RPC["PostgREST: tabel dan RPC"]
  AUTH --> AU["auth.users"]
  RPC --> PG["Postgres: 11 tabel public + RLS"]
  AU --> PG
  PG --> RPC
  RPC --> SB
  SB --> FE
```

## (b) Alur perhitungan skor dari jawaban sampai grade

```mermaid
flowchart TD
  P1["Pemain memilih opsi A, B, atau C"] --> P2["submit_answer mencatat user_answers.score_awarded dari answer_options.score_delta"]
  P2 --> P3["Game selesai: klien mengirim p_stats berisi 6 angka"]
  P3 --> P4["calculate_final_scores memvalidasi p_stats"]
  P4 -->|tidak valid| P5["raise invalid_stats"]
  P4 -->|valid| P6["delta pilihan = sum user_answers.score_awarded"]
  P4 -->|valid| P7["penalti = sum answer_options.cleanliness_penalty"]
  P6 --> R["responsibility = clamp 30 + min 1 dari action_points dibagi 388 dikali 40 + delta"]
  P7 --> C["cleanliness = clamp 30 + trash 26, wipes 3, tidies 8, returns 4, spots 6, dikurangi penalti"]
  R --> T["total_score = round rata-rata responsibility dan cleanliness"]
  R --> G["final_grade dari responsibility"]
  T --> OUT["complete_game_session menyimpan ke game_results dan menutup sesi"]
  G --> OUT
```

---

# Ringkasan Rumus Skor

Semua dihitung di `calculate_final_scores` (`20261217090300_game_session_rpcs.sql`).
`clamp(0..100, x)` artinya `max(0, min(100, x))`.

```
Konstanta: total_trash = 26, total_wipes = 3, total_tidies = 8,
           total_returns = 4, total_spots = 6, max_action_points = 388

responsibility = clamp(0..100,
  round(30
      + min(1, action_points / 388) * 40
      + sum(score_awarded dari user_answers)))

cleanliness = clamp(0..100,
  round(30
      + trash   / 26 * 32
      + wipes   / 3  * 7
      + tidies  / 8  * 8
      + returns / 4  * 8
      + spots   / 6  * 15
      - sum(cleanliness_penalty dari answer_options)))

total_score = round((responsibility + cleanliness) / 2)

final_grade (dari RESPONSIBILITY, bukan total):
  >= 90 -> S
  >= 80 -> A
  >= 65 -> B
  >= 50 -> C
  <  50 -> D
```

Penting:
- `sum(score_awarded)` dan `sum(cleanliness_penalty)` diambil dari database, bukan dari klien.
- Klien hanya mengirim 6 angka statistik dunia.
- `total_score` itu komposit buatan backend: rata-rata dua skor.

---

# Batasan yang Jujur

Ini penting supaya tidak salah klaim di presentasi.

**Sudah ada dan teruji** (tes di `supabase/tests/`: `live_e2e.ts`, `test_rls.sql`, `test_scoring.sql`, `test_privacy.sql`): daftar, login, logout, profil otomatis, mulai dan selesaikan sesi, simpan jawaban, tolak duplikat, skor dihitung server, complete idempoten, riwayat, privasi opt-in, leaderboard, statistik pemain, pencapaian, admin analytics.

**Sudah ada tapi belum diuji otomatis:** UI profil publik (`PublicProfilePanel`), tab admin di UI, dan `updateProfile` (ubah display name / username / share_answers).

**Sudah ditulis tapi belum dipakai:** `previewScores` di `src/backend/scoring.ts` (pratinjau skor di klien; belum dipanggil komponen mana pun).

**Belum ada (jangan diklaim ada):**
- lupa password / reset password (tidak ada `resetPasswordForEmail` di `auth.tsx`)
- upload avatar (kolom `avatar_url` ada, UI upload tidak ada)
- realtime / websocket
- API server sendiri (Express tidak dipakai, tidak ada REST endpoint buatan sendiri)
- halaman admin untuk mengubah role user (promosi admin dilakukan manual lewat SQL)
- moderasi konten, rate limiting, captcha
- verifikasi email aktif (autoconfirm sedang ON, mode uji)
- tes otomatis untuk komponen React
- penyimpanan permanen untuk game tamu sebelum login (hanya `localStorage` sementara)
- server belum bisa memverifikasi pemain benar-benar menyelesaikan spot atau menghitung action points sendiri

**Keterbatasan skor:** `action_points` dan `completed_spots` masih dikirim klien. Server memvalidasi rentangnya (0..388 dan 0..6), tetapi server tidak bisa memastikan pemain benar-benar melakukan aksi yang menghasilkan angka itu. Delta pilihan dan penalti kebersihan sudah tidak bisa dipalsukan karena diambil dari database.

**Deployment:** domain `jangansampah.web.id` masih menyajikan build lama yang tidak memuat Supabase. Untuk demo backend, jalankan lokal: `bun install` lalu `bun run dev`, buka `http://localhost:3000`, dengan `.env` berisi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`.
