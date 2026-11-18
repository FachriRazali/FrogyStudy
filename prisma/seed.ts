/**
 * Prisma Seed Script for FrogyStudy
 * Usage (with PostgreSQL & Prisma Client generated):
 *   npx tsx prisma/seed.ts
 */

export const INITIAL_SHOP_ITEMS = [
  {
    id: 'shop_pita_pink',
    slug: 'pita-pink',
    name: 'Pita Pink Klasik',
    description: 'Pita satin pink khas Frogy agar semangat belajar selalu ceria.',
    category: 'Hat' as const,
    price: 40,
    imageUrl: 'svg:pita-pink',
  },
  {
    id: 'shop_topi_wisuda',
    slug: 'topi-wisuda',
    name: 'Topi Wisuda Sarjana',
    description: 'Simbol tekad lulus tepat waktu dengan IPK gemilang.',
    category: 'Hat' as const,
    price: 120,
    imageUrl: 'svg:topi-wisuda',
  },
  {
    id: 'shop_mahkota_pink',
    slug: 'mahkota-pink',
    name: 'Mahkota Raja Belajar',
    description: 'Mahkota emas bertahtakan permata pink untuk juara leaderboard.',
    category: 'Hat' as const,
    price: 220,
    imageUrl: 'svg:mahkota-pink',
  },
  {
    id: 'shop_headphone_lofi',
    slug: 'headphone-lofi',
    name: 'Headphone Lo-Fi Beats',
    description: 'Teman setia sesi belajar malam dengan irama lo-fi menenangkan.',
    category: 'Hat' as const,
    price: 150,
    imageUrl: 'svg:headphone-lofi',
  },
  {
    id: 'shop_baret_seni',
    slug: 'baret-seni',
    name: 'Baret Seniman',
    description: 'Gaya klasik untuk mahasiswa desain, arsitektur, dan sastra.',
    category: 'Hat' as const,
    price: 90,
    imageUrl: 'svg:baret-seni',
  },
  {
    id: 'shop_kacamata_bulat',
    slug: 'kacamata-bulat',
    name: 'Kacamata Bulat Akademis',
    description: 'Bingkai tipis elegan untuk tampilan kutu buku yang fokus.',
    category: 'Glasses' as const,
    price: 75,
    imageUrl: 'svg:kacamata-bulat',
  },
  {
    id: 'shop_kacamata_bintang',
    slug: 'kacamata-bintang',
    name: 'Kacamata Bintang Pink',
    description: 'Percaya diri penuh saat presentasi tugas besar di kelas.',
    category: 'Glasses' as const,
    price: 130,
    imageUrl: 'svg:kacamata-bintang',
  },
  {
    id: 'shop_kacamata_pixel',
    slug: 'kacamata-pixel',
    name: 'Kacamata Pixel Fokus',
    description: 'Mode fokus anti-distraksi ala developer dan gamer produktif.',
    category: 'Glasses' as const,
    price: 160,
    imageUrl: 'svg:kacamata-pixel',
  },
  {
    id: 'shop_bg_teratai',
    slug: 'bg-teratai',
    name: 'Kolam Teratai Tenang',
    description: 'Suasana pagi sejuk dengan daun teratai dan riak air tenang.',
    category: 'Background' as const,
    price: 80,
    imageUrl: 'svg:bg-teratai',
  },
  {
    id: 'shop_bg_sakura',
    slug: 'bg-sakura',
    name: 'Taman Sakura Pink',
    description: 'Kelopak bunga sakura bermekaran menemani catatan harianmu.',
    category: 'Background' as const,
    price: 140,
    imageUrl: 'svg:bg-sakura',
  },
  {
    id: 'shop_bg_perpustakaan',
    slug: 'bg-perpustakaan',
    name: 'Perpustakaan Senja',
    description: 'Lampu meja hangat di sudut perpustakaan favorit kampus.',
    category: 'Background' as const,
    price: 170,
    imageUrl: 'svg:bg-perpustakaan',
  },
];

export const INITIAL_FOLDERS = [
  { name: 'Algoritma & Struktur Data', color: '#839174' },
  { name: 'Kalkulus Lanjut', color: '#6E8268' },
  { name: 'Desain UI/UX', color: '#FF4081' },
  { name: 'Bahasa Inggris Akademik', color: '#9CA88D' },
];

export const INITIAL_DAILY_QUESTS = [
  {
    title: 'Selesaikan 2 materi atau tugas hari ini',
    targetCount: 2,
    xpReward: 60,
    coinReward: 30,
  },
  {
    title: 'Unggah 1 file materi atau catatan baru',
    targetCount: 1,
    xpReward: 40,
    coinReward: 20,
  },
  {
    title: 'Simpan catatan belajar di Mode Viewer',
    targetCount: 1,
    xpReward: 35,
    coinReward: 15,
  },
];
