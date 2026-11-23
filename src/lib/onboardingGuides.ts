import { OnboardingFeatureKey } from '../types';

export interface FeatureOnboardingStep {
  title: string;
  desc: string;
  tip: string;
  spotlightLabel: string;
}

export interface FeatureGuideContent {
  featureTitle: string;
  subtitle: string;
  accent: 'green' | 'pink' | 'blue' | 'yellow';
  steps: FeatureOnboardingStep[];
}

export const FEATURE_ONBOARDING_GUIDES: Record<
  OnboardingFeatureKey,
  { id: FeatureGuideContent; en: FeatureGuideContent }
> = {
  dashboard: {
    id: {
      featureTitle: 'Dashboard & Streak Harian',
      subtitle: 'Pusat progres harian, akses cepat materi, dan target belajarmu.',
      accent: 'green',
      steps: [
        {
          spotlightLabel: 'Target & Streak Harian',
          title: 'Jaga Streak & Target Harian Tetap Hidup',
          desc: 'Cincin progres di bagian atas melacak berapa materi atau sesi fokus yang selesai hari ini. Streak Freeze di Toko otomatis melindungi streak jika kamu berhalangan hadir 1 hari.',
          tip: 'Cukup selesaikan 1 sesi fokus singkat atau baca 1 materi untuk menjaga api streak menyala.',
        },
        {
          spotlightLabel: 'Aksi Cepat & Materi Terakhir',
          title: 'Lanjutkan Belajar dalam 1 Klik',
          desc: 'Gunakan tombol cepat untuk mengunggah PDF/PPTX/DOCX baru, membuka Ruang Fokus, atau langsung latihan kuis & Mode Hunter dari materi terakhir.',
          tip: 'Klik materi mana saja untuk membukanya berdampingan dengan panel catatan & ringkasan AI.',
        },
        {
          spotlightLabel: 'Misi Harian & Hadiah',
          title: 'Kumpulkan XP & Koin Setiap Hari',
          desc: 'Selesaikan Misi Harian untuk menaikkan Level Frogy dan tukarkan koin dengan kostum, aksesoris, dan background baru di Toko Maskot.',
          tip: 'Cek panel Misi Harian secara rutin agar bonus XP harian tidak terlewat.',
        },
      ],
    },
    en: {
      featureTitle: 'Dashboard & Daily Streaks',
      subtitle: 'Your daily command center for study goals, quick actions, and streaks.',
      accent: 'green',
      steps: [
        {
          spotlightLabel: 'Daily Goals & Streaks',
          title: 'Keep Your Daily Streak Alive',
          desc: 'Your top progress ring tracks materials completed and study activity today. A Streak Freeze item automatically protects your streak if you miss a day.',
          tip: 'Complete even one short focus session or reading check-in daily to keep momentum going.',
        },
        {
          spotlightLabel: 'Quick Actions & Recent Files',
          title: 'Jump Straight Back Into Studying',
          desc: 'Use the quick-action cards to upload PDF/PPTX/DOCX slides, start a Focus Town sprint, or launch Quizzes & Hunter Challenges from recent materials.',
          tip: 'Click any recent material card to open the side-by-side Reader and clean notes workspace.',
        },
        {
          spotlightLabel: 'Daily Quests & Coins',
          title: 'Stack XP & Unlock Animal Buddies',
          desc: 'Claim Daily Quests to level up Frogy and spend coins on hats, glasses, backdrops, and Streak Shields in Animal Shop.',
          tip: 'Open Daily Study Quests from the sidebar whenever you finish a reading or focus block.',
        },
      ],
    },
  },
  spectrum: {
    id: {
      featureTitle: 'Integrasi SPeCTRUM LMS & Tugas',
      subtitle: 'Sinkronkan mata kuliah, deadline tugas, materi, dan submit langsung dari web.',
      accent: 'blue',
      steps: [
        {
          spotlightLabel: 'Koneksi Kampus Universal',
          title: 'Hubungkan SPeCTRUM UM / Moodle Kampus',
          desc: 'Pilih kampusmu (seperti SPeCTRUM UM) atau masukkan URL Moodle mana pun. Mendukung login standar maupun Campus SSO dengan token terenkripsi.',
          tip: 'Jika token sesi berakhir, klik Sambungkan Ulang untuk menyegarkan akses tanpa kehilangan data.',
        },
        {
          spotlightLabel: 'Tugas & Submit Langsung',
          title: 'Cek Deadline & Kumpulkan Tugas di Web',
          desc: 'Lihat daftar tugas mendatang beserta status pengumpulan & nilai. Kamu bisa mengetik jawaban online text atau mengunggah file tugas langsung dari tab Tugas.',
          tip: 'Gunakan tombol "Buka di Workspace" untuk menyimpan file PDF/slide kuliah ke Materi Saya.',
        },
        {
          spotlightLabel: 'Pengumuman & Kalender',
          title: 'Pantau Pengumuman Dosen Secara Terpusat',
          desc: 'Semua pengumuman terbaru dan jadwal deadline otomatis muncul di Kalender Tugas agar kamu tidak melewatkan perubahan kelas atau kuis.',
          tip: 'Pindah ke tab Kehadiran kapan saja untuk memantau absensi Kuliah & Tutorial.',
        },
      ],
    },
    en: {
      featureTitle: 'SPeCTRUM LMS Sync & Assignments',
      subtitle: 'Sync courses, upcoming deadlines, lecture files, and submit work in-app.',
      accent: 'blue',
      steps: [
        {
          spotlightLabel: 'Universal Moodle Connection',
          title: 'Connect UM SPeCTRUM or Any Campus LMS',
          desc: 'Select your university preset (including UM SPeCTRUM) or enter a Moodle URL. Supports both Standard credentials and Campus SSO token flows.',
          tip: 'If your Moodle session token expires, reconnect in seconds—your local notes stay intact.',
        },
        {
          spotlightLabel: 'Assignments & Direct Submit',
          title: 'Track Deadlines & Submit Right Here',
          desc: 'Inspect assignment instructions, due dates, grading status, and submit online text or file attachments directly without tab switching.',
          tip: 'Save synced lecture PDFs and slides straight into your Study Files library with one click.',
        },
        {
          spotlightLabel: 'Announcements & Calendar Sync',
          title: 'Stay Ahead of Course Updates',
          desc: 'Lecturer announcements and due dates sync into your Task Calendar so schedule shifts and submission windows are always visible.',
          tip: 'Switch to the Attendance tab anytime to manage Lecture and Tutorial (Occ) attendance.',
        },
      ],
    },
  },
  attendance: {
    id: {
      featureTitle: 'Pelacak Kehadiran (Auto Sync & Manual)',
      subtitle: 'Sinkronisasi langsung SPeCTRUM plus pelacak aturan 80% UM secara manual.',
      accent: 'green',
      steps: [
        {
          spotlightLabel: 'Sinkronisasi SPeCTRUM',
          title: 'Klik "Sync Now" untuk Tarik Data SPeCTRUM',
          desc: 'Aplikasi mengambil mata kuliah terdaftar dan sesi mod_attendance dari SPeCTRUM. Jika kampus membatasi API pada suatu matkul, lencana otomatis beralih ke "Manual Mode" tanpa error.',
          tip: 'Perhatikan lencana "Synced via SPeCTRUM" vs "Manual Mode" di setiap kartu mata kuliah.',
        },
        {
          spotlightLabel: 'Aturan Minimum 80% UM',
          title: 'Pantau Batas Aman Tidak Hadir (80%)',
          desc: 'Tambahkan atau edit mata kuliah, atur total pertemuan (default 14) dan target minimum (default 80%). Sistem menghitung persentase real-time dan memberi peringatan sisa jatah izin/absen.',
          tip: 'Late (Terlambat) & MC/Excused dihitung hadir sesuai aturan standar agar statusmu tetap akurat.',
        },
        {
          spotlightLabel: 'Kuliah, Tutorial (Occ) & Isi Web',
          title: 'Pisahkan Kuliah & Tutorial, Catat 1-Klik',
          desc: 'Gunakan tab Kuliah (Lecture) dan Tutorial (Occ) untuk mengisi absen SPeCTRUM terbuka atau catat manual 1-klik (Hadir, Terlambat, MC/Izin, Tidak Hadir) lengkap dengan riwayat yang bisa diedit.',
          tip: 'Setiap isian di web memberi peringatan jika sesi sudah terisi agar tidak dobel.',
        },
      ],
    },
    en: {
      featureTitle: 'Attendance Tracker (Auto Sync & Manual)',
      subtitle: 'Direct SPeCTRUM Moodle sync paired with a full UM 80% manual tracker.',
      accent: 'green',
      steps: [
        {
          spotlightLabel: 'Direct SPeCTRUM Sync',
          title: 'Use "Sync Now" for Live Moodle Attendance',
          desc: 'Fetches enrolled courses and mod_attendance sessions directly from SPeCTRUM. If a specific course restricts API access, it cleanly falls back with a "Manual Mode" badge instead of crashing.',
          tip: 'Look for "Synced via SPeCTRUM" vs "Manual Mode" badges on each course card.',
        },
        {
          spotlightLabel: 'UM 80% Threshold Calculator',
          title: 'Watch Your Safe-Miss Allowance in Real Time',
          desc: 'Add or edit any course, configure total required classes (default 14) and minimum threshold (default 80%), and see warnings like "You can miss X more classes before falling below 80%".',
          tip: 'You can track courses manually even before connecting SPeCTRUM.',
        },
        {
          spotlightLabel: 'Lecture, Tutorial (Occ) & 1-Click Log',
          title: 'Separate Lecture & Tutorial Spaces + Quick Log',
          desc: 'Filter sessions by Lecture or Tutorial Occ, check in directly on open SPeCTRUM sessions, or log Present, Late, MC/Excused, and Absent with 1 click and editable history.',
          tip: 'Duplicate check-in warnings alert you whenever a session is already recorded.',
        },
      ],
    },
  },
  hunter: {
    id: {
      featureTitle: 'Mode Hunter (Kuis, Flashcard & Bounty)',
      subtitle: 'Asah ingatan aktif dengan Flashcard, Kuis Acak, dan tantangan Mode Hunter.',
      accent: 'pink',
      steps: [
        {
          spotlightLabel: '3 Mode Latihan',
          title: 'Pilih Kartu Hafalan, Kuis, atau Mode Hunter',
          desc: 'Mulai dengan Kartu Hafalan (Flashcard), uji kecepatan di Kuis Interaktif 5–20 soal, atau masuki Mode Hunter untuk memburu target pengetahuan berbasis MCQ.',
          tip: 'Semua mode mendukung bahasa otomatis sesuai isi materi kuliah yang kamu pilih.',
        },
        {
          spotlightLabel: 'Sumber Materi Fleksibel',
          title: 'Main dari Paket Siap, File Sendiri, atau Topik Bebas',
          desc: 'Pilih Paket Siap untuk langsung bermain, ambil file PDF/PPTX dari Materi Saya, atau ketik topik apa saja agar AI menyusun soal acak baru.',
          tip: 'Buka file sebentar di Materi Saya jika teks PDF perlu dipindai lebih dulu.',
        },
        {
          spotlightLabel: 'Combo Kritikal & Rank Hunter',
          title: 'Bangun Combo Hunter & Naikkan Rank Tier',
          desc: 'Jawaban benar berturut-turut memicu Serangan Kritikal Hunter! Kalahkan Target Perburuan untuk mengklaim Bounty XP & Koin serta menaikkan Rank menuju Apex Hunter.',
          tip: 'Soal yang sempat meleset otomatis dikumpulkan di layar hasil agar mudah diulas.',
        },
      ],
    },
    en: {
      featureTitle: 'Hunter Mode (Practice & Challenges)',
      subtitle: 'Master active recall with Flashcards, Randomized Quizzes, and Hunter bounties.',
      accent: 'pink',
      steps: [
        {
          spotlightLabel: 'Three Practice Modes',
          title: 'Switch Between Flashcards, Quizzes & Hunter',
          desc: 'Memorize definitions with Flashcards, test comprehension on 5–20 randomized questions, or enter Hunter Mode to track down MCQ study bounties.',
          tip: 'Keyboard shortcuts (Space to flip, Left/Right arrows) work inside Flashcards.',
        },
        {
          spotlightLabel: 'Flexible Material Sources',
          title: 'Generate Questions From Files or Any Topic',
          desc: 'Play immediately with built-in Starter Packs, pick an uploaded PDF/PPTX from Study Files, or type any lecture topic to generate a fresh Hunter deck.',
          tip: 'Each AI generation varies questions so repeat runs stay challenging.',
        },
        {
          spotlightLabel: 'Critical Combos & Hunter Rank',
          title: 'Chain Streaks for Hunter Criticals & Bounties',
          desc: 'Answer consecutive MCQs accurately to trigger Hunter Critical hits, fill your Rank progress bar toward Apex Hunter, and earn bonus XP and Coins.',
          tip: 'Any missed question is saved in your Hunt Result summary for quick review.',
        },
      ],
    },
  },
  focus: {
    id: {
      featureTitle: 'Focus Town, Timer & Ruang Belajar',
      subtitle: 'Belajar tenang dengan suasana interaktif, musik Lofi, dan ruang kolaborasi.',
      accent: 'green',
      steps: [
        {
          spotlightLabel: 'Peta Focus Town & Suasana',
          title: 'Pilih Meja, Cuaca & Audio Ambien',
          desc: 'Duduk di Perpustakaan, Kafe, atau Taman dengan cuaca Pagi, Senja, Malam, atau Hujan. Padukan musik Lofi dengan suara hujan, kafe, atau mode hening.',
          tip: 'Tautkan "Materi aktif" di atas peta agar menit belajarmu tercatat per mata kuliah.',
        },
        {
          spotlightLabel: 'Timer Fokus & Hadiah',
          title: 'Jalankan Timer Pomodoro & Klaim XP',
          desc: 'Atur durasi 15–50 menit dan tekan Mulai. Menyelesaikan sesi fokus otomatis menambah jam belajar, menjaga streak harian, serta memberi XP dan koin.',
          tip: 'Kamu juga bisa menyemangati teman satu kota di peta Focus Town.',
        },
        {
          spotlightLabel: 'Ruang Belajar Bersama (/rooms)',
          title: 'Belajar Bareng Teman dengan Timer Sinkron',
          desc: 'Buka Ruang Belajar untuk membuat ruang privat/publik lengkap dengan kode undangan, timer bersama yang sinkron real-time, dan obrolan penyemangat.',
          tip: 'Salin tautan kode ruang agar teman sekelasmu bisa langsung bergabung.',
        },
      ],
    },
    en: {
      featureTitle: 'Focus Town, Timer & Study Rooms',
      subtitle: 'Calm Pomodoro focus environments with Lofi audio and live shared study rooms.',
      accent: 'green',
      steps: [
        {
          spotlightLabel: 'Interactive Town & Audio',
          title: 'Pick Your Seat, Weather & Soundscape',
          desc: 'Take a seat in the Library, Café, or Garden across Morning, Sunset, Night, or Rain skies, paired with Lofi beats and customizable ambient sounds.',
          tip: 'Select your active study material above the town map so focus minutes log to that subject.',
        },
        {
          spotlightLabel: 'Focus Timer & Rewards',
          title: 'Complete Focus Sprints to Earn XP & Coins',
          desc: 'Set a 15–50 minute session and hit Start. Completed focus sessions log study hours, protect your daily streak, and award XP and Coins.',
          tip: 'Tap classmates around Focus Town to send a friendly study cheer.',
        },
        {
          spotlightLabel: 'Collaborative Study Rooms',
          title: 'Share Synced Timers in Live Study Rooms',
          desc: 'Switch to Study Rooms to host or join a room with an invite code—complete with a shared countdown clock and distraction-free encouragement chat.',
          tip: 'Anyone in the room can stay synced even across different timezones.',
        },
      ],
    },
  },
  wrapped: {
    id: {
      featureTitle: 'Weekly Wrapped & Analitik Belajar',
      subtitle: 'Visualisasikan pola belajarmu, ringkasan mingguan, dan raih bonus undang teman.',
      accent: 'yellow',
      steps: [
        {
          spotlightLabel: 'Heatmap & Grafik Mata Kuliah',
          title: 'Pantau Konsistensi 16 Minggu & Distribusi Matkul',
          desc: 'Lihat kalender aktivitas harian untuk mendeteksi hari paling produktif, serta grafik donat pembagian jam belajar di tiap mata kuliah.',
          tip: 'Klik sel mana saja di heatmap untuk melihat total menit dan sesi pada tanggal tersebut.',
        },
        {
          spotlightLabel: 'Weekly Wrapped Story',
          title: 'Buka Kartu Cerita Weekly Wrapped',
          desc: 'Tekan tombol "Buka Weekly Wrapped" di kanan atas untuk melihat rangkuman mingguan bergaya cerita berisi total jam, streak terbaik, dan matkul terfavoritmu.',
          tip: 'Bagikan atau simpan kartu Wrapped sebagai pengingat pencapaian mingguanmu.',
        },
        {
          spotlightLabel: 'Referral Teman Kampus',
          title: 'Undang Teman & Tukar Kode Referral',
          desc: 'Salin tautan referral unikmu di bagian bawah halaman atau masukkan kode teman untuk sama-sama mendapatkan bonus koin instan.',
          tip: 'Catat sesi fokus cepat langsung dari header halaman jika kamu baru selesai belajar offline.',
        },
      ],
    },
    en: {
      featureTitle: 'Weekly Wrapped & Analytics',
      subtitle: 'Inspect focus heatmaps, subject breakdowns, and shareable weekly summaries.',
      accent: 'yellow',
      steps: [
        {
          spotlightLabel: 'Heatmap & Subject Donut',
          title: 'Spot Study Patterns Across 16 Weeks',
          desc: 'Review your daily activity heatmap alongside total focus hours, weekly hours, best streak, and time invested per subject.',
          tip: 'Hover or tap any heatmap square to inspect the exact minutes logged on that day.',
        },
        {
          spotlightLabel: 'Weekly Wrapped Modal',
          title: 'Generate Your Weekly Wrapped Highlights',
          desc: 'Click "Open Weekly Wrapped" in the header to launch an interactive multi-card recap highlighting your top subject, hours, and streak.',
          tip: 'Replay your Wrapped anytime to reflect on progress before exams.',
        },
        {
          spotlightLabel: 'Campus Referral Bonus',
          title: 'Invite Classmates & Redeem Bonus Coins',
          desc: 'Copy your personal invite link or redeem a classmate’s referral code below to unlock extra coins for both accounts.',
          tip: 'Forgot to run the timer during library reading? Use "+25m Quick Log" in the header.',
        },
      ],
    },
  },
};
