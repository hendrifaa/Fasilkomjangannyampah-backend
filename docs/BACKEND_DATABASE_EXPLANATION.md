# Penjelasan Database "Tinggalkan yang Baik"

Dokumen ini menjelaskan database aplikasi kita untuk pemula: tabel apa saja yang ada,
hubungannya, dan aturan yang menjaganya. Semua nama tabel dan kolom di sini sama persis
dengan kode di `supabase/migrations/`.

Database: Postgres di Supabase (project `gllriyhxgmqshhasnotl`).
Struktur dibuat di `supabase/migrations/20261217090100_initial_schema.sql`.

Cara membayangkannya: database itu **lemari arsip**. Tabel = laci. Baris = satu map.
Kolom = isi seragam tiap map. **Primary key** = NIK (identitas unik satu map).
**Foreign key** = nomor KK yang menunjuk map lain di laci berbeda.

---

## 1. Tiga Kelompok Tabel

Ada 11 tabel, dan lebih mudah dipahami kalau dikelompokkan:

| Kelompok | Tabel | Isinya |
|---|---|---|
| 1. Identitas dan akses | `profiles` | siapa pemainnya, nama tampilan, role |
| 2. Konten statis | `chapters`, `questions`, `answer_options`, `achievements` | isi game yang tidak berubah saat dimainkan |
| 3. Aktivitas pemain | `game_sessions`, `user_answers`, `game_results`, `user_surveys`, `user_reflections`, `user_achievements` | jejak tiap permainan |

Konten statis diisi sekali oleh `20261217090200_seed_game_content.sql`. Aktivitas pemain
bertambah setiap kali ada yang bermain.

---

## 2. Daftar 11 Tabel

### 1) `profiles`

- **Tujuan:** data publik pemain yang ditampilkan di UI (bukan kredensial login).
- **Kolom penting:**
  - `id uuid` (PK, FK ke `auth.users(id)` `on delete cascade`)
  - `username text not null unique` (format `^[a-z0-9_]{3,20}$`)
  - `display_name text not null` (1 sampai 50 karakter)
  - `avatar_url text null`
  - `role text default 'user'` (`user` atau `admin`)
  - `share_answers boolean default false`
  - `created_at`, `updated_at timestamptz`
- **Primary key:** `id`
- **Foreign key:** `id` → `auth.users(id)`

### 2) `game_sessions`

- **Tujuan:** satu baris = satu kali bermain. Menyimpan status dan skor akhir sesi.
- **Kolom penting:** `id uuid` (PK), `user_id uuid not null` (FK), `started_at`, `completed_at`, `status text` (`in_progress`/`completed`/`abandoned`), `total_score int` (0..100), `final_grade text` (S/A/B/C/D), `responsibility_score`, `cleanliness_score`, `completed_spots int` (0..6).
- **Primary key:** `id`
- **Foreign key:** `user_id` → `auth.users(id)`
- **Index:** `(user_id, started_at desc)`, plus partial index untuk `status = 'in_progress'`.

### 3) `chapters`

- **Tujuan:** daftar bab cerita.
- **Kolom penting:** `id text` (PK, mis. `chapter1`), `sort_order int unique`, `title text`, `subtitle text null`.
- **Primary key:** `id`
- **Foreign key:** tidak ada.

### 4) `questions`

- **Tujuan:** pertanyaan keputusan di tiap bab.
- **Kolom penting:** `id text` (PK, mis. `q_ch1`), `chapter_id text` (FK), `prompt text`, `sort_order int unique`.
- **Primary key:** `id`
- **Foreign key:** `chapter_id` → `chapters(id)`

### 5) `answer_options`

- **Tujuan:** opsi jawaban A/B/C untuk tiap pertanyaan, beserta nilainya.
- **Kolom penting:** `id text` (PK, mis. `q_ch1_A`), `question_id text` (FK), `label text` (A/B/C), `text text`, `quality text` (`best`/`middle`/`bad`/`worst`), `score_delta int`, `cleanliness_penalty int default 0` (>= 0), `world_effect text`, `reflection_note text`, `sort_order int`.
- **Primary key:** `id`
- **Foreign key:** `question_id` → `questions(id)` `on delete cascade`
- **Constraint:** `UNIQUE (question_id, label)`

