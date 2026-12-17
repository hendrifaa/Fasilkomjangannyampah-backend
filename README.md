# Fasilkomjangannyampah-backend

Implementasi backend untuk **"Tinggalkan yang Baik"**, game 3D edukasi tentang etika dan
tanggung jawab menjaga kebersihan kampus. Repo ini berisi seluruh lapisan backend:
skema database Supabase, kebijakan RLS, RPC `SECURITY DEFINER`, modul klien TypeScript,
panel UI akun, harness pengujian, dan dokumentasi.

Frontend, engine 3D, aset, dan gameplay **tidak** ada di sini — itu tetap berada di repo
grup: <https://github.com/251401004MuhammadFadhlanSiregar/Fasilkomjangannyampah>.

## Asal kode

Backend ini dipindahkan dari repo grup dengan riwayat commit berikut:

| Commit    | Isi                                                                 |
| --------- | ------------------------------------------------------------------- |
| `846b9b0` | `feat(backend)`: integrasi Supabase (skema, RLS, RPC, modul klien)   |
| `15970b5` | `chore(supabase)`: konfigurasi CLI proyek dan harness uji live e2e   |
| `c0436c8` | `docs(backend)`: paket dokumentasi backend                           |

Commit asli tetap ada di repo grup; repo ini adalah salinan kerja backend-nya.

## Struktur

```
src/
  backend/                 15 modul klien backend
    client.ts              inisialisasi Supabase + deteksi backend aktif
    auth.tsx               AuthProvider, signup/login/logout, profil
    sessions.ts            mulai/simpan/tinggalkan sesi game
    answers.ts             kirim jawaban pilihan
    scoring.ts             pratinjau skor di klien (cermin rumus server)
    results.ts             selesaikan sesi, ambil hasil
    history.ts             daftar & detail riwayat sesi
    stats.ts               statistik pemain
    leaderboard.ts         peringkat (all / week)
    achievements.ts        daftar achievement & achievement pemain
    analytics.ts           analitik admin
    surveys.ts             analitik survei + refleksi (khusus admin)
    gameSync.ts            jembatan engine game <-> backend (store eksternal)
    index.ts               barrel export
    types.ts               tipe data backend
  components/account/      11 komponen UI akun (login, profil, riwayat,
                           leaderboard, achievement, profil publik, admin,
                           dashboard hasil survei)
  game/types.ts            tipe bersama yang dibutuhkan modul backend
  vite-env.d.ts            deklarasi import.meta.env
supabase/
  migrations/              7 migrasi SQL
  tests/                   harness PostgreSQL lokal + uji live e2e
  config.jsonc             konfigurasi Supabase CLI
docs/                      7 dokumen penjelasan, demo, dan bahan presentasi
.env.example               template variabel lingkungan (aman di-commit)
```

## Skema database

11 tabel: `profiles`, `game_sessions`, `chapters`, `questions`, `answer_options`,
`user_answers`, `game_results`, `user_surveys`, `user_reflections`, `achievements`,
`user_achievements`. Semuanya memakai PK, FK, constraint unik/check, index, dan timestamp.

16 fungsi Postgres:

- RPC fitur (11): `start_game_session`, `submit_answer`, `abandon_game_session`,
  `complete_game_session`, `get_leaderboard`, `get_player_stats`,
  `get_public_session_answers`, `get_public_reflections`, `get_admin_analytics`,
  `get_admin_survey_analytics`, `get_admin_reflection_entries`
- Pembantu otorisasi (1): `is_admin`
- Internal (2): `calculate_final_scores`, `award_achievements`
- Trigger (2): `set_updated_at`, `handle_new_user`

RLS aktif di seluruh 11 tabel, dengan grant terpisah untuk role `anon` dan `authenticated`.

## Dashboard hasil survei (khusus admin)

`supabase/migrations/20261218090000_admin_survey_analytics.sql` menambah dua RPC baca-saja
yang masing-masing memeriksa `public.is_admin()` lebih dulu dan melempar `not_admin` bila
gagal:

