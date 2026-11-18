import { ShopCategory } from '../types';

export interface ShopCatalogItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: ShopCategory;
  price: number;
  imageUrl: string;
}

export const SHOP_CATALOG: ShopCatalogItem[] = [
  {
    id: 'shop_pita_pink',
    slug: 'pita-pink',
    name: 'Pita Pink Klasik',
    description: 'Pita satin pink khas Frogy agar semangat belajar selalu ceria.',
    category: 'Hat',
    price: 40,
    imageUrl: 'svg:pita-pink',
  },
  {
    id: 'shop_topi_wisuda',
    slug: 'topi-wisuda',
    name: 'Topi Wisuda Sarjana',
    description: 'Simbol tekad lulus tepat waktu dengan IPK gemilang.',
    category: 'Hat',
    price: 120,
    imageUrl: 'svg:topi-wisuda',
  },
  {
    id: 'shop_mahkota_pink',
    slug: 'mahkota-pink',
    name: 'Mahkota Raja Belajar',
    description: 'Mahkota emas bertahtakan permata pink untuk juara leaderboard.',
    category: 'Hat',
    price: 220,
    imageUrl: 'svg:mahkota-pink',
  },
  {
    id: 'shop_headphone_lofi',
    slug: 'headphone-lofi',
    name: 'Headphone Lo-Fi Beats',
    description: 'Teman setia sesi belajar malam dengan irama lo-fi menenangkan.',
    category: 'Hat',
    price: 150,
    imageUrl: 'svg:headphone-lofi',
  },
  {
    id: 'shop_baret_seni',
    slug: 'baret-seni',
    name: 'Baret Seniman',
    description: 'Gaya klasik untuk mahasiswa desain, arsitektur, dan sastra.',
    category: 'Hat',
    price: 90,
    imageUrl: 'svg:baret-seni',
  },
  {
    id: 'shop_kacamata_bulat',
    slug: 'kacamata-bulat',
    name: 'Kacamata Bulat Akademis',
    description: 'Bingkai tipis elegan untuk tampilan kutu buku yang fokus.',
    category: 'Glasses',
    price: 75,
    imageUrl: 'svg:kacamata-bulat',
  },
  {
    id: 'shop_kacamata_bintang',
    slug: 'kacamata-bintang',
    name: 'Kacamata Bintang Pink',
    description: 'Percaya diri penuh saat presentasi tugas besar di kelas.',
    category: 'Glasses',
    price: 130,
    imageUrl: 'svg:kacamata-bintang',
  },
  {
    id: 'shop_kacamata_pixel',
    slug: 'kacamata-pixel',
    name: 'Kacamata Pixel Fokus',
    description: 'Mode fokus anti-distraksi ala developer dan gamer produktif.',
    category: 'Glasses',
    price: 160,
    imageUrl: 'svg:kacamata-pixel',
  },
  {
    id: 'shop_bg_teratai',
    slug: 'bg-teratai',
    name: 'Kolam Teratai Tenang',
    description: 'Suasana pagi sejuk dengan daun teratai dan riak air tenang.',
    category: 'Background',
    price: 80,
    imageUrl: 'svg:bg-teratai',
  },
  {
    id: 'shop_bg_sakura',
    slug: 'bg-sakura',
    name: 'Taman Sakura Pink',
    description: 'Kelopak bunga sakura bermekaran menemani catatan harianmu.',
    category: 'Background',
    price: 140,
    imageUrl: 'svg:bg-sakura',
  },
  {
    id: 'shop_bg_perpustakaan',
    slug: 'bg-perpustakaan',
    name: 'Perpustakaan Senja',
    description: 'Lampu meja hangat di sudut perpustakaan favorit kampus.',
    category: 'Background',
    price: 170,
    imageUrl: 'svg:bg-perpustakaan',
  },
];