### 6) `user_answers`

- **Tujuan:** catatan tiap jawaban yang dipilih pemain dalam satu sesi.
- **Kolom penting:** `id uuid` (PK), `session_id uuid` (FK), `question_id text` (FK), `selected_option text` (FK ke `answer_options.id`), `score_awarded int not null`, `answer_order int` (>= 1), `answered_at timestamptz`.
- **Primary key:** `id`
- **Foreign key:** `session_id` → `game_sessions(id)` cascade; `question_id` → `questions(id)`; `selected_option` → `answer_options(id)`
- **Constraint:** `UNIQUE (session_id, question_id)`, `UNIQUE (session_id, answer_order)`

### 7) `game_results`

- **Tujuan:** hasil resmi satu sesi yang sudah selesai. Hanya ditulis oleh RPC.
- **Kolom penting:** `id uuid` (PK), `session_id uuid not null unique` (FK), `user_id uuid` (FK), `total_score`, `responsibility_score`, `cleanliness_score` (0..100), `completed_spots int` (0..6), `final_grade text`, `created_at`.
- **Primary key:** `id`
- **Foreign key:** `session_id` → `game_sessions(id)` cascade; `user_id` → `auth.users(id)` cascade
- **Index:** `(user_id, created_at desc)`, `(total_score desc)`

### 8) `user_surveys`

- **Tujuan:** jawaban survey sebelum (`pre`) dan sesudah (`post`) bermain.
- **Kolom penting:** `id uuid` (PK), `user_id uuid` (FK), `session_id uuid` (FK), `phase text` (`pre`/`post`), `answer text` (`ya_selalu`/`kadang`/`belum`), `created_at`.
- **Primary key:** `id`
- **Foreign key:** `user_id` → `auth.users(id)` cascade; `session_id` → `game_sessions(id)` cascade
- **Constraint:** `UNIQUE (session_id, phase)`

### 9) `user_reflections`

- **Tujuan:** jawaban refleksi pemain di akhir permainan.
- **Kolom penting:** `id uuid` (PK), `session_id uuid` (FK), `user_id uuid` (FK), `reflection_question text` (`feelingOthersTrash`/`habitToChange`/`whyUserResponsibility`), `reflection_answer text` (maks 2000 karakter), `is_public boolean default false`, `created_at`.
- **Primary key:** `id`
- **Foreign key:** `session_id` → `game_sessions(id)` cascade; `user_id` → `auth.users(id)` cascade
- **Constraint:** `UNIQUE (session_id, reflection_question)`

### 10) `achievements`

- **Tujuan:** daftar pencapaian yang bisa didapat.
- **Kolom penting:** `id text` (PK, mis. `eco_hero`), `name text`, `description text`, `icon text`.
- **Primary key:** `id`
- **Foreign key:** tidak ada.

### 11) `user_achievements`

- **Tujuan:** pencapaian yang sudah didapat seorang pemain.
- **Kolom penting:** `id uuid` (PK), `user_id uuid` (FK), `achievement_id text` (FK), `session_id uuid null` (FK, `on delete set null`), `earned_at timestamptz`.
- **Primary key:** `id`
- **Foreign key:** `user_id` → `auth.users(id)` cascade; `achievement_id` → `achievements(id)`; `session_id` → `game_sessions(id)` `on delete set null`
- **Constraint:** `UNIQUE (user_id, achievement_id)`

---

## 3. ERD (Entity Relationship Diagram)

