export interface ArenaFlashcard {
  id: string;
  front: string;
  back: string;
  hint: string;
}

export interface ArenaQuizQuestion {
  id: string;
  type: 'mcq' | 'true_false';
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty: 'easy' | 'medium' | 'hard';
}

export type BossId = 'slime' | 'golem' | 'dragon';

export interface ArenaBossProfile {
  id: BossId;
  name: string;
  subtitle: string;
  difficultyLabel: string;
  maxHp: number;
  bossAttackDamage: number;
  basePlayerDamage: number;
  rewardXp: number;
  rewardCoins: number;
  accentColor: string;
  taunt: string;
}

export interface ArenaStarterPack {
  id: string;
  title: string;
  subject: string;
  flashcards: ArenaFlashcard[];
  mcqQuestions: ArenaQuizQuestion[];
  tfQuestions: ArenaQuizQuestion[];
  bossQuestions: ArenaQuizQuestion[];
}

export const ARENA_BOSSES: ArenaBossProfile[] = [
  {
    id: 'slime',
    name: 'Slime Prokrastinasi',
    subtitle: 'Monster santai penjaga fokus awal',
    difficultyLabel: 'Mudah',
    maxHp: 100,
    bossAttackDamage: 20,
    basePlayerDamage: 25,
    rewardXp: 45,
    rewardCoins: 25,
    accentColor: '#64ffda',
    taunt: 'Scroll medsos 5 menit lagi yuk... eh tahu-tahu sejam!',
  },
  {
    id: 'golem',
    name: 'Golem Ujian Tengah',
    subtitle: 'Pelindung batu konsep & rumus kuliah',
    difficultyLabel: 'Sedang',
    maxHp: 140,
    bossAttackDamage: 25,
    basePlayerDamage: 25,
    rewardXp: 70,
    rewardCoins: 40,
    accentColor: '#38bdf8',
    taunt: 'Apakah hafalanmu cukup kuat menahan soal jebakan?',
  },
  {
    id: 'dragon',
    name: 'Naga Deadline Final',
    subtitle: 'Penguasa malam sebelum pengumpulan tugas',
    difficultyLabel: 'Sulit',
    maxHp: 180,
    bossAttackDamage: 30,
    basePlayerDamage: 25,
    rewardXp: 110,
    rewardCoins: 65,
    accentColor: '#FF4081',
    taunt: 'Hanya pelajar dengan combo beruntun yang bisa menaklukkanku!',
  },
];

