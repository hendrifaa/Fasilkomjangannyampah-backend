-- 20261217090200_seed_game_content.sql
-- Static game content. Sources of truth:
--   chapters        -> CHAPTER_CARDS          (src/game/storyData.ts)
--   questions       -> chapter decision points (getChapterXIntroLines)
--   answer_options  -> the nine choices, copied verbatim from storyData.ts
--   achievements    -> achievement criteria evaluated by award_achievements()

-- ChapterCardSpec has no subtitle field, so chapters.subtitle stays NULL.
insert into public.chapters (id, sort_order, title, subtitle) values
  ('prologue', 1, 'Senin Pagi yang Biasa Saja', null),
  ('chapter1', 2, 'Kantin Ten — Meja Nomor 4', null),
  ('chapter2', 3, 'Pendopo — Sepuluh Menit Lagi', null),
  ('chapter3', 4, 'Ruang Kelas Gedung D — Tidak Ada yang Lihat', null),
  ('epilogue', 5, 'Jalan Pulang Jam Lima Sore', null);

insert into public.questions (id, chapter_id, prompt, sort_order) values
  ('q_ch1', 'chapter1',
   'Bima buru-buru ke kelas dan meninggalkan gelas es teh serta bungkus makanannya di Meja 4 Kantin Ten. Apa yang Raka lakukan?',
   1),
  ('q_ch2', 'chapter2',
   'Kelas Bu Ratna tinggal sepuluh menit lagi, tetapi bangku taman pendopo masih penuh gelas kopi, bungkus gorengan, masker bekas, dan puntung rokok. Apa yang Raka lakukan?',
   2),
  ('q_ch3', 'chapter3',
   'Ruang kelas Gedung D sudah kosong dan tidak ada yang melihat, tetapi banyak botol minum, tisu, dan bungkus permen tertinggal di meja. Apa yang Raka lakukan?',
   3);

insert into public.answer_options
  (id, question_id, label, text, quality, score_delta, cleanliness_penalty,
   world_effect, reflection_note, sort_order)
values
  ('q_ch1_A', 'q_ch1', 'A',
   '"Bentar, Bim. Buang dulu lah, tongnya cuma tiga langkah doang kok."',
   'best', 10, 0,
   'bima_helps_clean',
   'Di Meja 4 Kantin Ten, kamu ngajak Bima buang gelasnya bareng sebelum buru-buru ke kelas.',
   1),
  ('q_ch1_B', 'q_ch1', 'B',
   '(Biarin Bima lari, nanti gue beresin sekalian punya dia pelan-pelan.)',
   'middle', 5, 0,
   'clean_quietly',
   'Kamu diam-diam membereskan sampah Bima di Meja 4 Kantin Ten tanpa menegurnya.',
   2),
  ('q_ch1_C', 'q_ch1', 'C',
   '"Iya juga sih, nanti kan diberesin petugas."',
   'bad', -12, 8,
   'bima_leaves_dirty',
   'Kamu sempat mengiyakan ajakan Bima untuk meninggalkan sampah di Meja 4 Kantin Ten.',
   3),
  ('q_ch2_A', 'q_ch2', 'A',
   '"Bentar Nad, semenit doang buat beresin taman pendopo ini, habis itu kita lari bareng ke kelas."',
   'best', 10, 0,
   'nadia_waits_happy',
   'Meski kelas Bu Ratna tinggal 10 menit, kamu menyempatkan waktu membereskan bangku taman pendopo bersama Nadia.',
   1),
  ('q_ch2_B', 'q_ch2', 'B',
   '"Gue buang punya kelompok kita aja deh, Nad. Yang di rumput kan bukan punya kita."',
   'middle', 3, 0,
   'only_own_trash',
   'Di pendopo, kamu memilih fokus membereskan sampah kelompokmu sendiri dulu karena terburu-buru.',
   2),
  ('q_ch2_C', 'q_ch2', 'C',
   '"Ya udah langsung cabut aja yuk, bukan sampah kita juga kok."',
   'bad', -12, 8,
   'abandon_taman',
   'Kamu sempat ingin langsung pergi dari pendopo karena takut terlambat ke kelas Bu Ratna.',
   3),
  ('q_ch3_A', 'q_ch3', 'A',
   '(Buang sampah di mejaku — sekalian beresin semua meja di ruang kelas Gedung D sebelum pulang.)',
   'best', 10, 0,
   'throw_last_trash',
   'Saat ruang kelas Gedung D kosong tanpa ada yang melihat, kamu tetap memilih membereskan seluruh ruang kelas Gedung D sampai tuntas.',
   1),
  ('q_ch3_B', 'q_ch3', 'B',
   '(Biarin aja deh, bukan gue yang buang kok. Capek juga.)',
   'bad', -10, 8,
   'leave_last_trash',
   'Saat tidak ada yang melihat di ruang kelas Gedung D, kamu sempat ingin membiarkan sampah orang lain di meja.',
   2),
  ('q_ch3_C', 'q_ch3', 'C',
   '(Geser pelan ke meja sebelah aja biar meja yang gue duduki kelihatan bersih.)',
   'worst', -16, 12,
   'move_trash_other_desk',
   'Kamu sempat memindahkan sampah di mejamu ke meja sebelah, dan Oren menatap datar dari ambang pintu.',
   3);

insert into public.achievements (id, name, description, icon) values
  ('eco_hero', 'Eco Hero',
   'Kebersihan kampus 90 atau lebih dalam satu sesi yang selesai.', '🌿'),
  ('responsible_student', 'Responsible Student',
   'Semua 6 spot beres dan skor tanggung jawab 65 atau lebih.', '✅'),
  ('perfect_day', 'Perfect Day',
   'Skor tanggung jawab dan kebersihan sama-sama 100.', '🏆'),
  ('good_samaritan', 'Good Samaritan',
   'Skor tanggung jawab 80 atau lebih dalam satu sesi yang selesai.', '🤝');