```mermaid
erDiagram
    PROFILES {
        uuid id PK
        text username UK
        text display_name
        text avatar_url
        text role
        boolean share_answers
    }
    GAME_SESSIONS {
        uuid id PK
        uuid user_id FK
        timestamptz started_at
        timestamptz completed_at
        text status
        int total_score
        text final_grade
        int responsibility_score
        int cleanliness_score
        int completed_spots
    }
    CHAPTERS {
        text id PK
        int sort_order UK
        text title
        text subtitle
    }
    QUESTIONS {
        text id PK
        text chapter_id FK
        text prompt
        int sort_order UK
    }
    ANSWER_OPTIONS {
        text id PK
        text question_id FK
        text label
        text quality
        int score_delta
        int cleanliness_penalty
    }
    USER_ANSWERS {
        uuid id PK
        uuid session_id FK
        text question_id FK
        text selected_option FK
        int score_awarded
        int answer_order
    }
    GAME_RESULTS {
        uuid id PK
        uuid session_id FK
        uuid user_id FK
        int total_score
        int responsibility_score
        int cleanliness_score
        int completed_spots
        text final_grade
    }
    USER_SURVEYS {
        uuid id PK
        uuid user_id FK
        uuid session_id FK
        text phase
        text answer
    }
    USER_REFLECTIONS {
        uuid id PK
        uuid session_id FK
        uuid user_id FK
        text reflection_question
        text reflection_answer
        boolean is_public
    }
    ACHIEVEMENTS {
        text id PK
        text name
        text description
        text icon
    }
    USER_ACHIEVEMENTS {
        uuid id PK
        uuid user_id FK
        text achievement_id FK
        uuid session_id FK
        timestamptz earned_at
    }

    AUTH_USERS ||--o| PROFILES : "punya satu profil"
    AUTH_USERS ||--o{ GAME_SESSIONS : "memainkan"
    PROFILES ||--o{ GAME_SESSIONS : "user yang sama"
    CHAPTERS ||--o{ QUESTIONS : "berisi"
    QUESTIONS ||--o{ ANSWER_OPTIONS : "punya opsi"
    GAME_SESSIONS ||--o{ USER_ANSWERS : "berisi jawaban"
    QUESTIONS ||--o{ USER_ANSWERS : "dijawab"
    ANSWER_OPTIONS ||--o{ USER_ANSWERS : "dipilih"
    GAME_SESSIONS ||--o| GAME_RESULTS : "menghasilkan satu hasil"
    GAME_SESSIONS ||--o{ USER_SURVEYS : "punya survey"
    GAME_SESSIONS ||--o{ USER_REFLECTIONS : "punya refleksi"
    GAME_SESSIONS ||--o{ USER_ACHIEVEMENTS : "memberi pencapaian"
    ACHIEVEMENTS ||--o{ USER_ACHIEVEMENTS : "diberikan sebagai"
```

Catatan: `AUTH_USERS` sengaja ditampilkan tanpa kolom. Itu tabel bawaan Supabase Auth
(`auth.users`), bukan salah satu dari 11 tabel `public`. Relasinya nyata:
`profiles.id` dan `game_sessions.user_id` sama-sama menunjuk ke sana.

---

## 4. Penjelasan Setiap Relasi

Notasi `||--o{` artinya "satu sisi kiri punya banyak sisi kanan". `||--o|` artinya
"satu ke maksimal satu".

- **`auth.users` ke `profiles` (`||--o|`)**: satu akun login punya tepat satu profil. Contoh: akun `humairohendrifa@gmail.com` punya profil `username = hendrifaa`. Kalau akun dihapus, profil ikut terhapus (`on delete cascade`).

- **`auth.users` ke `game_sessions` (`||--o{`)**: satu pemain bisa main berkali-kali. Contoh: `hendrifaa` punya 12 baris sesi, 10 selesai dan 2 ditinggal.

- **`profiles` ke `game_sessions`**: bukan FK langsung, tapi `game_sessions.user_id` berisi uuid yang sama dengan `profiles.id`, karena keduanya berasal dari akun yang sama. Relasi digambar supaya mudah dibaca.

- **`chapters` ke `questions` (`||--o{`)**: satu bab punya banyak pertanyaan. Di data kita, 5 bab ada, tapi hanya `chapter1`, `chapter2`, `chapter3` yang punya pertanyaan (`q_ch1`, `q_ch2`, `q_ch3`).

- **`questions` ke `answer_options` (`||--o{`)**: satu pertanyaan punya beberapa opsi. Contoh: `q_ch1` punya `q_ch1_A`, `q_ch1_B`, `q_ch1_C`.