export const ARENA_STARTER_PACKS: ArenaStarterPack[] = [
  {
    id: 'pack_dijkstra',
    title: 'Graf & Algoritma Dijkstra',
    subject: 'Algoritma & Struktur Data',
    flashcards: [
      {
        id: 'fc_dij_1',
        front: 'Syarat wajib bobot sisi (edge weight) agar Algoritma Dijkstra bekerja benar?',
        back: 'Semua bobot sisi harus bernilai non-negatif (w(u, v) >= 0). Jika ada bobot negatif, gunakan Bellman-Ford.',
        hint: 'Perhatikan tanda plus/minus pada bobot jalur.',
      },
      {
        id: 'fc_dij_2',
        front: 'Struktur data paling efisien untuk memilih simpul jarak minimum di Dijkstra?',
        back: 'Min-Priority Queue (Binary Heap), menghasilkan kompleksitas waktu O((V + E) log V).',
        hint: 'Selalu mengeluarkan elemen terkecil paling cepat.',
      },
      {
        id: 'fc_dij_3',
        front: 'Apa nilai awal dist[v] saat inisialisasi Algoritma Dijkstra?',
        back: 'dist[source] = 0 dan semua simpul lain diinisialisasi ke Infinity (tak hingga).',
        hint: 'Sumber bernilai nol, sisanya belum terjangkau.',
      },
      {
        id: 'fc_dij_4',
        front: 'Apa arti proses "Edge Relaxation" pada sisi (u, v)?',
        back: 'Memeriksa apakah dist[u] + w(u, v) < dist[v]; jika ya, perbarui dist[v] dengan nilai yang lebih pendek.',
        hint: 'Membandingkan jalur lama vs jalur baru lewat u.',
      },
      {
        id: 'fc_dij_5',
        front: 'Mengapa Dijkstra disebut algoritma Greedy?',
        back: 'Karena pada setiap langkah, ia selalu memilih simpul yang saat ini memiliki jarak total terkecil dari titik awal.',
        hint: 'Mengambil pilihan terbaik lokal di setiap iterasi.',
      },
      {
        id: 'fc_dij_6',
        front: 'Jika sebuah graf hanya punya bobot seragam bernilai 1, algoritma apa yang lebih sederhana & lebih cepat?',
        back: 'BFS (Breadth-First Search) dengan kompleksitas O(V + E) tanpa perlu Priority Queue.',
        hint: 'Penelusuran lapis demi lapis memakai Queue biasa.',
      },
    ],
    mcqQuestions: [
      {
        id: 'mcq_dij_1',
        type: 'mcq',
        question: 'Berapa kompleksitas waktu Algoritma Dijkstra menggunakan Binary Min-Heap?',
        options: ['O(V + E)', 'O((V + E) log V)', 'O(V^3)', 'O(E log E^2)'],
        correctIndex: 1,
        explanation: 'Setiap simpul diekstrak dari heap (V log V) dan setiap sisi dapat memicu decrease-key (E log V), menghasilkan O((V + E) log V).',
        difficulty: 'easy',
      },
      {
        id: 'mcq_dij_2',
        type: 'mcq',
        question: 'Kapan Algoritma Dijkstra dapat menghasilkan jalur terpendek yang SALAH?',
        options: [
          'Ketika graf berbentuk terarah (directed)',
          'Ketika terdapat sisi dengan bobot negatif',
          'Ketika graf memiliki siklus positif',
          'Ketika simpul awal tidak punya sisi masuk',
        ],
        correctIndex: 1,
        explanation: 'Asumsi greedy Dijkstra menganggap jarak simpul yang sudah di-pop tidak akan pernah membaik lagi; bobot negatif mematahkan asumsi ini.',
        difficulty: 'easy',
      },
      {
        id: 'mcq_dij_3',
        type: 'mcq',
        question: 'Dalam proses relaksasi sisi (u, v) berbobot 4, jika dist[u] = 7 dan dist[v] = 13, berapakah dist[v] setelah relaksasi?',
        options: ['7', '11', '13', '17'],
        correctIndex: 1,
        explanation: 'Karena dist[u] + w(u, v) = 7 + 4 = 11 lebih kecil dari dist[v] = 13, maka dist[v] diperbarui menjadi 11.',
        difficulty: 'medium',
      },
      {
        id: 'mcq_dij_4',
        type: 'mcq',
        question: 'Algoritma manakah yang tepat menggantikan Dijkstra saat graf memiliki bobot sisi negatif?',
        options: ['Breadth-First Search (BFS)', 'Bellman-Ford', 'Prim MST', 'Depth-First Search (DFS)'],
        correctIndex: 1,
        explanation: 'Bellman-Ford melakukan relaksasi seluruh sisi sebanyak V - 1 kali sehingga aman menangani bobot negatif dan mendeteksi negative cycle.',
        difficulty: 'medium',
      },
      {
        id: 'mcq_dij_5',
        type: 'mcq',
        question: 'Struktur data apakah yang menyimpan jalur balik untuk merekonstruksi rute terpendek di akhir Dijkstra?',
        options: [
          'Array/Map predecessor atau parent[]',
          'Adjacency Matrix bobot konstan',
          'Stack rekursi DFS saja',
          'HashSet sisi yang ditolak',
        ],
        correctIndex: 0,
        explanation: 'Menyimpan parent[v] = u setiap kali relaksasi berhasil memungkinkan kita melacak rute terbalik dari tujuan ke source.',
        difficulty: 'hard',
      },
    ],
    tfQuestions: [
      {
        id: 'tf_dij_1',
        type: 'true_false',
        question: 'Algoritma Dijkstra tetap menghasilkan jalur terpendek yang valid walaupun terdapat sisi dengan bobot negatif asal tidak membentuk siklus negatif.',
        options: ['Benar', 'Salah'],
        correctIndex: 1,
        explanation: 'Salah. Bahkan tanpa siklus negatif, sebuah sisi berbobot negatif bisa mengubah jarak simpul yang sudah telanjur dikunci (settled).',
        difficulty: 'medium',
      },
      {
        id: 'tf_dij_2',
        type: 'true_false',
        question: 'Pada tahap inisialisasi Dijkstra, nilai dist untuk simpul sumber (source) diatur menjadi 0.',
        options: ['Benar', 'Salah'],
        correctIndex: 0,
        explanation: 'Benar. Jarak dari simpul sumber ke dirinya sendiri adalah 0, sedangkan simpul lainnya bernilai tak hingga.',
        difficulty: 'easy',
      },
      {
        id: 'tf_dij_3',
        type: 'true_false',
        question: 'Dijkstra dapat berjalan baik pada graf berarah (directed) maupun tidak berarah (undirected) selama bobotnya non-negatif.',
        options: ['Benar', 'Salah'],
        correctIndex: 0,
        explanation: 'Benar. Graf tak berarah cukup direpresentasikan sebagai dua sisi berarah dengan bobot yang sama.',
        difficulty: 'easy',
      },
      {
        id: 'tf_dij_4',
        type: 'true_false',
        question: 'Jika semua bobot sisi graf bernilai sama yaitu 1, Dijkstra lebih cepat dibanding BFS biasa.',
        options: ['Benar', 'Salah'],
        correctIndex: 1,
        explanation: 'Salah. BFS berjalan dalam O(V + E) tanpa overhead log V dari Priority Queue, sehingga lebih cepat untuk graf tak berbobot.',
        difficulty: 'medium',
      },
      {
        id: 'tf_dij_5',
        type: 'true_false',
        question: 'Setelah semua simpul keluar dari Min-Priority Queue, array dist[] berisi jarak terpendek dari sumber ke masing-masing simpul.',
        options: ['Benar', 'Salah'],
        correctIndex: 0,
        explanation: 'Benar. Itulah tujuan utama Single-Source Shortest Path dari Algoritma Dijkstra.',
        difficulty: 'easy',
      },
    ],
    bossQuestions: [
      {
        id: 'boss_dij_1',
        type: 'mcq',
        question: 'Apa kondisi wajib bobot sisi graf agar Algoritma Dijkstra menjamin hasil optimal?',
        options: ['Semua bobot bilangan prima', 'Semua bobot >= 0', 'Semua bobot ganjil', 'Graf harus berupa Tree'],
        correctIndex: 1,
        explanation: 'Dijkstra mensyaratkan bobot sisi non-negatif (w >= 0).',
        difficulty: 'easy',
      },
      {
        id: 'boss_dij_2',
        type: 'mcq',
        question: 'Berapakah jarak awal simpul selain simpul sumber pada inisialisasi Dijkstra?',
        options: ['0', '-1', 'Infinity (tak hingga)', '1'],
        correctIndex: 2,
        explanation: 'Simpul selain source diinisialisasi ke Infinity karena belum ada jalur yang ditemukan.',
        difficulty: 'easy',
      },
      {
        id: 'boss_dij_3',
        type: 'mcq',
        question: 'Struktur data apakah yang paling umum dipakai untuk memilih simpul minimum di Dijkstra?',
        options: ['Min-Priority Queue', 'FIFO Queue biasa', 'Doubly Linked List tanpa urut', 'LIFO Stack'],
        correctIndex: 0,
        explanation: 'Min-Priority Queue mempercepat pengambilan simpul berjarak minimum dalam O(log V).',
        difficulty: 'easy',
      },
      {
        id: 'boss_dij_4',
        type: 'mcq',
        question: 'Diketahui dist[A] = 5, dist[B] = 12, dan bobot sisi A -> B = 4. Apa hasil relaksasi B?',
        options: ['dist[B] tetap 12', 'dist[B] menjadi 9', 'dist[B] menjadi 8', 'dist[A] menjadi 12'],
        correctIndex: 1,
        explanation: '5 + 4 = 9 < 12, maka relaksasi memperbarui dist[B] = 9.',
        difficulty: 'medium',
      },
      {
        id: 'boss_dij_5',
        type: 'mcq',
        question: 'Mengapa Priority Queue pada implementasi Java/JS/Python standar sering memakai "lazy deletion"?',
        options: [
          'Untuk menghapus semua simpul di awal',
          'Karena decrease-key tidak tersedia langsung di heap standar, jadi entri lama di-skip saat pop',
          'Agar graf berubah menjadi DAG',
          'Untuk mengubah bobot negatif menjadi positif',
        ],
        correctIndex: 1,
        explanation: 'Saat jarak baru ditemukan, entri baru didorong ke heap dan entri basi (d > dist[u]) cukup diabaikan ketika di-pop.',
        difficulty: 'medium',
      },
      {
        id: 'boss_dij_6',
        type: 'mcq',
        question: 'Kompleksitas Dijkstra jika diimplementasikan dengan Adjacency Matrix dan pencarian linear (tanpa Heap) adalah...',
        options: ['O(V log V)', 'O(V^2)', 'O(E log E)', 'O(V + E)'],
        correctIndex: 1,
        explanation: 'Mencari minimum linear memakan O(V) per simpul, dikali V simpul menjadi O(V^2).',
        difficulty: 'medium',
      },
      {
        id: 'boss_dij_7',
        type: 'mcq',
        question: 'Jika tujuanmu hanya mencari jarak terpendek ke SATU simpul target T, kapan Dijkstra boleh berhenti lebih awal?',
        options: [
          'Saat T pertama kali dimasukkan ke heap',
          'Saat T keluar (di-pop) dari Min-Priority Queue',
          'Saat setengah simpul sudah dikunjungi',
          'Tidak pernah boleh berhenti lebih awal',
        ],
        correctIndex: 1,
        explanation: 'Saat T di-pop dari Min-Heap, tidak ada simpul belum-dikunjungi yang berjarak lebih kecil lagi, sehingga jarak T sudah final.',
        difficulty: 'hard',
      },
      {
        id: 'boss_dij_8',
        type: 'mcq',
        question: 'Varian pencarian jalur terpendek dengan heuristik h(n) admissible untuk mempercepat Dijkstra disebut...',
        options: ['Kruskal', 'Algoritma A* (A-Star)', 'Topological Sort', 'Floyd-Warshall'],
        correctIndex: 1,
        explanation: 'A* memperluas Dijkstra dengan fungsi prioritas f(n) = g(n) + h(n) menuju simpul target.',
        difficulty: 'hard',
      },
    ],
  },
  {
    id: 'pack_calculus',
    title: 'Integral Lipat Dua & Polar',
    subject: 'Kalkulus Lanjut',
    flashcards: [
      {
        id: 'fc_calc_1',
        front: 'Apa inti dari Teorema Fubini pada integral lipat dua?',
        back: 'Jika f(x, y) kontinu pada daerah persegi panjang R = [a, b] x [c, d], urutan integrasi dx dy dan dy dx memberikan hasil yang sama.',
        hint: 'Menukar urutan integral pada daerah persegi panjang.',
      },
      {
        id: 'fc_calc_2',
        front: 'Rumus transformasi koordinat Kartesius ke Polar?',
        back: 'x = r cos(θ), y = r sin(θ), dengan r² = x² + y².',
        hint: 'Libatkan sin, cos, dan jari-jari r.',
      },
      {
        id: 'fc_calc_3',
        front: 'Apa faktor Jacobian (elemen luas dA) saat berpindah dari dx dy ke koordinat polar?',
        back: 'dA = r dr dθ — faktor tambahan r tidak boleh dilupakan!',
        hint: 'Jangan hanya menulis dr dθ saja.',
      },
      {
        id: 'fc_calc_4',
        front: 'Kapan daerah integrasi paling cocok diubah ke koordinat polar?',
        back: 'Saat daerah D berupa lingkaran, cakram, sektor sudut, cincin (annulus), atau fungsi memuat bentuk x² + y².',
        hint: 'Bentuk geometris melingkar.',
      },
      {
        id: 'fc_calc_5',
        front: 'Secara geometris, apa arti integral lipat dua dari f(x, y) >= 0 di atas daerah R?',
        back: 'Volume bangun ruang di bawah permukaan z = f(x, y) dan di atas daerah alas R pada bidang-xy.',
        hint: 'Analog luas di 1D, di 2D menjadi ukuran ruang 3D.',
      },
      {
        id: 'fc_calc_6',
        front: 'Bagaimana menghitung luas daerah D memakai integral lipat dua?',
        back: 'Tetapkan integran f(x, y) = 1 sehingga Luas(D) = ∬_D 1 dA.',
        hint: 'Tinggi permukaan konstan bernilai satu.',
      },
    ],
    mcqQuestions: [
      {
        id: 'mcq_calc_1',
        type: 'mcq',
        question: 'Elemen luas dA dalam koordinat polar adalah...',
        options: ['dr dθ', 'r dr dθ', 'r² dr dθ', 'cos(θ) dr dθ'],
        correctIndex: 1,
        explanation: 'Determinan matriks Jacobian transformasi polar bernilai r, sehingga dA = r dr dθ.',
        difficulty: 'easy',
      },
      {
        id: 'mcq_calc_2',
        type: 'mcq',
        question: 'Jika x = r cos(θ) dan y = r sin(θ), maka bentuk x² + y² setara dengan...',
        options: ['r', 'r²', '2r', 'r sin(2θ)'],
        correctIndex: 1,
        explanation: 'r²(cos²θ + sin²θ) = r²(1) = r².',
        difficulty: 'easy',
      },
      {
        id: 'mcq_calc_3',
        type: 'mcq',
        question: 'Menurut Teorema Fubini pada R = [0, 2] x [1, 3], kita dapat menukar dx dy menjadi dy dx karena...',
        options: [
          'Batas integrasi konstan dan integran kontinu',
          'Semua integral selalu bernilai positif',
          'Nilai r sama dengan 1',
          'Fungsi selalu simetris terhadap sumbu x',
        ],
        correctIndex: 0,
        explanation: 'Untuk daerah persegi panjang dengan batas konstan dan fungsi kontinu, urutan integral bebas ditukar.',
        difficulty: 'medium',
      },
      {
        id: 'mcq_calc_4',
        type: 'mcq',
        question: 'Batas r dan θ untuk seperempat cakram x² + y² <= 9 di kuadran pertama adalah...',
        options: [
          '0 <= r <= 9, 0 <= θ <= π/2',
          '0 <= r <= 3, 0 <= θ <= π/2',
          '0 <= r <= 3, 0 <= θ <= π',
          '1 <= r <= 3, 0 <= θ <= 2π',
        ],
        correctIndex: 1,
        explanation: 'Jari-jari lingkaran x² + y² <= 9 adalah √9 = 3, dan kuadran pertama membentang dari θ = 0 hingga π/2.',
        difficulty: 'medium',
      },
      {
        id: 'mcq_calc_5',
        type: 'mcq',
        question: 'Jika integran dalam dx dy sulit diintegralkan langsung (misal sin(y²)), trik utama sebelum pindah koordinat adalah...',
        options: [
          'Mengubah urutan integrasi dengan menggambar daerah D terlebih dahulu',
          'Mengalikan integral dengan konstanta e',
          'Menghilangkan salah satu variabel',
          'Mengubah batas menjadi tak hingga',
        ],
        correctIndex: 0,
        explanation: 'Membalik urutan integrasi dari dy dx ke dx dy sering kali memunculkan faktor x atau y yang memudahkan substitusi.',
        difficulty: 'hard',
      },
    ],
    tfQuestions: [
      {
        id: 'tf_calc_1',
        type: 'true_false',
        question: 'Dalam transformasi koordinat polar, dA sama dengan dr dθ tanpa faktor r tambahan.',
        options: ['Benar', 'Salah'],
        correctIndex: 1,
        explanation: 'Salah. dA = r dr dθ karena terdapat faktor Jacobian r.',
        difficulty: 'easy',
      },
      {
        id: 'tf_calc_2',
        type: 'true_false',
        question: 'Integral lipat dua dari f(x, y) = 1 pada suatu daerah D menghasilkan luas daerah D tersebut.',
        options: ['Benar', 'Salah'],
        correctIndex: 0,
        explanation: 'Benar. Volume prisma setinggi 1 sama dengan luas alasnya.',
        difficulty: 'easy',
      },
      {
        id: 'tf_calc_3',
        type: 'true_false',
        question: 'Teorema Fubini menjamin bahwa urutan integrasi dx dy dan dy dx selalu identik pada persegi panjang [a,b]x[c,d] jika fungsi kontinu.',
        options: ['Benar', 'Salah'],
        correctIndex: 0,
        explanation: 'Benar. Kontinuitas di daerah persegi panjang menjamin kesetaraan kedua integral berulang.',
        difficulty: 'easy',
      },
      {
        id: 'tf_calc_4',
        type: 'true_false',
        question: 'Jika daerah D bukan persegi panjang melainkan dibatasi kurva y = x² dan y = 4, batas luar tidak boleh bergantung pada variabel dalam.',
        options: ['Benar', 'Salah'],
        correctIndex: 0,
        explanation: 'Benar. Batas integral paling luar harus berupa konstanta agar hasil akhirnya berupa skalar.',
        difficulty: 'medium',
      },
      {
        id: 'tf_calc_5',
        type: 'true_false',
        question: 'Lingkaran penuh x² + y² <= 4 diwakili batas sudut θ dari 0 hingga π.',
        options: ['Benar', 'Salah'],
        correctIndex: 1,
        explanation: 'Salah. Lingkaran penuh membutuhkan 0 <= θ <= 2π.',
        difficulty: 'easy',
      },
    ],
    bossQuestions: [
      {
        id: 'boss_calc_1',
        type: 'mcq',
        question: 'Substitusi y pada koordinat polar adalah...',
        options: ['r cos(θ)', 'r sin(θ)', 'r tan(θ)', 'cos(θ)/r'],
        correctIndex: 1,
        explanation: 'y = r sin(θ) dan x = r cos(θ).',
        difficulty: 'easy',
      },
      {
        id: 'boss_calc_2',
        type: 'mcq',
        question: 'Apa nilai integral ∬_R 1 dA untuk R = [0, 3] x [0, 4]?',
        options: ['7', '12', '24', '6'],
        correctIndex: 1,
        explanation: 'Luas persegi panjang 3 x 4 = 12.',
        difficulty: 'easy',
      },
      {
        id: 'boss_calc_3',
        type: 'mcq',
        question: 'Elemen luas Jacobian untuk polar adalah...',
        options: ['r dr dθ', 'dr dθ', '2πr dr', 'r² dr'],
        correctIndex: 0,
        explanation: 'Jacobian polar bernilai r sehingga dA = r dr dθ.',
        difficulty: 'easy',
      },
      {
        id: 'boss_calc_4',
        type: 'mcq',
        question: 'Hitung nilai ∫₀¹ ∫₀² xy dy dx:',
        options: ['1', '2', '4', '0.5'],
        correctIndex: 0,
        explanation: '∫₀² y dy = 2, dan ∫₀¹ x dx = 0.5, maka 2 * 0.5 = 1.',
        difficulty: 'medium',
      },
      {
        id: 'boss_calc_5',
        type: 'mcq',
        question: 'Batas θ untuk setengah cakram atas (y >= 0) adalah...',
        options: ['0 <= θ <= π/2', '0 <= θ <= π', '-π <= θ <= π', 'π <= θ <= 2π'],
        correctIndex: 1,
        explanation: 'Setengah atas bidang berada pada kuadran I & II: 0 sampai π.',
        difficulty: 'medium',
      },
      {
        id: 'boss_calc_6',
        type: 'mcq',
        question: 'Nilai ∬_D (x² + y²) dA di cakram r <= 2 adalah ∫₀^(2π) ∫₀² ... dr dθ. Apa isi titik-titik?',
        options: ['r²', 'r³', 'r', '2r'],
        correctIndex: 1,
        explanation: '(x² + y²) = r², dikalikan elemen luas r dr dθ menghasilkan r³ dr dθ.',
        difficulty: 'medium',
      },
      {
        id: 'boss_calc_7',
        type: 'mcq',
        question: 'Hasil dari ∫₀^(2π) ∫₀¹ r dr dθ adalah...',
        options: ['π/2', 'π', '2π', '4π'],
        correctIndex: 1,
        explanation: 'Integral ini menghitung luas lingkaran berjari-jari 1, yaitu π(1)² = π.',
        difficulty: 'hard',
      },
      {
        id: 'boss_calc_8',
        type: 'mcq',
        question: 'Jika ingin menukar batas ∫₀¹ ∫_x¹ f(x,y) dy dx menjadi dx dy, batas barunya adalah...',
        options: [
          '∫₀¹ ∫₀^y f(x,y) dx dy',
          '∫₀¹ ∫_y¹ f(x,y) dx dy',
          '∫_x¹ ∫₀¹ f(x,y) dx dy',
          '∫₀¹ ∫₀¹ f(x,y) dx dy',
        ],
        correctIndex: 0,
        explanation: 'Daerah 0 <= x <= y <= 1 berarti untuk setiap y in [0, 1], x bergerak dari 0 sampai y.',
        difficulty: 'hard',
      },
    ],
  },
];