| Fungsi | Hasil |
| --- | --- |
| `get_admin_survey_analytics(p_from, p_to)` | ringkasan responden, distribusi jawaban sebelum/sesudah, perubahan kesadaran, matriks perpindahan jawaban, perbandingan dengan `game_results`, tren harian |
| `get_admin_reflection_entries(p_from, p_to, p_question, p_public_only, p_limit, p_offset)` | refleksi teks bebas, berhalaman, bisa disaring per pertanyaan dan status publik |

Alasannya memakai fungsi baru: `user_surveys` dan `user_reflections` hanya punya policy
RLS pemilik (`user_id = auth.uid()`), jadi admin yang login normal **tidak** bisa membaca
baris pemain lain. Tidak ada policy baru yang ditambahkan dan tidak ada tabel yang diubah.

Grant eksekusi dicabut dari `anon` secara eksplisit, karena Supabase memberi grant default
`EXECUTE` ke `anon` untuk setiap fungsi baru di schema `public`.

Sisi klien: `src/backend/surveys.ts` dan `src/components/account/SurveyResultsPanel.tsx`,
muncul sebagai tab **Hasil Survei** di overlay akun hanya ketika `profile.role === 'admin'`.

Konten survei tidak disimpan di tabel — pertanyaan dan pilihan jawaban ada di
`src/components/StartScreen.tsx` dan `EndScreen.tsx`, dan dashboard memakai label yang sama
persis.

## Rumus skor (sumber kebenaran: database)

```
responsibility = clamp(30 + min(1, action_points/388)*40 + Σ score_awarded, 0, 100)
cleanliness    = clamp(30 + trash/26*32 + wipes/3*7 + tidies/8*8
                          + returns/4*8 + spots/6*15 − Σ cleanliness_penalty, 0, 100)
total          = round((responsibility + cleanliness) / 2)
grade          = dari responsibility: S (≥90) · A (≥80) · B (≥65) · C (≥50) · D (<50)
```

Rumus yang sama dicerminkan di `src/backend/scoring.ts` hanya untuk pratinjau di klien;
nilai resmi selalu dihitung ulang di server saat `complete_game_session`.

**Catatan keterbatasan:** `action_points` dan `completed_spots` masih dikirim klien dan
divalidasi rentangnya di server, bukan dihitung ulang dari log aksi. Ini didokumentasikan
sebagai keterbatasan pada `docs/`.

## Cara memakai repo ini

Backend ini adalah pustaka + migrasi, bukan aplikasi yang berdiri sendiri. Untuk
menjalankan game lengkap:

1. Clone repo grup (frontend + engine 3D).
2. Salin dari repo ini ke root proyek frontend:
   - `src/backend/`
   - `src/components/account/`
   - `supabase/`
3. Buat `.env` dari `.env.example`, isi `VITE_SUPABASE_URL` dan
   `VITE_SUPABASE_ANON_KEY` (nilai publik dari Supabase Dashboard -> Project Settings -> API).
4. Terapkan migrasi ke project Supabase (`supabase db push`, atau jalankan file di
   `supabase/migrations/` berurutan).
5. `bun install` lalu `bun run dev`.

## Verifikasi

```powershell
bun install
bun run typecheck        # tsc --noEmit
```

Harness database lokal (butuh PostgreSQL 18 di 127.0.0.1:5433):

```powershell
powershell -ExecutionPolicy Bypass -File ".\supabase\tests\run_tests.ps1"
```

Uji live end-to-end terhadap project Supabase nyata (butuh `.env`):

```powershell
bun supabase/tests/live_e2e.ts phase1
bun supabase/tests/live_e2e.ts phase2
```

Saat implementasi, rangkaian uji live mencatat **63/63 pemeriksaan lulus**.

## Keamanan

- `.env` tidak pernah di-commit. Hanya `.env.example` yang dilacak.
- Nilai `VITE_SUPABASE_ANON_KEY` adalah kunci publik dan aman ada di bundle browser;
  keamanan data bergantung pada RLS, bukan pada kerahasiaan kunci itu.
- **Jangan pernah** menaruh `service_role` key, password database, atau access token di
  variabel `VITE_*` atau file apa pun yang di-commit.