- **`game_sessions` ke `user_answers` (`||--o{`)**: satu sesi berisi banyak jawaban. Contoh: sesi `hendrifaa` berisi 3 baris jawaban (`q_ch1`, `q_ch2`, `q_ch3`), satu per pertanyaan.

- **`questions` ke `user_answers` (`||--o{`)**: pertanyaan yang sama bisa dijawab di banyak sesi berbeda, tapi tiap sesi hanya sekali per pertanyaan (dijaga `UNIQUE (session_id, question_id)`).

- **`answer_options` ke `user_answers` (`||--o{`)**: opsi yang dipilih dicatat di `selected_option`, dan nilainya disalin ke `score_awarded`.

- **`game_sessions` ke `game_results` (`||--o|`)**: satu sesi yang selesai menghasilkan tepat satu hasil. Tepat satu karena `session_id` di `game_results` UNIQUE. Sesi yang masih `in_progress` atau `abandoned` belum punya hasil.

- **`game_sessions` ke `user_surveys` (`||--o{`)**: maksimal dua baris per sesi, yaitu fase `pre` dan `post` (`UNIQUE (session_id, phase)`).

- **`game_sessions` ke `user_reflections` (`||--o{`)**: maksimal tiga baris per sesi, satu per pertanyaan refleksi (`UNIQUE (session_id, reflection_question)`).

- **`achievements` ke `user_achievements` (`||--o{`)**: satu pencapaian bisa diberikan ke banyak pemain, tapi tiap pemain hanya sekali (`UNIQUE (user_id, achievement_id)`).

- **`game_sessions` ke `user_achievements` (`||--o{`)**: mencatat pencapaian itu didapat di sesi mana. Kalau sesi dihapus, `session_id` jadi `null`, tapi baris pencapaiannya tetap ada (`on delete set null`).

---

## 5. Constraint Penting

Constraint = aturan yang dipaksakan database. Kalau dilanggar, query gagal.

| Constraint | Tabel | Fungsinya |
|---|---|---|
| `UNIQUE (session_id, question_id)` | `user_answers` | mencegah jawaban dobel untuk pertanyaan yang sama dalam satu sesi |
| `UNIQUE (session_id, answer_order)` | `user_answers` | dua jawaban tidak boleh punya nomor urut yang sama |
| `UNIQUE (session_id, phase)` | `user_surveys` | satu survey `pre` dan satu survey `post` per sesi (dipakai upsert `onConflict`) |
| `UNIQUE (session_id, reflection_question)` | `user_reflections` | satu jawaban per pertanyaan refleksi per sesi |
| `UNIQUE (user_id, achievement_id)` | `user_achievements` | pencapaian yang sama tidak diberikan dua kali ke satu pemain |
| `UNIQUE (question_id, label)` | `answer_options` | tiap pertanyaan punya tepat satu opsi A, satu B, satu C |
| `UNIQUE (session_id)` | `game_results` | satu sesi hanya punya satu hasil resmi |
| `UNIQUE (username)` | `profiles` | username tidak boleh dipakai dua orang |
| `UNIQUE (sort_order)` | `chapters`, `questions` | urutan bab dan pertanyaan tidak dobel |

Contoh nyata: `submit_answer` menangkap pelanggaran `UNIQUE (session_id, question_id)`
lalu melempar error `already_answered`. Frontend memperlakukannya sebagai sukses karena
jawaban pertama sudah tercatat.

---

## 6. Kenapa `profiles.id` Menunjuk ke `auth.users(id)`?

Karena ada dua jenis data yang berbeda:

- **Kredensial** (email, hash password, token sesi) dipegang `auth.users`, dikelola Supabase Auth. Ini seperti **meja KTP**: orang tidak boleh lihat isinya.
- **Data publik** (username, nama tampilan, avatar, role, `share_answers`) dipegang `profiles`. Ini seperti **buku tamu**: boleh dibaca.

Dengan memisahkan keduanya:

1. Data sensitif tidak pernah ikut terkirim saat pemain melihat profil orang lain.
2. `profiles.id` sekaligus menjadi primary key dan foreign key, jadi dijamin satu akun hanya punya satu profil (tidak ada kolom `user_id` terpisah yang bisa dobel).