export type ArenaSfxKind = 'flip' | 'hit' | 'crit' | 'hurt' | 'win' | 'lose' | 'click';

let sharedAudioCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function playArenaSfx(kind: ArenaSfxKind, muted = false) {
  if (muted) return;
  const ctx = getAudioCtx();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const tone = (
      freq: number,
      endFreq: number,
      startOffset: number,
      duration: number,
      type: OscillatorType = 'triangle',
      gainLevel = 0.08
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      if (endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + startOffset + duration);
      }
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.linearRampToValueAtTime(gainLevel, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    switch (kind) {
      case 'flip':
        tone(380, 560, 0, 0.08, 'sine', 0.05);
        break;
      case 'click':
        tone(520, 440, 0, 0.05, 'sine', 0.04);
        break;
      case 'hit':
        tone(440, 660, 0, 0.09, 'triangle', 0.08);
        tone(660, 880, 0.06, 0.12, 'triangle', 0.07);
        break;
      case 'crit':
        tone(523, 784, 0, 0.09, 'square', 0.06);
        tone(784, 1046, 0.07, 0.14, 'triangle', 0.08);
        tone(1046, 1318, 0.14, 0.16, 'sine', 0.07);
        break;
      case 'hurt':
        tone(210, 95, 0, 0.22, 'sawtooth', 0.07);
        break;
      case 'win':
        tone(523.25, 523.25, 0, 0.12, 'triangle', 0.08);
        tone(659.25, 659.25, 0.11, 0.12, 'triangle', 0.08);
        tone(783.99, 783.99, 0.22, 0.14, 'triangle', 0.08);
        tone(1046.5, 1046.5, 0.34, 0.32, 'triangle', 0.09);
        break;
      case 'lose':
        tone(330, 293, 0, 0.18, 'triangle', 0.07);
        tone(293, 247, 0.17, 0.2, 'triangle', 0.07);
        tone(220, 146, 0.36, 0.32, 'sawtooth', 0.05);
        break;
    }
  } catch {
    // Ignore audio context blocks safely
  }
}