**`on delete cascade`.** Artinya kalau baris induk dihapus, baris anak ikut dihapus.
Kalau akun login dihapus, profilnya hilang, dan seluruh sesi, jawaban, hasil, survey,
refleksi, serta pencapaian miliknya juga ikut terhapus, karena semua tabel itu punya FK
`user_id` ke `auth.users` dengan cascade. Tidak ada data yatim yang tertinggal.

Pengecualian: `user_achievements.session_id` memakai `on delete set null`, karena
pencapaian tetap layak disimpan walau sesinya dihapus.

---

## 7. Contoh Isi Tabel

> **CONTOH, bukan data asli.** Angka, uuid, dan nama di bawah ini dikarang untuk
> ilustrasi. Skor tetap konsisten secara matematis: `total = round((responsibility + cleanliness) / 2)`
> dan grade A karena `responsibility` 90 (>= 80). ID uuid disingkat.

**profiles**

| id | username | display_name | avatar_url | role | share_answers |
|---|---|---|---|---|---|
| `7c1e...a41` | `hendrifaa` | Hendrifa Humairo | null | admin | true |
| `93bd...2c8` | `raka_putra` | Raka Putra | null | user | false |

**game_sessions**

| id | user_id | status | total_score | final_grade | responsibility_score | cleanliness_score | completed_spots |
|---|---|---|---|---|---|---|---|
| `3f2a...d10` | `7c1e...a41` | completed | 88 | A | 90 | 86 | 5 |
| `8b40...e77` | `93bd...2c8` | in_progress | null | null | null | null | null |

**user_answers**

| session_id | question_id | selected_option | score_awarded | answer_order |
|---|---|---|---|---|
| `3f2a...d10` | `q_ch1` | `q_ch1_A` | 10 | 1 |
| `3f2a...d10` | `q_ch2` | `q_ch2_B` | 3 | 2 |
| `3f2a...d10` | `q_ch3` | `q_ch3_A` | 10 | 3 |

**game_results**

| session_id | user_id | total_score | responsibility_score | cleanliness_score | completed_spots | final_grade |
|---|---|---|---|---|---|---|
| `3f2a...d10` | `7c1e...a41` | 88 | 90 | 86 | 5 | A |

Perhatikan: baris `game_results` hanya ada untuk sesi yang `completed`. Sesi `8b40...e77`
belum punya hasil.

---

## 8. Isi Seed

`20261217090200_seed_game_content.sql` mengisi konten awal:

- **5 chapter:** `prologue` (1), `chapter1` (2), `chapter2` (3), `chapter3` (4), `epilogue` (5). Judulnya persis: "Senin Pagi yang Biasa Saja", "Kantin Ten — Meja Nomor 4", "Pendopo — Sepuluh Menit Lagi", "Ruang Kelas Gedung D — Tidak Ada yang Lihat", "Jalan Pulang Jam Lima Sore".
- **3 pertanyaan:** `q_ch1`, `q_ch2`, `q_ch3` (sort_order 1 sampai 3), masing-masing menempel ke `chapter1`, `chapter2`, `chapter3`.
- **9 opsi jawaban:**

| Pertanyaan | A | B | C |
|---|---|---|---|
| `q_ch1` | best, +10, penalti 0 | middle, +5, penalti 0 | bad, -12, penalti 8 |
| `q_ch2` | best, +10, penalti 0 | middle, +3, penalti 0 | bad, -12, penalti 8 |
| `q_ch3` | best, +10, penalti 0 | bad, -10, penalti 8 | worst, -16, penalti 12 |

- **4 achievement:** `eco_hero` (cleanliness >= 90), `responsible_student` (spots >= 6 dan responsibility >= 65), `perfect_day` (responsibility >= 100 dan cleanliness >= 100), `good_samaritan` (responsibility >= 80).

Isi `score_delta` dan `cleanliness_penalty` inilah yang dipakai server saat menghitung
skor. Itu sebabnya klien tidak perlu (dan tidak boleh) mengirim nilai delta sendiri.
